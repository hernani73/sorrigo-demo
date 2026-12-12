'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Crop, Image as ImageIcon, Loader2, X } from 'lucide-react';
import {
  type ModoRecorte,
  type Ponto,
  type Quadrilatero,
  aplicarRecorte,
  carregarImagem,
  detectarRecorte,
  quadPadrao,
} from '@/lib/recorte';
import { avisar } from '@/lib/avisos';
import { Modal } from '@/components/ui/Modal';

interface Pedido {
  arquivo: File;
  modo: ModoRecorte;
  resolver: (arquivo: File | null) => void;
}

/** Celular/tablet (tela de toque): onde as fotos vêm da câmera ou da galeria. */
export function ehAparelhoDeToque(): boolean {
  return typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches === true;
}

/**
 * Uso: `const { recortarAutomatico, recortar, modalRecorte } = useRecorteFoto();`
 * - `await recortarAutomatico(arquivo, 'ROSTO')` recorta sozinho, sem perguntar
 *   (devolve a foto original se não encontrar o rosto/documento);
 * - `await recortar(arquivo, 'DOCUMENTO')` abre a tela para ajustar à mão e devolve
 *   a foto recortada, a original ou null (cancelou).
 * Coloque `{modalRecorte}` em qualquer lugar do JSX.
 */
export function useRecorteFoto() {
  const [pedido, setPedido] = useState<Pedido | null>(null);
  const [processando, setProcessando] = useState<ModoRecorte | null>(null);

  const recortarAutomatico = useCallback(
    async (arquivo: File, modo: ModoRecorte): Promise<{ arquivo: File; recortou: boolean }> => {
      setProcessando(modo);
      let img: HTMLImageElement | null = null;
      try {
        img = await carregarImagem(arquivo);
        const quad = await detectarRecorte(img, modo);
        if (!quad) return { arquivo, recortou: false };
        const { arquivo: nome, ladoMaximo } = NOME_MODO[modo];
        return { arquivo: await aplicarRecorte(img, quad, ladoMaximo, nome), recortou: true };
      } catch (erro) {
        console.warn('Recorte automático falhou; usando a foto inteira.', erro);
        return { arquivo, recortou: false };
      } finally {
        if (img) URL.revokeObjectURL(img.src);
        setProcessando(null);
      }
    },
    []
  );

  const recortar = useCallback(
    (arquivo: File, modo: ModoRecorte) =>
      new Promise<File | null>((resolver) => setPedido({ arquivo, modo, resolver })),
    []
  );

  const modalRecorte = processando ? (
    <AvisoRecortando modo={processando} />
  ) : pedido ? (
    <ModalRecorteFoto
      key={`${pedido.arquivo.name}-${pedido.arquivo.lastModified}-${pedido.arquivo.size}`}
      arquivo={pedido.arquivo}
      modo={pedido.modo}
      onConcluir={(arquivo) => {
        pedido.resolver(arquivo);
        setPedido(null);
      }}
    />
  ) : null;

  return { recortarAutomatico, recortar, modalRecorte };
}

function AvisoRecortando({ modo }: { modo: ModoRecorte }) {
  return createPortal(
    <div className="fixed inset-0 z-[120] bg-black/50 flex items-center justify-center p-6" role="status">
      <div className="bg-white rounded-xl shadow-xl px-5 py-4 flex items-center gap-3 text-sm font-semibold text-slate-700">
        <Loader2 size={24} className="animate-spin text-marca-600" />
        {modo === 'ROSTO' ? 'Recortando o rosto...' : 'Recortando o exame...'}
      </div>
    </div>,
    document.body
  );
}

const NOME_MODO: Record<ModoRecorte, { procurando: string; achou: string; naoAchou: string; arquivo: string; ladoMaximo: number }> = {
  ROSTO: {
    procurando: 'Procurando o rosto...',
    achou: 'Rosto encontrado. Arraste a moldura ou os cantos se quiser ajustar.',
    naoAchou: 'Não encontrei o rosto automaticamente. Arraste a moldura até ele.',
    arquivo: 'rosto.jpg',
    ladoMaximo: 800,
  },
  DOCUMENTO: {
    procurando: 'Procurando o exame / documento...',
    achou: 'Bordas encontradas. Arraste os cantos se quiser ajustar.',
    naoAchou: 'Não encontrei as bordas automaticamente. Arraste os 4 cantos até elas.',
    arquivo: 'exame.jpg',
    ladoMaximo: 3000,
  },
};

