'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Box, Camera, Check, FileText, FolderOpen, Loader2, RefreshCw, Trash2, Upload, X } from 'lucide-react';
import { comprimirExameImagem, salvarExameImagem, type TipoExame } from '@/lib/exameImagem';
import { ehArquivoModelo3D } from '@/lib/modelo3d';
import { confirmar } from '@/lib/avisos';
import { Modal } from '@/components/ui/Modal';

/*
 * "Adquirir imagem": traz para o prontuário imagens de Scanner, Radiografia Digital,
 * Câmera Intraoral e Scanner Oral (modelos 3D).
 *
 * - Câmera intraoral: a maioria é uma câmera USB comum (UVC); o navegador mostra o
 *   vídeo ao vivo e captura o quadro. O botão físico da câmera costuma funcionar
 *   como tecla (Espaço/Enter), então também captura.
 * - Scanner e radiografia digital: o navegador não conversa com drivers TWAIN nem com
 *   o sensor; o programa do aparelho salva as imagens numa pasta. Aqui escolhemos a
 *   pasta (Chrome/Edge) e as imagens novas aparecem sozinhas, ou escolhemos arquivos.
 * - Scanner oral: o software do scanner exporta o modelo 3D (STL, PLY ou OBJ) numa
 *   pasta; mesmo caminho da radiografia. O modelo abre no visualizador 3D do prontuário.
 */

type Fonte = 'SCANNER' | 'RADIOGRAFIA' | 'CAMERA' | 'SCANNER_ORAL';

interface ConfigFonte {
  rotulo: string;
  tituloBase: string;
  tipoPadrao: TipoExame;
}

const FONTES: Record<Fonte, ConfigFonte> = {
  SCANNER: { rotulo: 'Scanner', tituloBase: 'Documento digitalizado', tipoPadrao: 'DOCUMENTACAO' },
  RADIOGRAFIA: { rotulo: 'Radiografia digital', tituloBase: 'Radiografia digital', tipoPadrao: 'PERIAPICAL' },
  CAMERA: { rotulo: 'Câmera intraoral', tituloBase: 'Foto intraoral', tipoPadrao: 'DOCUMENTACAO' },
  SCANNER_ORAL: { rotulo: 'Scanner oral', tituloBase: 'Escaneamento oral', tipoPadrao: 'DOCUMENTACAO' },
};

const ORDEM_FONTES: Fonte[] = ['SCANNER', 'RADIOGRAFIA', 'CAMERA', 'SCANNER_ORAL'];

const ARQUIVO_ACEITO = /\.(jpe?g|png|webp|bmp|gif|pdf)$/i;
const MODELO_ACEITO = /\.(stl|ply|obj)$/i;
/** O scanner oral também aceita as fotos e o PDF de relatório que o software exporta. */
function arquivoAceito(nome: string, fonte: Fonte) {
  return ARQUIVO_ACEITO.test(nome) || (fonte === 'SCANNER_ORAL' && MODELO_ACEITO.test(nome));
}

// O Storage recusa arquivos acima do limite do plano (50 MB no padrão do Supabase).
const MAX_MODELO_MB = 50;

interface ItemImagem {
  id: string;
  fonte: Fonte;
  arquivo: File;
  titulo: string;
  tipo: TipoExame;
  dente: string;
}

/* ------------------------------ ícones ------------------------------ */

