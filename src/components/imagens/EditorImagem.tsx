'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Arrow, Download, Eraser, Minus, Pencil, Redo2, Save, Square, Circle, Type, Undo2, Highlighter } from './icones';
import { useUrlAssinada } from '@/lib/arquivosPrivados';
import { definirMapaIA, modeloDisponivel, segmentarDentes } from '@/lib/iaDentes';
import { prepararSAM, samDisponivel, selecionarDenteSAM, selecionarTodosDentesSAM } from '@/lib/samDentes';
import { salvarExameImagem, type TipoExame } from '@/lib/exameImagem';
import { avisar, confirmar } from '@/lib/avisos';
import { Desliza, Secao } from './editor/Controles';
import { limiteDente, probDente } from './editor/deteccaoDentes';
import { CORES, PREDEFINICOES, desenharTraco, hex, regiaoDe } from './editor/desenho';
import type { FormaClareamento, Ferramenta, Ponto, Regiao, Traco } from './editor/tipos';

/**
 * Editor da imagem: desenha por cima (traço livre, marca-texto, linha, seta, retângulo, elipse, texto)
 * para simular tratamentos e fazer planejamentos. O original nunca é alterado: o resultado é
 * salvo como uma NOVA imagem no prontuário do paciente.
 */
export function EditorImagem({
  imagemUrl,
  titulo,
  pacienteId,
  onSalvo,
  onSujo,
}: {
  imagemUrl: string;
  titulo: string;
  pacienteId?: string;
  onSalvo?: () => void;
  onSujo?: (sujo: boolean) => void;
}) {
  const url = useUrlAssinada(imagemUrl);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [pronto, setPronto] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const [tracos, setTracos] = useState<Traco[]>([]);
  const [refazer, setRefazer] = useState<Traco[]>([]);
  const atual = useRef<Traco | null>(null);

  const [ferramenta, setFerramenta] = useState<Ferramenta>('pincel');
  const [cor, setCor] = useState('#ef4444');
  const [larg, setLarg] = useState(6);
  const [opac, setOpac] = useState(1);
  const [comp, setComp] = useState<GlobalCompositeOperation>('source-over');
  const [preencher, setPreencher] = useState(false);
  const [texto, setTexto] = useState('');
  const [brilho, setBrilho] = useState(100);
  const [contraste, setContraste] = useState(100);
  const [zoom, setZoom] = useState(1);
  // Celular: o painel de ferramentas fica recolhido para a foto ocupar a tela.
  const [painelAberto, setPainelAberto] = useState(false);
  // Zoom por pinça (dois dedos) e arrasto com dois dedos.
  const areaRef = useRef<HTMLDivElement | null>(null);
  const toques = useRef(new Map<number, { x: number; y: number }>());
  const pinca = useRef<{ dist: number; zoom: number; meio: { x: number; y: number } } | null>(null);
  // Completar dentes
  const [modelo, setModelo] = useState<Regiao | null>(null);
  const [largPct, setLargPct] = useState(100);
  const [altPct, setAltPct] = useState(100);
  const [espelhar, setEspelhar] = useState(false);
  const [suave, setSuave] = useState(25);
  const escRef = useRef(1);
  // Clareamento automático
  const [claForma, setClaForma] = useState<FormaClareamento>('retangulo');
  const [claForca, setClaForca] = useState(60);
  const [soDentes, setSoDentes] = useState(true);
  const [claSens, setClaSens] = useState(50);
  // IA de dentes (modelo no navegador): 'nenhuma' = modelo não instalado
  const [iaEstado, setIaEstado] = useState<'verificando' | 'nenhuma' | 'carregando' | 'pronta' | 'erro'>('verificando');
  const [usarIA, setUsarIA] = useState(true);
  // MobileSAM para o 'Um dente'
  const [samEstado, setSamEstado] = useState<'verificando' | 'nenhum' | 'preparando' | 'pronto' | 'erro'>('verificando');
  const [selecionando, setSelecionando] = useState<string | null>(null); // mensagem enquanto a IA trabalha

  const [tituloNovo, setTituloNovo] = useState(`${titulo} — planejamento`);
  const [tipoNovo, setTipoNovo] = useState<TipoExame>('DOCUMENTACAO');
  const [salvando, setSalvando] = useState(false);

  // Carrega a imagem com CORS liberado para poder exportar o resultado.
  useEffect(() => {
    if (!url) return;
    let ativo = true;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (!ativo) return;
      imgRef.current = img;
      setPronto(true);
    };
    img.onerror = () => ativo && setErro('Não foi possível carregar a imagem para edição.');
    img.src = url;
    return () => {
      ativo = false;
    };
  }, [url]);

  const redesenhar = useCallback(
    (extra?: Traco | null, guia = true) => {
      const canvas = canvasRef.current;
      const img = imgRef.current;
      if (!canvas || !img) return;
      const MAX = 3000;
      const esc = Math.min(1, MAX / Math.max(img.naturalWidth, img.naturalHeight));
      escRef.current = esc;
      const w = Math.round(img.naturalWidth * esc);
      const h = Math.round(img.naturalHeight * esc);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.clearRect(0, 0, w, h);
      const filtro = `brightness(${brilho}%) contrast(${contraste}%)`;
      ctx.filter = filtro;
      ctx.drawImage(img, 0, 0, w, h);
      ctx.filter = 'none';
      for (const t of tracos) desenharTraco(ctx, t, img, esc, filtro);
      if (extra) desenharTraco(ctx, extra, img, esc, filtro);
      // Guia do dente modelo (tracejada); não entra na imagem exportada.
      const reg = guia ? (extra?.f === 'modelo' ? regiaoDe(extra.pts) : modelo) : null;
      if (guia && extra?.f === 'clarear' && extra.forma === 'dente' && extra.pts.length >= 1) {
        const l = limiteDente(extra.pts, canvas.width);
        ctx.save();
        ctx.setLineDash([10, 6]);
        ctx.lineWidth = 3;
        ctx.strokeStyle = '#38bdf8';
        ctx.beginPath();
        ctx.ellipse(l.cx, l.cy, l.rx, l.ry, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      } else if (guia && extra?.f === 'clarear' && extra.pts.length >= 2) {
        const a = extra.pts[0];
        const b = extra.pts[extra.pts.length - 1];
        ctx.save();
        ctx.setLineDash([10, 6]);
        ctx.lineWidth = 3;
        ctx.strokeStyle = '#38bdf8';
        ctx.beginPath();
        if (extra.forma === 'laco') {
          ctx.moveTo(extra.pts[0].x, extra.pts[0].y);
          for (const q of extra.pts.slice(1)) ctx.lineTo(q.x, q.y);
          ctx.closePath();
        } else if (extra.forma === 'elipse') {
          ctx.ellipse((a.x + b.x) / 2, (a.y + b.y) / 2, Math.abs(b.x - a.x) / 2, Math.abs(b.y - a.y) / 2, 0, 0, Math.PI * 2);
        } else {
          ctx.rect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.abs(b.y - a.y));
        }
        ctx.stroke();
        ctx.restore();
      }
      if (reg) {
        ctx.save();
        ctx.setLineDash([10, 6]);
        ctx.lineWidth = 3;
        ctx.strokeStyle = '#facc15';
        ctx.beginPath();
        ctx.ellipse(reg.x + reg.w / 2, reg.y + reg.h / 2, reg.w / 2, reg.h / 2, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    },
    [tracos, brilho, contraste, modelo]
  );

  useEffect(() => {
    if (pronto) redesenhar();
  }, [pronto, redesenhar]);

  useEffect(() => {
    onSujo?.(tracos.length > 0 || brilho !== 100 || contraste !== 100);
  }, [tracos.length, brilho, contraste, onSujo]);

  function ponto(e: React.PointerEvent<HTMLCanvasElement>): Ponto {
    const c = canvasRef.current!;
    const r = c.getBoundingClientRect();
    return { x: ((e.clientX - r.left) * c.width) / r.width, y: ((e.clientY - r.top) * c.height) / r.height };
  }

  function novoTraco(f: Ferramenta, p: Ponto): Traco {
    const marca = f === 'marca';
    return {
      f,
      cor,
      larg: marca ? Math.max(larg, 14) : larg,
      opac: marca ? Math.min(opac, 0.45) : opac,
      comp,
      preencher,
      pts: [p],
      texto: f === 'texto' ? texto : undefined,
      suave: suave / 100,
      forma: claForma,
      forca: claForca / 100,
      soDentes,
      sens: claSens / 100,
      ia: usarIA && iaEstado === 'pronta',
    };
  }

  // IA de dentes: se o modelo estiver instalado, roda uma vez na imagem aberta e guarda o mapa.
  useEffect(() => {
    let vivo = true;
    definirMapaIA(null);
    if (!pronto) return;
    (async () => {
      if (!(await modeloDisponivel())) {
        if (vivo) setIaEstado('nenhuma');
        return;
      }
      const img = imgRef.current;
      if (!img || !vivo) return;
      setIaEstado('carregando');
      try {
        const mapa = await segmentarDentes(img);
        if (!vivo) return;
        definirMapaIA(mapa);
        setIaEstado('pronta');
        redesenhar();
      } catch (erro) {
        console.error('IA de dentes indisponível:', erro);
        if (vivo) setIaEstado('erro');
      }
    })();
    return () => {
      vivo = false;
      definirMapaIA(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- recarrega a IA só quando a imagem fica pronta
  }, [pronto]);

  // MobileSAM: ao escolher "Um dente", prepara o modelo e a imagem (alguns segundos, uma vez por imagem).
  const querSam = pronto && ferramenta === 'clarear' && claForma === 'dente';
  useEffect(() => {
    if (!querSam) return;
    let vivo = true;
    (async () => {
      if (!(await samDisponivel())) {
        if (vivo) setSamEstado('nenhum');
        return;
      }
      const img = imgRef.current;
      const c = canvasRef.current;
      if (!img || !c) return;
      setSamEstado('preparando');
      try {
        await prepararSAM(img, c.width, c.height);
        if (vivo) setSamEstado('pronto');
      } catch (erro) {
        console.error('MobileSAM indisponível:', erro);
        if (vivo) setSamEstado('erro');
      }
    })();
    return () => {
      vivo = false;
    };
  }, [querSam]);

  /** "Um dente" com o MobileSAM: contorno exato do dente sob o traço. Se falhar, cai na seleção por cor. */
  async function selecionarComSAM(t: Traco) {
    const img = imgRef.current;
    const c = canvasRef.current;
    setSelecionando(samEstado === 'pronto' ? 'Selecionando o dente...' : 'Preparando a IA, aguarde...');
    try {
      if (img && c) {
        const r = await selecionarDenteSAM(img, t.pts, c.width, c.height);
        if (r) {
          t.mascara = r.mascara;
          t.caixa = r.caixa;
        }
      }
    } catch (erro) {
      console.error('Seleção com MobileSAM falhou:', erro);
    } finally {
      setSelecionando(null);
    }
    setTracos((l) => [...l, t]);
    setRefazer([]);
  }

  function aoPressionar(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!pronto) return;
    // um dente por vez: o modelo não aceita duas seleções ao mesmo tempo
    if (selecionando && ferramenta === 'clarear' && claForma === 'dente') return;
    const p = ponto(e);
    if (ferramenta === 'texto') {
      if (!texto.trim()) {
        avisar.info('Digite o texto no campo "Texto" antes de clicar na imagem.');
        return;
      }
      setTracos((l) => [...l, novoTraco('texto', p)]);
      setRefazer([]);
      return;
    }
    if (ferramenta === 'gota') {
      // Conta-gotas: pega a cor média ao redor do ponto (para preencher falhas com a cor do dente).
      redesenhar(null, false);
      try {
        const ctx = canvasRef.current!.getContext('2d')!;
        const d = ctx.getImageData(Math.max(0, p.x - 3), Math.max(0, p.y - 3), 7, 7).data;
        let r = 0, g = 0, b = 0;
        const n = d.length / 4;
        for (let i = 0; i < d.length; i += 4) {
          r += d[i];
          g += d[i + 1];
          b += d[i + 2];
        }
        setCor(`#${hex(r / n)}${hex(g / n)}${hex(b / n)}`);
        setOpac(1);
        setComp('source-over');
        setFerramenta('laco');
      } catch {
        avisar.erro('O navegador bloqueou a leitura da cor desta imagem.');
      }
      redesenhar();
      return;
    }
    if (ferramenta === 'colar') {
      if (!modelo || modelo.w < 8 || modelo.h < 8) {
        avisar.info('Primeiro use "1. Marcar dente modelo" e desenhe uma elipse em volta de um dente bom.');
        return;
      }
      colarDente(p);
      return;
    }
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    atual.current = novoTraco(ferramenta, p);
    redesenhar(atual.current);
  }

  function aoMover(e: React.PointerEvent<HTMLCanvasElement>) {
    const t = atual.current;
    if (!t) return;
    const p = ponto(e);
    if (t.f === 'pincel' || t.f === 'marca' || t.f === 'laco' || (t.f === 'clarear' && (t.forma === 'laco' || t.forma === 'dente'))) t.pts.push(p);
    else t.pts = [t.pts[0], p];
    redesenhar(t);
  }

  function aoSoltar() {
    const t = atual.current;
    atual.current = null;
    if (!t) return;
    if (t.f === 'modelo') {
      const r = regiaoDe(t.pts);
      setModelo(r && r.w >= 8 && r.h >= 8 ? r : null);
      return;
    }
    // Ainda baixando/preparando: espera a IA em vez de cair na seleção reserva (o círculo em volta do clique).
    if (t.f === 'clarear' && t.forma === 'dente' && samEstado !== 'nenhum' && samEstado !== 'erro') {
      void selecionarComSAM(t);
      return;
    }
    if (t.f === 'clarear' && t.forma !== 'dente') {
      const xs = t.pts.map((q) => q.x);
      const ys = t.pts.map((q) => q.y);
      if (Math.max(...xs) - Math.min(...xs) < 8 || Math.max(...ys) - Math.min(...ys) < 8) return;
    }
    setTracos((l) => [...l, t]);
    setRefazer([]);
  }

  /** Clareia a imagem inteira (só os dentes, se "Só dentes" estiver marcado). */
  async function clarearImagemToda() {
    const c = canvasRef.current;
    const img = imgRef.current;
    if (!c || !pronto || selecionando) return;
    const base: Traco = {
      f: 'clarear',
      cor,
      larg,
      opac,
      comp: 'source-over',
      preencher: false,
      pts: [{ x: 0, y: 0 }, { x: c.width, y: c.height }],
      suave: 0,
      forma: 'retangulo',
      forca: claForca / 100,
      soDentes: true, // detecção automática: só dentes, sem precisar marcar
      sens: claSens / 100,
      ia: usarIA && iaEstado === 'pronta',
    };
    let traco = base;
    // Com o MobileSAM: contorno exato de cada dente (cor acha onde há dente, IA recorta). Se não der, cai na detecção por cor.
    if (img && (await samDisponivel())) {
      try {
        setSelecionando('Preparando a IA (alguns segundos)...');
        await prepararSAM(img, c.width, c.height);
        setSelecionando('Selecionando os dentes...');
        const sens = claSens / 100;
        const r = await selecionarTodosDentesSAM(
          img,
          c.width,
          c.height,
          (rr, gg, bb) => probDente(rr, gg, bb, sens),
          (n) => setSelecionando(`Selecionando os dentes... (${n})`),
        );
        if (r) traco = { ...base, forma: 'dente', pts: [], mascara: r.mascara, caixa: r.caixa };
      } catch (erro) {
        console.error('Seleção de todos os dentes com MobileSAM falhou:', erro);
      } finally {
        setSelecionando(null);
      }
    }
    setTracos((l) => [...l, traco]);
    setRefazer([]);
  }

  function colarDente(centro: Ponto) {
    if (!modelo) return;
    const t: Traco = {
      f: 'colar',
      cor,
      larg,
      opac,
      comp: 'source-over',
      preencher: false,
      pts: [centro],
      reg: modelo,
      sx: largPct / 100,
      sy: altPct / 100,
      flip: espelhar,
      suave: suave / 100,
    };
    setTracos((l) => [...l, t]);
    setRefazer([]);
  }

  /** Cola o dente modelo por cima dele mesmo, maior (aumentar dente). */
  function aumentarModelo() {
    if (!modelo) {
      avisar.info('Primeiro use "1. Marcar dente modelo" em volta do dente que quer aumentar.');
      return;
    }
    colarDente({ x: modelo.x + modelo.w / 2, y: modelo.y + modelo.h / 2 });
  }

  function desfazer() {
    if (tracos.length === 0) return;
    setRefazer([...refazer, tracos[tracos.length - 1]]);
    setTracos(tracos.slice(0, -1));
  }

  function refazerUltimo() {
    if (refazer.length === 0) return;
    setTracos([...tracos, refazer[refazer.length - 1]]);
    setRefazer(refazer.slice(0, -1));
  }

  function aplicar(p: (typeof PREDEFINICOES)[number]) {
    setFerramenta(p.f);
    setCor(p.cor);
    setOpac(p.opac);
    setComp(p.comp);
    setLarg(p.larg);
  }

  function escolherFerramenta(f: Ferramenta) {
    setFerramenta(f);
    setComp('source-over');
    if (f === 'marca') setOpac(0.4);
    else if (opac < 1 && !['pincel', 'laco', 'colar'].includes(f)) setOpac(1);
  }

  function gerarBlob(tipo: string, qualidade?: number): Promise<Blob | null> {
    return new Promise((resolve) => {
      try {
        redesenhar(null, false); // sem a guia tracejada do dente modelo
        canvasRef.current?.toBlob((b) => resolve(b), tipo, qualidade);
        redesenhar();
      } catch {
        resolve(null);
      }
    });
  }

  async function baixar() {
    const blob = await gerarBlob('image/png');
    if (!blob) {
      avisar.erro('Não foi possível exportar a imagem (o navegador bloqueou o acesso ao arquivo).');
      return;
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${tituloNovo.replace(/[^\p{L}\p{N} ._-]/gu, '').trim() || 'imagem'}.png`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  async function salvar() {
    if (!pacienteId) return;
    if (!tituloNovo.trim()) {
      avisar.info('Informe um título para a nova imagem.');
      return;
    }
    setSalvando(true);
    const blob = await gerarBlob('image/jpeg', 0.92);
    if (!blob) {
      setSalvando(false);
      avisar.erro('Não foi possível exportar a imagem (o navegador bloqueou o acesso ao arquivo).');
      return;
    }
    const { erro: erroSalvar } = await salvarExameImagem({
      pacienteId,
      titulo: tituloNovo.trim(),
      tipo: tipoNovo,
      arquivo: new File([blob], 'planejamento.jpg', { type: 'image/jpeg' }),
    });
    setSalvando(false);
    if (erroSalvar) {
      avisar.erro(erroSalvar);
      return;
    }
    setTracos([]);
    setRefazer([]);
    setBrilho(100);
    setContraste(100);
    onSalvo?.();
    avisar.sucesso('Salvo como nova imagem no prontuário do paciente. O original não foi alterado.');
  }

  const ferramentas = useMemo(
    () =>
      [
        { id: 'pincel', rotulo: 'Pincel', Icone: Pencil },
        { id: 'marca', rotulo: 'Marca-texto', Icone: Highlighter },
        { id: 'linha', rotulo: 'Linha', Icone: Minus },
        { id: 'seta', rotulo: 'Seta', Icone: Arrow },
        { id: 'retangulo', rotulo: 'Retângulo', Icone: Square },
        { id: 'elipse', rotulo: 'Elipse', Icone: Circle },
        { id: 'texto', rotulo: 'Texto', Icone: Type },
      ] as const,
    []
  );

  // Atalhos: Ctrl+Z desfaz; Ctrl+Y ou Ctrl+Shift+Z refaz (fora de campos de texto).
  useEffect(() => {
    function aoTeclar(e: KeyboardEvent) {
      if (!(e.ctrlKey || e.metaKey)) return;
      const alvo = e.target as HTMLElement | null;
      if (alvo && /^(INPUT|TEXTAREA|SELECT)$/.test(alvo.tagName) && (alvo as HTMLInputElement).type !== 'range') return;
      const k = e.key.toLowerCase();
      if (k === 'z' && !e.shiftKey) {
        e.preventDefault();
        desfazer();
      } else if (k === 'y' || (k === 'z' && e.shiftKey)) {
        e.preventDefault();
        refazerUltimo();
      }
    }
    window.addEventListener('keydown', aoTeclar);
    return () => window.removeEventListener('keydown', aoTeclar);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- desfazer/refazer leem tracos e refazer, já listados
  }, [tracos, refazer]);

  // Estilos
  const tile = (ativo: boolean) =>
    `flex flex-col items-center justify-center gap-1 rounded-xl border px-1.5 py-2 text-[11px] font-semibold leading-tight text-center transition disabled:opacity-40 ${
      ativo
        ? 'border-marca-400 bg-marca-600 text-white shadow-md shadow-marca-900/40'
        : 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700 hover:border-slate-500'
    }`;
  function distEMeio() {
    const [a, b] = [...toques.current.values()];
    return { dist: Math.hypot(a.x - b.x, a.y - b.y), meio: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
  }

  function aoPressionarToque(e: React.PointerEvent<HTMLCanvasElement>) {
    if (e.pointerType === 'touch') {
      toques.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (toques.current.size >= 2) {
        // Segundo dedo: vira gesto de zoom/arrasto; cancela o traço que o primeiro dedo começou.
        atual.current = null;
        redesenhar();
        e.currentTarget.setPointerCapture(e.pointerId);
        const { dist, meio } = distEMeio();
        pinca.current = { dist, zoom, meio };
        return;
      }
    }
    aoPressionar(e);
  }

  function aoMoverToque(e: React.PointerEvent<HTMLCanvasElement>) {
    if (e.pointerType === 'touch' && toques.current.has(e.pointerId)) {
      toques.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }
    const p = pinca.current;
    const area = areaRef.current;
    if (p && area && toques.current.size >= 2) {
      const { dist, meio } = distEMeio();
      const novoZoom = Math.min(5, Math.max(0.5, p.zoom * (dist / p.dist)));
      const r = area.getBoundingClientRect();
      // ponto da imagem que estava sob os dedos continua sob eles (zoom + arrasto juntos)
      const fx = (area.scrollLeft + p.meio.x - r.left) / area.scrollWidth;
      const fy = (area.scrollTop + p.meio.y - r.top) / area.scrollHeight;
      setZoom(novoZoom);
      requestAnimationFrame(() => {
        area.scrollLeft = fx * area.scrollWidth - (meio.x - r.left);
        area.scrollTop = fy * area.scrollHeight - (meio.y - r.top);
      });
      pinca.current = { ...p, meio };
      return;
    }
    aoMover(e);
  }

  function aoSoltarToqueId(e: React.PointerEvent<HTMLCanvasElement>) {
    toques.current.delete(e.pointerId);
    if (pinca.current) {
      if (toques.current.size < 2) pinca.current = null;
      return;
    }
    aoSoltar();
  }

  const pilula =
    'inline-flex items-center gap-1.5 rounded-lg border border-slate-600 bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-100 hover:bg-slate-700 transition disabled:opacity-40 disabled:hover:bg-slate-800';

  const dicaFerramenta =
    ferramenta === 'modelo'
      ? 'Desenhe uma elipse em volta de um dente bom (o vizinho da falha). Ela fica tracejada em amarelo.'
      : ferramenta === 'colar'
        ? 'Clique no centro da falha ou do diastema. Diastema: aumente a Largura (ex.: 130%). Pode colar várias vezes.'
        : ferramenta === 'gota'
          ? 'Clique sobre um dente para pegar a cor; depois contorne a falha com o laço.'
          : ferramenta === 'laco'
            ? 'Segure e contorne a falha: ao soltar, ela é preenchida com a cor escolhida.'
            : ferramenta === 'clarear'
              ? claForma === 'dente'
                ? 'Clique ou passe o mouse sobre o dente: só ele é selecionado e clareado. Dente grande: arraste de ponta a ponta.'
                : 'Marque a região; o sistema acha os dentes dentro dela e clareia.'
              : '';

  return (
    <div className="flex flex-col md:flex-row flex-1 min-h-0 bg-slate-950">
      {/* Painel de ferramentas: lateral no computador; no celular fica embaixo e recolhido */}
      <aside
        className={`${painelAberto ? 'block' : 'hidden'} md:block order-last md:order-first w-full md:w-72 max-h-[42vh] md:max-h-none shrink-0 overflow-y-auto bg-slate-900 border-t md:border-t-0 md:border-r border-slate-700 p-3 space-y-5 text-slate-100`}
      >
        <Secao titulo="Desenhar">
          <div className="grid grid-cols-4 gap-1.5">
            {ferramentas.map(({ id, rotulo, Icone }) => (
              <button key={id} type="button" title={rotulo} onClick={() => escolherFerramenta(id)} className={tile(ferramenta === id)}>
                <Icone size={18} />
                {rotulo}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {CORES.map((c) => (
              <button
                key={c}
                type="button"
                aria-label={`Cor ${c}`}
                onClick={() => setCor(c)}
                className={`w-6 h-6 rounded-full border-2 transition ${cor === c ? 'border-white scale-110' : 'border-slate-600'}`}
                style={{ background: c }}
              />
            ))}
            <input type="color" value={cor} onChange={(e) => setCor(e.target.value)} className="w-7 h-7 rounded bg-transparent cursor-pointer" title="Outra cor" />
          </div>
          <Desliza rotulo="Espessura" valor={larg} min={1} max={60} sufixo=" px" aoMudar={setLarg} />
          <Desliza rotulo="Opacidade" valor={Math.round(opac * 100)} min={10} max={100} aoMudar={(v) => setOpac(v / 100)} />
          {(ferramenta === 'retangulo' || ferramenta === 'elipse') && (
            <label className="flex items-center gap-2 text-xs font-semibold">
              <input type="checkbox" checked={preencher} onChange={(e) => setPreencher(e.target.checked)} /> Preencher
            </label>
          )}
          {ferramenta === 'texto' && (
            <input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Texto (clique na imagem)" className="w-full rounded-lg px-2.5 py-1.5 text-xs text-slate-900" />
          )}
        </Secao>

        <Secao titulo="Simular tratamento" dica="Atalhos prontos: já ajustam cor, transparência e mistura.">
          <div className="grid grid-cols-2 gap-1.5">
            {PREDEFINICOES.map((p) => (
              <button key={p.rotulo} type="button" title={p.dica} onClick={() => aplicar(p)} className={tile(false)}>
                <span className="w-4 h-4 rounded-full border border-white/40" style={{ background: p.cor }} />
                {p.rotulo}
              </button>
            ))}
          </div>
        </Secao>

        <Secao titulo="Clareamento automático" dica="Acha os dentes sozinho e clareia, poupando gengiva e lábio.">
          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                ['dente', 'Um dente'],
                ['retangulo', 'Arcada'],
                ['laco', 'Contorno livre'],
              ] as const
            ).map(([forma, rotulo]) => (
              <button
                key={forma}
                type="button"
                onClick={() => {
                  setClaForma(forma);
                  setFerramenta('clarear');
                }}
                className={tile(ferramenta === 'clarear' && claForma === forma)}
              >
                {rotulo}
              </button>
            ))}
          </div>
          <button type="button" onClick={clarearImagemToda} disabled={!pronto || !!selecionando} className={`${pilula} w-full justify-center`}>
            {selecionando ? 'Trabalhando...' : 'Clarear dentes automaticamente'}
          </button>
          <Desliza rotulo="Intensidade" valor={claForca} min={10} max={100} aoMudar={setClaForca} />
          {/* Caixa da IA de dentes (dentes.onnx): só aparece se o modelo existir; sem ele não há o que ligar ou desligar */}
          {(iaEstado === 'pronta' || iaEstado === 'carregando' || iaEstado === 'erro') && (
            <div className="rounded-lg border border-slate-700 bg-slate-800/60 px-2.5 py-2 space-y-1">
              <label className="flex items-center gap-2 text-xs font-semibold">
                <input type="checkbox" checked={usarIA} disabled={iaEstado !== 'pronta'} onChange={(e) => setUsarIA(e.target.checked)} /> Usar IA de dentes
              </label>
              <p className="text-[11px] leading-snug text-slate-500">
                {iaEstado === 'pronta' && 'IA ativa: seleção mais precisa, feita no seu aparelho.'}
                {iaEstado === 'carregando' && 'Carregando a IA de dentes...'}
                {iaEstado === 'erro' && 'Não foi possível rodar a IA: usando detecção por cor.'}
              </p>
            </div>
          )}
          {/* Status do MobileSAM (só no "Um dente") */}
          {claForma === 'dente' && samEstado !== 'verificando' && (
            <p className="text-[11px] leading-snug text-slate-500">
              {samEstado === 'pronto' && 'Um dente: IA (MobileSAM) pronta — passe o mouse sobre o dente.'}
              {samEstado === 'preparando' && 'Um dente: preparando a IA (MobileSAM)...'}
              {samEstado === 'nenhum' && 'Um dente: modelo MobileSAM não instalado, usando seleção por cor.'}
              {samEstado === 'erro' && 'Um dente: não foi possível rodar o MobileSAM, usando seleção por cor.'}
            </p>
          )}
          <Desliza rotulo="Sensibilidade (ajuste fino)" valor={claSens} min={0} max={100} aoMudar={setClaSens} />
          <p className="text-[11px] text-slate-500 leading-snug -mt-1">Gengiva ou lábio clareando? Diminua. Dente ficando de fora? Aumente.</p>
          <label className="flex items-center gap-2 text-xs font-semibold" title="Ignora gengiva, lábio e a boca escura">
            <input type="checkbox" checked={soDentes} onChange={(e) => setSoDentes(e.target.checked)} /> Só dentes (poupa gengiva e lábio)
          </label>
        </Secao>

        <Secao titulo="Completar dentes" dica="Falha, diastema ou dente pequeno.">
          <div className="grid grid-cols-2 gap-1.5">
            <button type="button" onClick={() => setFerramenta('modelo')} className={tile(ferramenta === 'modelo')} title="Elipse em volta de um dente bom">
              1. Marcar dente modelo
            </button>
            <button type="button" onClick={() => setFerramenta('colar')} className={tile(ferramenta === 'colar')} title="Clique onde o dente deve aparecer">
              2. Colocar dente
            </button>
            <button type="button" onClick={aumentarModelo} className={tile(false)} title="Cola o modelo por cima dele mesmo, maior">
              Aumentar o dente modelo
            </button>
            <button type="button" onClick={() => setFerramenta('gota')} className={tile(ferramenta === 'gota')} title="Pega a cor de um dente">
              Conta-gotas
            </button>
            <button type="button" onClick={() => setFerramenta('laco')} className={`${tile(ferramenta === 'laco')} col-span-2`} title="Contorne a falha para preencher com a cor escolhida">
              Preencher falha (laço)
            </button>
          </div>
          <Desliza rotulo="Largura" valor={largPct} min={50} max={250} aoMudar={setLargPct} />
          <Desliza rotulo="Altura" valor={altPct} min={50} max={250} aoMudar={setAltPct} />
          <Desliza rotulo="Borda suave" valor={suave} min={0} max={60} sufixo="" aoMudar={setSuave} />
          <label className="flex items-center gap-2 text-xs font-semibold">
            <input type="checkbox" checked={espelhar} onChange={(e) => setEspelhar(e.target.checked)} /> Espelhar
          </label>
        </Secao>

        <Secao titulo="Ajustes da imagem">
          <Desliza rotulo="Brilho" valor={brilho} min={50} max={200} aoMudar={setBrilho} />
          <Desliza rotulo="Contraste" valor={contraste} min={50} max={250} aoMudar={setContraste} />
        </Secao>
      </aside>

      {/* Área principal: barra enxuta + foto grande */}
      <div className="flex-1 min-w-0 flex flex-col">
        <div className="flex flex-wrap items-center gap-1.5 md:gap-2 bg-slate-900 border-b border-slate-700 px-2 md:px-3 py-1.5 md:py-2 shrink-0">
          <button type="button" className={pilula} onClick={desfazer} disabled={tracos.length === 0} title="Desfazer (Ctrl+Z)">
            <Undo2 size={16} /> <span className="hidden sm:inline">Desfazer</span> <kbd className="hidden md:inline text-[11px] text-slate-400">Ctrl+Z</kbd>
          </button>
          <button type="button" className={pilula} onClick={refazerUltimo} disabled={refazer.length === 0} title="Refazer (Ctrl+Y ou Ctrl+Shift+Z)">
            <Redo2 size={16} /> <span className="hidden sm:inline">Refazer</span> <kbd className="hidden md:inline text-[11px] text-slate-400">Ctrl+Y</kbd>
          </button>
          <button
            type="button"
            className={pilula}
            onClick={async () => {
              if (tracos.length === 0 || await confirmar('Apagar todas as marcações?', { perigo: true })) {
                setTracos([]);
                setRefazer([]);
              }
            }}
            disabled={tracos.length === 0}
          >
            <Eraser size={16} /> <span className="hidden sm:inline">Limpar</span>
          </button>
          <button type="button" className={`${pilula} md:hidden`} onClick={() => setPainelAberto((v) => !v)}>
            {painelAberto ? 'Fechar ferramentas' : 'Ferramentas'}
          </button>
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-300 ml-1">
            <button type="button" className={pilula} onClick={() => setZoom((z) => Math.max(0.5, +(z - 0.25).toFixed(2)))} title="Diminuir zoom" aria-label="Diminuir zoom">−</button>
            <button type="button" className={pilula} onClick={() => setZoom(1)} title="Ajustar à tela">{Math.round(zoom * 100)}%</button>
            <button type="button" className={pilula} onClick={() => setZoom((z) => Math.min(5, +(z + 0.25).toFixed(2)))} title="Aumentar zoom" aria-label="Aumentar zoom">+</button>
            <input type="range" min={50} max={400} value={Math.min(400, Math.round(zoom * 100))} onChange={(e) => setZoom(Number(e.target.value) / 100)} className="hidden md:block w-28 accent-marca-500" aria-label="Zoom" />
          </div>
          <div className="flex-1" />
          {pacienteId && (
            <>
              <input
                value={tituloNovo}
                onChange={(e) => setTituloNovo(e.target.value)}
                placeholder="Título da nova imagem"
                className="rounded-lg px-2.5 py-1.5 text-xs text-slate-900 w-full sm:w-52"
              />
              <select value={tipoNovo} onChange={(e) => setTipoNovo(e.target.value as TipoExame)} className="rounded-lg px-2 py-1.5 text-xs text-slate-900">
                <option value="DOCUMENTACAO">Documentação / foto</option>
                <option value="PANORAMICA">Panorâmica</option>
                <option value="PERIAPICAL">Periapical</option>
                <option value="TOMOGRAFIA">Tomografia</option>
              </select>
            </>
          )}
          <button type="button" onClick={baixar} disabled={!pronto} className={pilula}>
            <Download size={16} /> <span className="hidden sm:inline">Baixar PNG</span>
          </button>
          {pacienteId && (
            <button
              type="button"
              onClick={salvar}
              disabled={salvando || !pronto}
              className="inline-flex items-center gap-1.5 rounded-lg bg-marca-600 hover:bg-marca-500 px-3.5 py-1.5 text-xs font-bold text-white shadow-md disabled:opacity-50"
            >
              <Save size={16} /> {salvando ? 'Salvando...' : 'Salvar como nova imagem'}
            </button>
          )}
        </div>

        {dicaFerramenta && (
          <div className="bg-sky-950/60 border-b border-sky-900 px-3 py-1 text-[12px] text-sky-200 shrink-0">{dicaFerramenta}</div>
        )}

        <div ref={areaRef} className="flex-1 min-h-0 relative overflow-auto bg-black flex p-1 md:p-2">
          {erro ? (
            <p className="m-auto text-sm font-bold text-white px-4 text-center">{erro}</p>
          ) : !pronto ? (
            <p className="m-auto text-sm font-semibold text-slate-200">Carregando imagem...</p>
          ) : null}
          {selecionando && (
            <div className="pointer-events-none absolute right-4 top-3 rounded-lg bg-slate-900/90 px-3 py-1.5 text-xs font-semibold text-sky-200 shadow">{selecionando}</div>
          )}
          <canvas
            ref={canvasRef}
            onPointerDown={aoPressionarToque}
            onPointerMove={aoMoverToque}
            onPointerUp={aoSoltarToqueId}
            onPointerCancel={aoSoltarToqueId}
            className="m-auto touch-none cursor-crosshair rounded shadow-2xl"
            style={{
              display: pronto ? 'block' : 'none',
              maxWidth: zoom === 1 ? '100%' : undefined,
              maxHeight: zoom === 1 ? '100%' : undefined,
              width: zoom === 1 ? undefined : `${zoom * 100}%`,
            }}
          />
        </div>
        {!pacienteId && (
          <div className="bg-slate-900 border-t border-slate-700 px-3 py-1.5 text-[12px] text-slate-400 shrink-0">
            Abra a imagem pelo prontuário do paciente para poder salvar o resultado. O original nunca é alterado.
          </div>
        )}
      </div>
    </div>
  );
}