function ModalRecorteFoto({
  arquivo,
  modo,
  onConcluir,
}: {
  arquivo: File;
  modo: ModoRecorte;
  onConcluir: (arquivo: File | null) => void;
}) {
  const textos = NOME_MODO[modo];
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [quad, setQuad] = useState<Quadrilatero | null>(null);
  const [estado, setEstado] = useState<'carregando' | 'achou' | 'naoAchou' | 'erro'>('carregando');
  const [aplicando, setAplicando] = useState(false);
  const areaRef = useRef<HTMLDivElement>(null);
  const [tela, setTela] = useState<{ w: number; h: number } | null>(null);
  const arrasto = useRef<{ indice: number | 'tudo'; inicio: Ponto; quadInicial: Quadrilatero } | null>(null);

  // Carrega a foto e procura o recorte.
  useEffect(() => {
    let ativo = true;
    let urlAberta: string | null = null;
    (async () => {
      try {
        const imagem = await carregarImagem(arquivo);
        urlAberta = imagem.src;
        if (!ativo) {
          URL.revokeObjectURL(urlAberta);
          return;
        }
        setImg(imagem);
        const detectado = await detectarRecorte(imagem, modo);
        if (!ativo) return;
        setQuad(detectado ?? quadPadrao(imagem.naturalWidth, imagem.naturalHeight, modo));
        setEstado(detectado ? 'achou' : 'naoAchou');
      } catch {
        if (ativo) setEstado('erro');
      }
    })();
    return () => {
      ativo = false;
      if (urlAberta) URL.revokeObjectURL(urlAberta);
    };
  }, [arquivo, modo]);

  // Tamanho da foto na tela (encaixada na área disponível).
  useLayoutEffect(() => {
    if (!img || !areaRef.current) return;
    const medir = () => {
      const r = areaRef.current!.getBoundingClientRect();
      const s = Math.min(r.width / img.naturalWidth, r.height / img.naturalHeight);
      setTela({ w: img.naturalWidth * s, h: img.naturalHeight * s });
    };
    medir();
    window.addEventListener('resize', medir);
    return () => window.removeEventListener('resize', medir);
  }, [img]);

  // Trava a rolagem da página enquanto a tela de recorte está aberta.
  useEffect(() => {
    const antes = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = antes;
    };
  }, []);

  const escala = img && tela ? tela.w / img.naturalWidth : 1;

  function pontoDoEvento(e: React.PointerEvent): Ponto {
    const r = (e.currentTarget as SVGElement).ownerSVGElement?.getBoundingClientRect() ??
      (e.currentTarget as SVGElement).getBoundingClientRect();
    return { x: (e.clientX - r.left) / escala, y: (e.clientY - r.top) / escala };
  }

  function iniciarArrasto(e: React.PointerEvent, indice: number | 'tudo') {
    if (!quad) return;
    e.preventDefault();
    e.stopPropagation();
    try {
      (e.currentTarget as Element).setPointerCapture(e.pointerId);
    } catch {
      // sem captura o arrasto ainda funciona enquanto o dedo estiver sobre a foto
    }
    arrasto.current = { indice, inicio: pontoDoEvento(e), quadInicial: quad };
  }

  function mover(e: React.PointerEvent) {
    const a = arrasto.current;
    if (!a || !img) return;
    const W = img.naturalWidth;
    const H = img.naturalHeight;
    const p = pontoDoEvento(e);
    const dx = p.x - a.inicio.x;
    const dy = p.y - a.inicio.y;
    const q = a.quadInicial;
    const limitar = (pt: Ponto): Ponto => ({ x: Math.min(W, Math.max(0, pt.x)), y: Math.min(H, Math.max(0, pt.y)) });

    if (a.indice === 'tudo') {
      // Move a moldura inteira sem sair da foto.
      const xs = q.map((pt) => pt.x);
      const ys = q.map((pt) => pt.y);
      const mx = Math.min(Math.max(dx, -Math.min(...xs)), W - Math.max(...xs));
      const my = Math.min(Math.max(dy, -Math.min(...ys)), H - Math.max(...ys));
      setQuad(q.map((pt) => ({ x: pt.x + mx, y: pt.y + my })) as Quadrilatero);
      return;
    }

    const i = a.indice;
    const novo = limitar({ x: q[i].x + dx, y: q[i].y + dy });
    if (modo === 'ROSTO') {
      // Rosto: moldura sempre retangular; o canto oposto fica parado.
      const oposto = q[(i + 2) % 4];
      const minTam = 40;
      const x1 = Math.min(novo.x, oposto.x);
      const x2 = Math.max(novo.x, oposto.x, x1 + minTam);
      const y1 = Math.min(novo.y, oposto.y);
      const y2 = Math.max(novo.y, oposto.y, y1 + minTam);
      setQuad([
        { x: x1, y: y1 },
        { x: x2, y: y1 },
        { x: x2, y: y2 },
        { x: x1, y: y2 },
      ]);
    } else {
      const copia = [...q] as Quadrilatero;
      copia[i] = novo;
      setQuad(copia);
    }
  }

  function soltar() {
    arrasto.current = null;
  }

  async function confirmar() {
    if (!img || !quad) return;
    setAplicando(true);
    try {
      // Dá tempo de a tela mostrar "Recortando..." antes do cálculo pesado.
      await new Promise((r) => setTimeout(r, 30));
      onConcluir(await aplicarRecorte(img, quad, textos.ladoMaximo, textos.arquivo));
    } catch (erro) {
      console.error('Erro ao recortar:', erro);
      avisar.erro('Não foi possível recortar a foto. A foto original será usada.');
      onConcluir(arquivo);
    }
  }

  const pontosTela = quad?.map((p) => ({ x: p.x * escala, y: p.y * escala }));
  const caminho = pontosTela ? `M${pontosTela.map((p) => `${p.x},${p.y}`).join(' L')} Z` : '';

  // Portal no <body>: fica acima do menu inferior e de qualquer painel da página.
  return createPortal(
    <Modal rotulo="Recortar foto" className="fixed inset-0 z-[120] bg-slate-950 flex flex-col text-white select-none">
      <div className="flex items-center gap-2 px-4 py-3 border-b border-white/10">
        <Crop size={22} className="text-marca-300" />
        <span className="font-bold text-sm">{modo === 'ROSTO' ? 'Recortar o rosto' : 'Recortar o exame / documento'}</span>
        <button type="button" onClick={() => onConcluir(null)} className="ml-auto p-1.5 rounded hover:bg-white/10" title="Cancelar">
          <X size={22} />
        </button>
      </div>

      <p className="px-4 py-2 text-xs text-slate-300 min-h-[2.25rem] flex items-center gap-2">
        {estado === 'carregando' && <Loader2 size={18} className="animate-spin" />}
        {estado === 'carregando'
          ? textos.procurando
          : estado === 'achou'
            ? textos.achou
            : estado === 'naoAchou'
              ? textos.naoAchou
              : 'Não foi possível abrir esta imagem.'}
      </p>

      <div ref={areaRef} className="flex-1 min-h-0 mx-4 mb-3 flex items-center justify-center">
        {img && tela && (
          <div className="relative" style={{ width: tela.w, height: tela.h }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={img.src} alt="Foto a recortar" draggable={false} className="w-full h-full" />
            {pontosTela && (
              <svg
                width={tela.w}
                height={tela.h}
                className="absolute inset-0 touch-none"
                onPointerMove={mover}
                onPointerUp={soltar}
                onPointerCancel={soltar}
              >
                {/* Escurece o que fica fora do recorte */}
                <path d={`M0,0 H${tela.w} V${tela.h} H0 Z ${caminho}`} fill="rgba(2,6,23,0.6)" fillRule="evenodd" />
                <path
                  d={caminho}
                  fill="rgba(255,255,255,0.02)"
                  stroke="#60a5fa"
                  strokeWidth={2}
                  className="cursor-move"
                  onPointerDown={(e) => iniciarArrasto(e, 'tudo')}
                />
                {pontosTela.map((p, i) => (
                  <g key={i} onPointerDown={(e) => iniciarArrasto(e, i)} className="cursor-grab">
                    {/* Área de toque maior que o círculo visível */}
                    <circle cx={p.x} cy={p.y} r={22} fill="transparent" />
                    <circle cx={p.x} cy={p.y} r={9} fill="#fff" stroke="#2563eb" strokeWidth={3} />
                  </g>
                ))}
              </svg>
            )}
          </div>
        )}
        {!img && estado !== 'erro' && <Loader2 size={28} className="animate-spin text-slate-400" />}
      </div>

      <div className="grid grid-cols-2 gap-2 px-4 pb-4 pt-1" style={{ paddingBottom: 'max(1rem, env(safe-area-inset-bottom))' }}>
        <button
          type="button"
          onClick={() => onConcluir(arquivo)}
          disabled={aplicando}
          className="inline-flex items-center justify-center gap-2 border border-white/25 hover:bg-white/10 rounded-lg py-3 text-sm font-semibold disabled:opacity-50"
        >
          <ImageIcon size={20} /> Usar foto inteira
        </button>
        <button
          type="button"
          onClick={confirmar}
          disabled={!quad || aplicando}
          className="inline-flex items-center justify-center gap-2 bg-marca-600 hover:bg-marca-700 rounded-lg py-3 text-sm font-bold disabled:opacity-50"
        >
          {aplicando ? <Loader2 size={20} className="animate-spin" /> : <Check size={20} />}
          {aplicando ? 'Recortando...' : 'Usar recorte'}
        </button>
      </div>
    </Modal>,
    document.body
  );
}
