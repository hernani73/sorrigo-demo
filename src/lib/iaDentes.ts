/**
 * IA de dentes no navegador (nenhuma imagem sai do aparelho).
 *
 * Usa um modelo de segmentação de dentes no formato ONNX, rodado com o onnxruntime-web (carregado
 * do jsDelivr, já liberado na política de segurança). O arquivo do modelo é opcional: fica em
 * `public/models/dentes.onnx` (e, se quiser, um `dentes.json` ao lado com os ajustes abaixo).
 * Sem o arquivo, o editor continua usando a detecção por cor.
 *
 * Contrato do modelo (padrão, pode ser mudado no dentes.json):
 *  - entrada: [1, 3, H, W], RGB, valores 0–1 normalizados com média/desvio do ImageNet;
 *  - saída: [1, 1, H, W] (probabilidade de dente, com sigmoide) ou [1, C, H, W] (classe `classeDente`, com softmax).
 */

const VERSAO_ORT = '1.20.1';
const BASE_ORT = `https://cdn.jsdelivr.net/npm/onnxruntime-web@${VERSAO_ORT}/dist/`;
export const URL_MODELO = '/models/dentes.onnx';
const URL_CONFIG = '/models/dentes.json';

export interface ConfigModelo {
  tamanho?: number; // lado da imagem de entrada (se o modelo não fixar)
  media?: [number, number, number];
  desvio?: [number, number, number];
  saida?: 'sigmoid' | 'softmax' | 'prob';
  classeDente?: number;
}

/** Mapa de probabilidade de dente (0–1) na resolução do modelo, cobrindo a imagem inteira. */
export interface MapaIA {
  w: number;
  h: number;
  p: Float32Array;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Ort = any;

let ortPromessa: Promise<Ort> | null = null;
let sessaoPromessa: Promise<{ sessao: unknown; cfg: ConfigModelo }> | null = null;
let disponivel: boolean | null = null;

/** Existe um modelo instalado neste servidor? (resultado guardado) */
export async function modeloDisponivel(): Promise<boolean> {
  if (disponivel !== null) return disponivel;
  try {
    const r = await fetch(URL_MODELO, { method: 'HEAD', cache: 'no-cache' });
    const tipo = r.headers.get('content-type') ?? '';
    disponivel = r.ok && !tipo.includes('text/html');
  } catch {
    disponivel = false;
  }
  return disponivel;
}

export function carregarOrt(): Promise<Ort> {
  if (!ortPromessa) {
    ortPromessa = (async () => {
      const url = `${BASE_ORT}ort.min.mjs`;
      const ort: Ort = await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ url);
      ort.env.wasm.wasmPaths = BASE_ORT;
      ort.env.wasm.numThreads = 1; // sem isolamento entre origens, só 1 thread funciona
      ort.env.wasm.proxy = false;
      return ort;
    })();
    ortPromessa.catch(() => {
      ortPromessa = null;
    });
  }
  return ortPromessa;
}

function carregarSessao() {
  if (!sessaoPromessa) {
    sessaoPromessa = (async () => {
      const ort = await carregarOrt();
      let cfg: ConfigModelo = {};
      try {
        const r = await fetch(URL_CONFIG, { cache: 'no-cache' });
        if (r.ok && !(r.headers.get('content-type') ?? '').includes('text/html')) cfg = (await r.json()) as ConfigModelo;
      } catch {
        /* sem dentes.json: usa o padrão */
      }
      const sessao = await ort.InferenceSession.create(URL_MODELO, { executionProviders: ['wasm'] });
      return { sessao, cfg };
    })();
    sessaoPromessa.catch(() => {
      sessaoPromessa = null;
    });
  }
  return sessaoPromessa;
}