function IconeFonte({ fonte, tamanho = 44 }: { fonte: Fonte; tamanho?: number }) {
  return (
    <svg viewBox="0 0 48 48" width={tamanho} height={tamanho} aria-hidden className="shrink-0">
      {fonte === 'SCANNER' && (
        <>
          <rect x={13} y={5} width={22} height={16} rx={1.5} fill="#fff" stroke="#94a3b8" strokeWidth={1.6} />
          <path d="M17 10H31M17 14H31M17 18H26" stroke="#cbd5e1" strokeWidth={1.6} strokeLinecap="round" />
          <rect x={5} y={22} width={38} height={7} rx={2} fill="#e2e8f0" stroke="#64748b" strokeWidth={1.8} />
          <rect x={5} y={29} width={38} height={12} rx={3} fill="#94a3b8" stroke="#475569" strokeWidth={1.8} />
          <rect x={9} y={33} width={16} height={3.4} rx={1.7} fill="#22c55e" />
          <circle cx={36} cy={35} r={1.8} fill="#e2e8f0" />
        </>
      )}
      {fonte === 'RADIOGRAFIA' && (
        <>
          <rect x={12} y={4} width={24} height={32} rx={5} fill="#e0f2fe" stroke="#0369a1" strokeWidth={1.8} />
          <rect x={16} y={8} width={16} height={24} rx={2.5} fill="#1e293b" />
          <path
            d="M19 12C17.6 12 17 13.6 17.3 15.2C17.6 16.8 18 18.6 18.4 22C18.7 24.4 19.6 24.4 19.9 22.2C20.2 20.6 22.6 20.6 24 20.6C25.4 20.6 27.8 20.6 28.1 22.2C28.4 24.4 29.3 24.4 29.6 22C30 18.6 30.4 16.8 30.7 15.2C31 13.6 30.4 12 29 12C27.6 12 26.2 12.8 24 12.8C21.8 12.8 20.4 12 19 12Z"
            fill="#e2e8f0"
          />
          <path d="M24 36V42Q24 45 28 45H38" stroke="#475569" strokeWidth={2.4} fill="none" strokeLinecap="round" />
        </>
      )}
      {fonte === 'SCANNER_ORAL' && (
        <>
          {/* Arcada em malha (modelo 3D) e a ponteira do scanner */}
          <path d="M6 40C6 26 12 20 22 20C32 20 38 26 38 40" fill="#e0f2fe" stroke="#0369a1" strokeWidth={1.8} strokeLinecap="round" />
          <path d="M9 36L22 24L35 36M13 31L22 36L31 31M9 36H35M22 24V36" stroke="#0369a1" strokeWidth={1.1} fill="none" />
          <g transform="rotate(35 36 14)">
            <rect x={32} y={13} width={8} height={30} rx={4} fill="#475569" stroke="#1e293b" strokeWidth={1.6} />
            <rect x={29.5} y={3} width={13} height={13} rx={3.5} fill="#cbd5e1" stroke="#1e293b" strokeWidth={1.6} />
            <rect x={32} y={6} width={8} height={5} rx={1.5} fill="#22c55e" />
          </g>
        </>
      )}
      {fonte === 'CAMERA' && (
        <g transform="rotate(-35 24 24)">
          <rect x={19.5} y={17} width={9} height={27} rx={4.5} fill="#94a3b8" stroke="#475569" strokeWidth={1.8} />
          <rect x={16} y={4} width={16} height={16} rx={6} fill="#e0f2fe" stroke="#0369a1" strokeWidth={1.8} />
          <circle cx={24} cy={12} r={4.6} fill="#0ea5e9" stroke="#0c4a6e" strokeWidth={1.2} />
          <circle cx={22.4} cy={10.4} r={1.3} fill="#fff" />
        </g>
      )}
    </svg>
  );
}

/* ---------------------------- miniatura ----------------------------- */

function Miniatura({ arquivo, className = '' }: { arquivo: File; className?: string }) {
  const ehPdf = arquivo.type === 'application/pdf';
  const eh3d = ehArquivoModelo3D(arquivo.name);
  const url = useMemo(() => (ehPdf || eh3d ? null : URL.createObjectURL(arquivo)), [arquivo, ehPdf, eh3d]);
  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url);
    },
    [url]
  );
  if (!url) {
    return (
      <span className={`flex items-center justify-center bg-slate-100 text-slate-500 ${className}`}>
        {eh3d ? <Box size={26} className="text-marca-600" /> : <FileText size={24} />}
      </span>
    );
  }
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={url} alt="" loading="lazy" decoding="async" className={`object-cover bg-slate-900 ${className}`} />;
}

/* --------------------- scanner / radiografia (pasta) ---------------------- */

interface EntradaPasta {
  kind: 'file' | 'directory';
  name: string;
  getFile?: () => Promise<File>;
}
interface PastaHandle {
  name: string;
  values: () => AsyncIterable<EntradaPasta>;
}
type EscolherPasta = (opcoes?: { mode?: 'read' }) => Promise<PastaHandle>;

function pastaSuportada(): boolean {
  return typeof window !== 'undefined' && 'showDirectoryPicker' in window;
}

interface ArquivoDaPasta {
  chave: string;
  arquivo: File;
  /** Apareceu na pasta depois de ela ser escolhida. */
  novo: boolean;
}

function chaveDoArquivo(f: File) {
  return `${f.name}|${f.lastModified}|${f.size}`;
}

function ImportarArquivos({
  fonte,
  aoAdicionar,
}: {
  fonte: Fonte;
  aoAdicionar: (fonte: Fonte, arquivos: File[]) => Promise<void>;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [pasta, setPasta] = useState<PastaHandle | null>(null);
  const [lista, setLista] = useState<ArquivoDaPasta[]>([]);
  const [escolhidas, setEscolhidas] = useState<Set<string>>(new Set());
  const [adicionadas, setAdicionadas] = useState<Set<string>>(new Set());
  const [monitorando, setMonitorando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [adicionando, setAdicionando] = useState(false);
  // Arquivos que já estavam na pasta quando ela foi escolhida (os demais são "novos").
  const baseRef = useRef<Set<string> | null>(null);
  const autoRef = useRef<Set<string>>(new Set());

  const ler = useCallback(async (p: PastaHandle) => {
    try {
      const encontrados: ArquivoDaPasta[] = [];
      for await (const entrada of p.values()) {
        if (entrada.kind !== 'file' || !entrada.getFile || !arquivoAceito(entrada.name, fonte)) continue;
        const arquivo = await entrada.getFile();
        encontrados.push({ chave: chaveDoArquivo(arquivo), arquivo, novo: false });
      }
      encontrados.sort((a, b) => b.arquivo.lastModified - a.arquivo.lastModified);
      const recentes = encontrados.slice(0, 60);

      if (baseRef.current === null) {
        baseRef.current = new Set(recentes.map((i) => i.chave));
      } else {
        // Arquivo que apareceu depois de a pasta ser escolhida: já vem marcado.
        const novos = recentes.filter((i) => !baseRef.current?.has(i.chave) && !autoRef.current.has(i.chave));
        if (novos.length > 0) {
          novos.forEach((i) => autoRef.current.add(i.chave));
          setEscolhidas((atual) => new Set([...atual, ...novos.map((i) => i.chave)]));
        }
      }
      const base = baseRef.current;
      setLista(recentes.map((i) => ({ ...i, novo: base !== null && !base.has(i.chave) })));
      setErro(null);
    } catch {
      setErro('Não consegui ler a pasta. Se o aviso de permissão sumiu, escolha a pasta de novo.');
      setMonitorando(false);
    }
  }, [fonte]);

  useEffect(() => {
    if (!pasta || !monitorando) return;
    const relogio = setInterval(() => void ler(pasta), 3000);
    return () => clearInterval(relogio);
  }, [pasta, monitorando, ler]);

  async function escolherPasta() {
    const escolher = (window as unknown as { showDirectoryPicker?: EscolherPasta }).showDirectoryPicker;
    if (!escolher) return;
    try {
      const p = await (window as unknown as { showDirectoryPicker: EscolherPasta }).showDirectoryPicker({
        mode: 'read',
      });
      baseRef.current = null;
      autoRef.current = new Set();
      setEscolhidas(new Set());
      setAdicionadas(new Set());
      setLista([]);
      setPasta(p);
      setMonitorando(true);
      await ler(p);
    } catch (e) {
      if ((e as { name?: string }).name !== 'AbortError') setErro('Não foi possível abrir a pasta.');
    }
  }

  function alternar(chave: string) {
    setEscolhidas((atual) => {
      const novo = new Set(atual);
      if (novo.has(chave)) novo.delete(chave);
      else novo.add(chave);
      return novo;
    });
  }

  async function adicionarEscolhidas() {
    const selecionados = lista.filter((i) => escolhidas.has(i.chave));
    if (selecionados.length === 0) return;
    setAdicionando(true);
    // Mais antigo primeiro, para a numeração seguir a ordem em que foram feitas.
    const ordenados = [...selecionados].sort((a, b) => a.arquivo.lastModified - b.arquivo.lastModified);
    await aoAdicionar(fonte, ordenados.map((i) => i.arquivo));
    setAdicionadas((atual) => new Set([...atual, ...selecionados.map((i) => i.chave)]));
    setEscolhidas(new Set());
    setAdicionando(false);
  }

  const textoAjuda =
    fonte === 'SCANNER_ORAL'
      ? `Exporte o escaneamento no software do scanner oral (3Shape, iTero, Medit, Carestream, Shining 3D etc.) como STL, PLY ou OBJ e salve numa pasta. Escolha essa pasta aqui: cada modelo novo aparece sozinho. Fotos e o PDF do relatório também são aceitos. Limite de ${MAX_MODELO_MB} MB por arquivo: se passar, exporte em resolução menor.`
      : fonte === 'SCANNER'
      ? 'Digitalize com o programa do scanner e salve numa pasta (JPG, PNG ou PDF). Escolha essa pasta aqui: cada página nova aparece sozinha.'
      : 'Capture com o programa do sensor e salve ou exporte numa pasta como JPG ou PNG. Escolha essa pasta aqui: cada radiografia nova aparece sozinha. Arquivos DICOM (.dcm) e TIF precisam ser exportados como JPG ou PNG.';

  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-600">{textoAjuda}</p>

      <div className="flex flex-wrap items-center gap-2">
        {pastaSuportada() && (
          <button
            type="button"
            onClick={escolherPasta}
            className="inline-flex items-center gap-2 bg-marca-600 hover:bg-marca-700 text-white text-sm font-semibold px-3.5 py-2.5 rounded-lg"
          >
            <FolderOpen size={20} />
            {pasta ? 'Trocar pasta' : 'Escolher pasta de imagens'}
          </button>
        )}
        <label className="inline-flex items-center gap-2 border border-slate-300 hover:border-marca-500 bg-white text-slate-700 text-sm font-semibold px-3.5 py-2.5 rounded-lg cursor-pointer">
          <Upload size={20} className="text-marca-600" />
          Escolher arquivos
          <input
            ref={inputRef}
            type="file"
            multiple
            accept={fonte === 'SCANNER_ORAL' ? '.stl,.ply,.obj,image/*,application/pdf' : 'image/*,application/pdf'}
            className="hidden"
            onChange={async (e) => {
              const arquivos = Array.from(e.target.files ?? []);
              e.target.value = '';
              if (arquivos.length > 0) await aoAdicionar(fonte, arquivos);
            }}
          />
        </label>
      </div>

      {!pastaSuportada() && (
        <p className="text-[13px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
          Este navegador não permite acompanhar uma pasta. Use o Chrome ou o Edge no computador, ou escolha os arquivos
          manualmente.
        </p>
      )}

      {erro && <p className="text-[13px] text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{erro}</p>}

      {pasta && (
        <div className="border border-slate-200 rounded-lg">
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-slate-200 bg-slate-50 rounded-t-lg">
            <span className="text-sm font-semibold text-slate-700 truncate">
              Pasta: {pasta.name}
              {monitorando && <span className="ml-2 text-[13px] font-normal text-emerald-700">● acompanhando</span>}
            </span>
            <span className="flex items-center gap-3 text-[13px]">
              <label className="inline-flex items-center gap-1.5 text-slate-600">
                <input type="checkbox" checked={monitorando} onChange={(e) => setMonitorando(e.target.checked)} />
                Acompanhar novas imagens
              </label>
              <button
                type="button"
                onClick={() => void ler(pasta)}
                className="inline-flex items-center gap-1 text-marca-700 font-semibold hover:underline"
              >
                <RefreshCw size={15} /> Atualizar
              </button>
            </span>
          </div>

          {lista.length === 0 ? (
            <p className="px-3 py-6 text-center text-sm text-slate-500">
              Nenhum arquivo na pasta ainda. Faça a captura no programa do aparelho e ela aparece aqui.
            </p>
          ) : (
            <ul className="max-h-64 overflow-y-auto divide-y divide-slate-100">
              {lista.map(({ chave, arquivo, novo }) => {
                const jaAdicionada = adicionadas.has(chave);
                return (
                  <li key={chave}>
                    <label className="flex items-center gap-3 px-3 py-2 cursor-pointer hover:bg-slate-50">
                      <input
                        type="checkbox"
                        checked={escolhidas.has(chave)}
                        disabled={jaAdicionada}
                        onChange={() => alternar(chave)}
                      />
                      <Miniatura arquivo={arquivo} className="w-12 h-12 rounded shrink-0" />
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm text-slate-800 truncate">{arquivo.name}</span>
                        <span className="block text-[13px] text-slate-500">
                          {new Date(arquivo.lastModified).toLocaleString('pt-BR', {
                            dateStyle: 'short',
                            timeStyle: 'short',
                          })}
                        </span>
                      </span>
                      {jaAdicionada ? (
                        <span className="inline-flex items-center gap-1 text-[13px] font-semibold text-emerald-700">
                          <Check size={16} /> Na lista
                        </span>
                      ) : (
                        novo && <span className="text-[13px] font-bold text-marca-700 bg-marca-100 rounded px-1.5">NOVA</span>
                      )}
                    </label>
                  </li>
                );
              })}
            </ul>
          )}

          <div className="flex items-center justify-between gap-2 px-3 py-2 border-t border-slate-200 bg-slate-50 rounded-b-lg">
            <span className="text-[13px] text-slate-600">{escolhidas.size} marcada(s)</span>
            <button
              type="button"
              disabled={escolhidas.size === 0 || adicionando}
              onClick={adicionarEscolhidas}
              className="bg-marca-600 hover:bg-marca-700 disabled:opacity-50 text-white text-sm font-semibold px-3.5 py-2 rounded-lg"
            >
              {adicionando ? 'Adicionando...' : 'Adicionar à lista de importação'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/* ------------------------- câmera intraoral ------------------------- */

function mensagemDeErroDaCamera(e: unknown): string {
  const nome = (e as { name?: string }).name;
  if (nome === 'NotAllowedError' || nome === 'SecurityError') {
    return 'O navegador bloqueou a câmera. Clique no cadeado ao lado do endereço do site, permita a câmera e tente de novo.';
  }
  if (nome === 'NotFoundError' || nome === 'OverconstrainedError') {
    return 'Nenhuma câmera encontrada. Conecte a câmera intraoral na porta USB e clique em "Ligar câmera".';
  }
  if (nome === 'NotReadableError' || nome === 'AbortError') {
    return 'A câmera está em uso por outro programa. Feche o software da câmera (ou outra aba que a use) e tente de novo.';
  }
  return 'Não foi possível ligar a câmera.';
}

function CameraIntraoral({ aoCapturar }: { aoCapturar: (arquivo: File) => void }) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const fluxoRef = useRef<MediaStream | null>(null);
  const [ligada, setLigada] = useState(false);
  const [ligando, setLigando] = useState(false);
  const [dispositivos, setDispositivos] = useState<MediaDeviceInfo[]>([]);
  const [dispositivoId, setDispositivoId] = useState('');
  const [espelhar, setEspelhar] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [flash, setFlash] = useState(false);
  const [total, setTotal] = useState(0);

  const atualizarLista = useCallback(async () => {
    try {
      const todos = await navigator.mediaDevices.enumerateDevices();
      setDispositivos(todos.filter((d) => d.kind === 'videoinput'));
    } catch {
      /* sem lista: segue só com a câmera padrão */
    }
  }, []);

  const desligar = useCallback(() => {
    fluxoRef.current?.getTracks().forEach((t) => t.stop());
    fluxoRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setLigada(false);
  }, []);

  const ligar = useCallback(
    async (id?: string) => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setErro('Este navegador não permite usar a câmera (é preciso abrir o sistema por https).');
        return;
      }
      setLigando(true);
      setErro(null);
      fluxoRef.current?.getTracks().forEach((t) => t.stop());
      try {
        const fluxo = await navigator.mediaDevices.getUserMedia({
          video: {
            ...(id ? { deviceId: { exact: id } } : {}),
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          },
          audio: false,
        });
        fluxoRef.current = fluxo;
        if (videoRef.current) {
          videoRef.current.srcObject = fluxo;
          await videoRef.current.play().catch(() => undefined);
        }
        setDispositivoId(fluxo.getVideoTracks()[0]?.getSettings().deviceId ?? id ?? '');
        setLigada(true);
        // Só depois da permissão os nomes das câmeras aparecem na lista.
        await atualizarLista();
      } catch (e) {
        setLigada(false);
        setErro(mensagemDeErroDaCamera(e));
      } finally {
        setLigando(false);
      }
    },
    [atualizarLista]
  );

  // Desliga a câmera ao sair e acompanha câmeras conectadas/removidas.
  useEffect(() => {
    const dispositivosDoNavegador = navigator.mediaDevices;
    dispositivosDoNavegador?.addEventListener?.('devicechange', atualizarLista);
    return () => {
      dispositivosDoNavegador?.removeEventListener?.('devicechange', atualizarLista);
      fluxoRef.current?.getTracks().forEach((t) => t.stop());
      fluxoRef.current = null;
    };
  }, [atualizarLista]);

  const capturar = useCallback(() => {
    const video = videoRef.current;
    if (!video || !fluxoRef.current || video.videoWidth === 0) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    if (espelhar) {
      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        aoCapturar(new File([blob], 'camera_intraoral.jpg', { type: 'image/jpeg', lastModified: Date.now() }));
        setTotal((t) => t + 1);
        setFlash(true);
        setTimeout(() => setFlash(false), 150);
      },
      'image/jpeg',
      0.92
    );
  }, [aoCapturar, espelhar]);

  // O botão físico da câmera intraoral costuma enviar Espaço ou Enter.
  useEffect(() => {
    if (!ligada) return;
    function tecla(e: KeyboardEvent) {
      const alvo = e.target as HTMLElement | null;
      if (alvo && /^(input|textarea|select|button)$/i.test(alvo.tagName)) return;
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        capturar();
      }
    }
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [ligada, capturar]);

  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-600">
        Conecte a câmera intraoral no USB, clique em &quot;Ligar câmera&quot; e capture. O botão da própria câmera (ou
        a tecla Espaço) também tira a foto.
      </p>

      <div className="flex flex-wrap items-center gap-2">
        {!ligada ? (
          <button
            type="button"
            onClick={() => ligar(dispositivoId || undefined)}
            disabled={ligando}
            className="inline-flex items-center gap-2 bg-marca-600 hover:bg-marca-700 disabled:opacity-60 text-white text-sm font-semibold px-3.5 py-2.5 rounded-lg"
          >
            {ligando ? <Loader2 size={20} className="animate-spin" /> : <Camera size={20} />}
            Ligar câmera
          </button>
        ) : (
          <button
            type="button"
            onClick={desligar}
            className="inline-flex items-center gap-2 border border-slate-300 bg-white text-slate-700 text-sm font-semibold px-3.5 py-2.5 rounded-lg hover:bg-slate-50"
          >
            Desligar câmera
          </button>
        )}

        {dispositivos.length > 1 && (
          <select
            value={dispositivoId}
            onChange={(e) => {
              setDispositivoId(e.target.value);
              void ligar(e.target.value);
            }}
            className="border border-slate-300 rounded-lg px-2.5 py-2.5 text-sm max-w-64"
            aria-label="Escolher câmera"
          >
            {dispositivos.map((d, i) => (
              <option key={d.deviceId || i} value={d.deviceId}>
                {d.label || `Câmera ${i + 1}`}
              </option>
            ))}
          </select>
        )}

        <label className="inline-flex items-center gap-1.5 text-sm text-slate-600">
          <input type="checkbox" checked={espelhar} onChange={(e) => setEspelhar(e.target.checked)} />
          Espelhar imagem
        </label>
      </div>

      {erro && <p className="text-[13px] text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{erro}</p>}

      <div className="relative rounded-lg overflow-hidden bg-slate-900 aspect-video max-h-[46vh] mx-auto">
        <video
          ref={videoRef}
          muted
          playsInline
          className="w-full h-full object-contain"
          style={espelhar ? { transform: 'scaleX(-1)' } : undefined}
        />
        {!ligada && (
          <div className="absolute inset-0 flex items-center justify-center text-slate-400 text-sm">
            A imagem da câmera aparece aqui
          </div>
        )}
        {flash && <div className="absolute inset-0 bg-white/80" />}
      </div>

      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={capturar}
          disabled={!ligada}
          className="inline-flex items-center gap-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-base font-bold px-5 py-3 rounded-lg"
        >
          <Camera size={22} /> Capturar foto
        </button>
        <span className="text-sm text-slate-600">{total > 0 ? `${total} foto(s) capturada(s)` : ''}</span>
      </div>
    </div>
  );
}

/* ------------------------------ janela ------------------------------ */

interface AdquirirImagemProps {
  pacienteId: string;
  pacienteNome: string;
  onFechar: () => void;
  /** Chamado depois de importar, para recarregar a lista de exames. */
  onConcluir: () => void;
}

export function AdquirirImagem({ pacienteId, pacienteNome, onFechar, onConcluir }: AdquirirImagemProps) {
  const [fonte, setFonte] = useState<Fonte>('CAMERA');
  const [itens, setItens] = useState<ItemImagem[]>([]);
  const [avisos, setAvisos] = useState<string[]>([]);
  const [enviando, setEnviando] = useState(false);
  const [progresso, setProgresso] = useState(0);
  const [erroEnvio, setErroEnvio] = useState<string | null>(null);
  // Quantas já entraram por fonte, para numerar as descrições.
  const contagemRef = useRef<Record<Fonte, number>>({ SCANNER: 0, RADIOGRAFIA: 0, CAMERA: 0, SCANNER_ORAL: 0 });

  const adicionar = useCallback(async (origem: Fonte, arquivos: File[]) => {
    const novos: ItemImagem[] = [];
    const problemas: string[] = [];
    const agora = new Date().toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

    for (const original of arquivos) {
      let pronto = original;
      if (ehArquivoModelo3D(original.name)) {
        if (original.size > MAX_MODELO_MB * 1024 * 1024) {
          problemas.push(
            `${original.name}: tem ${(original.size / 1024 / 1024).toFixed(0)} MB, acima do limite de ${MAX_MODELO_MB} MB. Exporte em resolução menor.`
          );
          continue;
        }
      } else if (original.type !== 'application/pdf') {
        try {
          pronto = await comprimirExameImagem(original);
        } catch {
          problemas.push(
            `${original.name}: não consegui ler como imagem (use JPG, PNG, WEBP ou PDF; DICOM e TIF precisam ser convertidos).`
          );
          continue;
        }
      }
      contagemRef.current[origem] += 1;
      const n = contagemRef.current[origem];
      const cfg = FONTES[origem];
      novos.push({
        id: `${Date.now()}_${Math.random().toString(36).substring(2, 8)}`,
        fonte: origem,
        arquivo: pronto,
        titulo: `${cfg.tituloBase} ${agora}${n > 1 ? ` (${n})` : ''}`,
        tipo: cfg.tipoPadrao,
        dente: '',
      });
    }
    if (novos.length > 0) setItens((atual) => [...atual, ...novos]);
    setAvisos(problemas);
  }, []);

  const adicionarDaCamera = useCallback((arquivo: File) => void adicionar('CAMERA', [arquivo]), [adicionar]);

  function alterar(id: string, parte: Partial<ItemImagem>) {
    setItens((atual) => atual.map((i) => (i.id === id ? { ...i, ...parte } : i)));
  }

  function remover(id: string) {
    setItens((atual) => atual.filter((i) => i.id !== id));
  }

  async function tentarFechar() {
    if (enviando) return;
    if (itens.length > 0 && !await confirmar('Descartar as imagens que ainda não foram importadas?', { perigo: true })) return;
    onFechar();
  }

  async function importar() {
    if (itens.length === 0 || enviando) return;
    if (itens.some((i) => !i.titulo.trim())) {
      setErroEnvio('Dê uma descrição para todas as imagens.');
      return;
    }
    setEnviando(true);
    setErroEnvio(null);
    setProgresso(0);

    const restantes = [...itens];
    for (const item of itens) {
      const { erro } = await salvarExameImagem({
        pacienteId,
        titulo: item.titulo.trim(),
        tipo: item.tipo,
        dente: item.dente ? parseInt(item.dente, 10) : null,
        arquivo: item.arquivo,
      });
      if (erro) {
        // As que já foram saem da lista; as demais ficam para tentar de novo.
        setItens(restantes);
        setErroEnvio(erro);
        setEnviando(false);
        onConcluir();
        return;
      }
      restantes.shift();
      setProgresso((p) => p + 1);
    }
    setEnviando(false);
    onConcluir();
    onFechar();
  }

  return (
    <Modal onFechar={tentarFechar} rotulo="Adquirir imagens" className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/60 p-3">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl max-h-[94vh] flex flex-col">
        <div className="flex items-center justify-between gap-3 px-5 py-3 border-b border-slate-200">
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-slate-800">Adquirir imagem</h2>
            <p className="text-sm text-slate-500 truncate">Paciente: {pacienteNome}</p>
          </div>
          <button
            type="button"
            onClick={tentarFechar}
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100"
            title="Fechar"
          >
            <X size={22} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {ORDEM_FONTES.map((f) => {
              const ativa = f === fonte;
              return (
                <button
                  key={f}
                  type="button"
                  onClick={() => setFonte(f)}
                  aria-pressed={ativa}
                  className={`flex flex-col items-center gap-1 rounded-xl border px-2 py-3 text-sm font-semibold transition ${
                    ativa
                      ? 'border-marca-500 bg-marca-50 text-marca-800 ring-2 ring-marca-400'
                      : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <IconeFonte fonte={f} tamanho={48} />
                  {FONTES[f].rotulo}
                </button>
              );
            })}
          </div>

          {/* A câmera fica montada enquanto a janela está aberta: trocar de aba não perde o vídeo. */}
          <div className={fonte === 'CAMERA' ? '' : 'hidden'}>
            <CameraIntraoral aoCapturar={adicionarDaCamera} />
          </div>
          {fonte !== 'CAMERA' && (
            <ImportarArquivos key={fonte} fonte={fonte} aoAdicionar={adicionar} />
          )}

          {avisos.length > 0 && (
            <ul className="text-[13px] text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2 space-y-1">
              {avisos.map((a) => (
                <li key={a}>{a}</li>
              ))}
            </ul>
          )}

          <div>
            <h3 className="text-sm font-bold text-slate-800 mb-2">
              Imagens para importar {itens.length > 0 && `(${itens.length})`}
            </h3>
            {itens.length === 0 ? (
              <p className="text-sm text-slate-500 border border-dashed border-slate-300 rounded-lg px-3 py-5 text-center">
                As imagens capturadas ou escolhidas aparecem aqui. Confira a descrição e o tipo antes de importar.
              </p>
            ) : (
              <ul className="space-y-2">
                {itens.map((item) => (
                  <li key={item.id} className="flex flex-wrap items-center gap-2 border border-slate-200 rounded-lg p-2">
                    <Miniatura arquivo={item.arquivo} className="w-16 h-16 rounded shrink-0" />
                    <div className="flex-1 min-w-48 space-y-1.5">
                      <input
                        type="text"
                        value={item.titulo}
                        onChange={(e) => alterar(item.id, { titulo: e.target.value })}
                        aria-label="Descrição"
                        className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-sm"
                      />
                      <div className="flex gap-2">
                        <select
                          value={item.tipo}
                          onChange={(e) => alterar(item.id, { tipo: e.target.value as TipoExame })}
                          aria-label="Tipo"
                          className="border border-slate-300 rounded-lg px-2 py-1.5 text-sm"
                        >
                          <option value="PANORAMICA">Panorâmica</option>
                          <option value="PERIAPICAL">Periapical</option>
                          <option value="TOMOGRAFIA">Tomografia</option>
                          <option value="DOCUMENTACAO">Documentação</option>
                        </select>
                        <input
                          type="number"
                          min={11}
                          max={85}
                          value={item.dente}
                          onChange={(e) => alterar(item.id, { dente: e.target.value })}
                          placeholder="Dente"
                          aria-label="Dente (opcional)"
                          className="w-24 border border-slate-300 rounded-lg px-2 py-1.5 text-sm"
                        />
                        <span className="self-center text-[13px] text-slate-500">{FONTES[item.fonte].rotulo}</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => remover(item.id)}
                      className="p-2 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50"
                      title="Remover da lista"
                    >
                      <Trash2 size={20} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 border-t border-slate-200 bg-slate-50 rounded-b-2xl">
          <span className="text-sm text-red-700">{erroEnvio}</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={tentarFechar}
              disabled={enviando}
              className="px-4 py-2.5 rounded-lg text-sm font-semibold text-slate-600 hover:bg-slate-200 disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={importar}
              disabled={itens.length === 0 || enviando}
              className="inline-flex items-center gap-2 bg-marca-600 hover:bg-marca-700 disabled:opacity-50 text-white text-sm font-bold px-5 py-2.5 rounded-lg"
            >
              {enviando && <Loader2 size={18} className="animate-spin" />}
              {enviando ? `Importando ${Math.min(progresso + 1, itens.length)} de ${itens.length}...` : `Importar ${itens.length || ''} imagem(ns)`}
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