/** Roda o modelo na imagem e devolve o mapa de dentes. Lança erro se algo falhar (quem chama volta à detecção por cor). */
export async function segmentarDentes(fonte: HTMLImageElement | HTMLCanvasElement): Promise<MapaIA> {
  const ort = await carregarOrt();
  const { sessao, cfg } = (await carregarSessao()) as { sessao: Ort; cfg: ConfigModelo };
  const nomeEntrada: string = sessao.inputNames[0];
  const meta = sessao.inputMetadata?.[nomeEntrada] ?? sessao.inputMetadata?.find?.((m: { name: string }) => m.name === nomeEntrada);
  const dims: (number | string)[] | undefined = meta?.shape ?? meta?.dimensions;
  const numero = (v: unknown, padrao: number) => (typeof v === 'number' && v > 0 ? v : padrao);
  const H = numero(dims?.[2], cfg.tamanho ?? 512);
  const W = numero(dims?.[3], cfg.tamanho ?? 512);

  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const cx = c.getContext('2d', { willReadFrequently: true });
  if (!cx) throw new Error('Canvas indisponível');
  cx.drawImage(fonte, 0, 0, W, H);
  const px = cx.getImageData(0, 0, W, H).data;
  const media = cfg.media ?? [0.485, 0.456, 0.406];
  const desvio = cfg.desvio ?? [0.229, 0.224, 0.225];
  const entrada = new Float32Array(3 * W * H);
  for (let i = 0, j = 0; j < W * H; i += 4, j++) {
    for (let k = 0; k < 3; k++) entrada[k * W * H + j] = (px[i + k] / 255 - media[k]) / desvio[k];
  }
  const saidas = await sessao.run({ [nomeEntrada]: new ort.Tensor('float32', entrada, [1, 3, H, W]) });
  const t = saidas[sessao.outputNames[0]];
  const d = t.data as Float32Array;
  const s: number[] = t.dims;
  const oh = s[s.length - 2];
  const ow = s[s.length - 1];
  const canais = s.length === 4 ? s[1] : 1;
  const n = oh * ow;
  const p = new Float32Array(n);
  const modo = cfg.saida ?? (canais > 1 ? 'softmax' : 'sigmoid');
  if (canais > 1) {
    const alvo = Math.min(canais - 1, cfg.classeDente ?? 1);
    for (let j = 0; j < n; j++) {
      let m = -Infinity;
      for (let k = 0; k < canais; k++) m = Math.max(m, d[k * n + j]);
      let soma = 0;
      for (let k = 0; k < canais; k++) soma += Math.exp(d[k * n + j] - m);
      p[j] = Math.exp(d[alvo * n + j] - m) / soma;
    }
  } else {
    for (let j = 0; j < n; j++) p[j] = modo === 'prob' ? d[j] : 1 / (1 + Math.exp(-d[j]));
  }
  return { w: ow, h: oh, p };
}

// ---- Mapa da imagem aberta no editor (lido pelo clareamento, que é síncrono) ----

let mapaAtual: MapaIA | null = null;
export function definirMapaIA(m: MapaIA | null) {
  mapaAtual = m;
}

/**
 * Amostra o mapa de dentes numa grade sw×sh que cobre o retângulo (x0,y0,w,h) do canvas
 * (cuja largura e altura são cw×ch). Devolve null se não há mapa.
 */
export function amostrarMapaIA(x0: number, y0: number, w: number, h: number, cw: number, ch: number, sw: number, sh: number): Float32Array | null {
  const m = mapaAtual;
  if (!m) return null;
  const out = new Float32Array(sw * sh);
  for (let y = 0; y < sh; y++) {
    const v = Math.min(m.h - 1, Math.max(0, Math.round((((y0 + ((y + 0.5) * h) / sh) / ch) * m.h) - 0.5)));
    for (let x = 0; x < sw; x++) {
      const u = Math.min(m.w - 1, Math.max(0, Math.round((((x0 + ((x + 0.5) * w) / sw) / cw) * m.w) - 0.5)));
      out[y * sw + x] = m.p[v * m.w + u];
    }
  }
  return out;
}
