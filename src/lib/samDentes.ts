/**
 * "Um dente" com o MobileSAM (Segment Anything leve), rodando no navegador com o onnxruntime-web:
 * você passa o mouse sobre o dente e o modelo devolve o contorno exato dele. Nenhuma imagem sai do aparelho.
 *
 * Arquivos baixados do Hugging Face (Acly/MobileSAM, numa revisão fixa), fora do deploy para não ocupar armazenamento:
 *  - mobile_sam_image_encoder.onnx   (encoder, ~28 MB; roda uma vez por imagem)
 *  - sam_mask_decoder_single.onnx    (decoder, ~16 MB; roda a cada seleção)
 * Se não der para baixar, o "Um dente" continua usando a seleção por cor.
 *
 * Entrada do encoder (verificada nos arquivos de Acly/MobileSAM): tensor float32 [altura, largura, 3] (HWC, sem lote)
 * com RGB em 0–255. O próprio modelo redimensiona (lado maior 1024), normaliza e completa com zeros; aqui a imagem já
 * vai com o lado maior em 1024. Saída: embedding [1, 256, 64, 64]. O nome da entrada pode ser trocado em `public/models/sam.json`.
 */
import { carregarOrt } from './iaDentes';

// Revisão fixa: o conteúdo desses endereços não muda. Se mudar de repositório, ajuste o connect-src em next.config.ts.
const BASE_SAM = 'https://huggingface.co/Acly/MobileSAM/resolve/b5e8e2fd375ecde598adff6d65ea35252d869999/';
const URL_ENCODER = `${BASE_SAM}mobile_sam_image_encoder.onnx`;
const URL_DECODER = `${BASE_SAM}sam_mask_decoder_single.onnx`;
const URL_CONFIG = '/models/sam.json';
const LADO = 1024;

interface ConfigSam {
  entradaEncoder?: string;
}

/** Máscara de um dente no quadro de análise (imagem com o lado maior em 1024). */
export interface MascaraDente {
  w: number;
  h: number;
  d: Uint8Array; // 1 = dente
}

export interface ResultadoSam {
  mascara: MascaraDente;
  /** Caixa da máscara em pixels do canvas do editor. */
  caixa: { x0: number; y0: number; x1: number; y1: number };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Qualquer = any;

let disponivel: boolean | null = null;
let sessoes: Promise<{ enc: Qualquer; dec: Qualquer; cfg: ConfigSam }> | null = null;
let cacheImagem: { img: unknown; embedding: Promise<Qualquer>; aw: number; ah: number } | null = null;

async function existe(url: string): Promise<boolean> {
  try {
    const r = await fetch(url, { method: 'HEAD', cache: 'no-cache' });
    return r.ok && !(r.headers.get('content-type') ?? '').includes('text/html');
  } catch {
    return false;
  }
}

export async function samDisponivel(): Promise<boolean> {
  if (disponivel === null) disponivel = (await existe(URL_ENCODER)) && (await existe(URL_DECODER));
  return disponivel;
}

/** Baixa o modelo uma vez e guarda no navegador (são ~43 MB; sem isso, cada visita baixaria de novo). */
async function baixarModelo(url: string): Promise<Uint8Array> {
  let cache: Cache | null = null;
  try {
    cache = await caches.open('sorrigo-modelos');
    const guardado = await cache.match(url);
    if (guardado) return new Uint8Array(await guardado.arrayBuffer());
  } catch {
    /* sem Cache Storage: baixa direto */
  }
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Não foi possível baixar o modelo (${r.status})`);
  const copia = r.clone();
  const dados = new Uint8Array(await r.arrayBuffer());
  // sem await: guardar (ou falhar por falta de espaço) não atrasa o uso
  cache?.put(url, copia).catch(() => {});
  return dados;
}

function carregarSessoes() {
  if (!sessoes) {
    sessoes = (async () => {
      const ort: Qualquer = await carregarOrt();
      let cfg: ConfigSam = {};
      try {
        const r = await fetch(URL_CONFIG, { cache: 'no-cache' });
        if (r.ok && !(r.headers.get('content-type') ?? '').includes('text/html')) cfg = (await r.json()) as ConfigSam;
      } catch {
        /* sem sam.json: usa o padrão */
      }
      const opcoes = { executionProviders: ['wasm'] };
      const [modeloEnc, modeloDec] = await Promise.all([baixarModelo(URL_ENCODER), baixarModelo(URL_DECODER)]);
      const [enc, dec] = await Promise.all([ort.InferenceSession.create(modeloEnc, opcoes), ort.InferenceSession.create(modeloDec, opcoes)]);
      return { enc, dec, cfg };
    })();
    sessoes.catch(() => {
      sessoes = null;
    });
  }
  return sessoes;
}

/** Tamanho do quadro de análise para um canvas W×H: lado maior = 1024. */
function quadro(W: number, H: number) {
  const s = LADO / Math.max(W, H);
  return { s, aw: Math.max(1, Math.round(W * s)), ah: Math.max(1, Math.round(H * s)) };
}

/** Roda o encoder uma vez para a imagem (guardado até trocar de imagem). Demora alguns segundos. */
export function prepararSAM(img: HTMLImageElement, W: number, H: number): Promise<void> {
  if (cacheImagem?.img === img) return cacheImagem.embedding.then(() => undefined);
  const embedding = (async () => {
    const ort: Qualquer = await carregarOrt();
    const { enc, cfg } = await carregarSessoes();
    const { aw, ah } = quadro(W, H);
    const c = document.createElement('canvas');
    c.width = aw;
    c.height = ah;
    const cx = c.getContext('2d', { willReadFrequently: true });
    if (!cx) throw new Error('Canvas indisponível');
    cx.drawImage(img, 0, 0, aw, ah);
    const px = cx.getImageData(0, 0, aw, ah).data;
    // HWC, RGB 0–255: o modelo faz o resto (normalização e preenchimento)
    const entrada = new Float32Array(aw * ah * 3);
    for (let i = 0, j = 0; j < aw * ah; i += 4, j++) {
      entrada[j * 3] = px[i];
      entrada[j * 3 + 1] = px[i + 1];
      entrada[j * 3 + 2] = px[i + 2];
    }
    const nome: string = cfg.entradaEncoder ?? enc.inputNames[0];
    const saidas = await enc.run({ [nome]: new ort.Tensor('float32', entrada, [ah, aw, 3]) });
    return saidas[enc.outputNames[0]];
  })();
  cacheImagem = { img, embedding, aw: quadro(W, H).aw, ah: quadro(W, H).ah };
  embedding.catch(() => {
    if (cacheImagem?.embedding === embedding) cacheImagem = null;
  });
  return embedding.then(() => undefined);
}

/** Roda o decoder para pontos positivos (em pixels do canvas W×H); devolve a máscara no quadro de análise. */
async function rodarDecoder(pontosAnalise: { x: number; y: number }[]): Promise<{ d: Float32Array; mw: number; mh: number }> {
  const ort: Qualquer = await carregarOrt();
  const { dec } = await carregarSessoes();
  const embedding = await (cacheImagem as NonNullable<typeof cacheImagem>).embedding;
  const dims = cacheImagem as NonNullable<typeof cacheImagem>;
  const n = pontosAnalise.length;
  const coords = new Float32Array(n * 2);
  pontosAnalise.forEach((p, i) => {
    coords[i * 2] = p.x;
    coords[i * 2 + 1] = p.y;
  });
  const saidas = await dec.run({
    image_embeddings: embedding,
    point_coords: new ort.Tensor('float32', coords, [1, n, 2]),
    point_labels: new ort.Tensor('float32', new Float32Array(n).fill(1), [1, n]),
    mask_input: new ort.Tensor('float32', new Float32Array(256 * 256), [1, 1, 256, 256]),
    has_mask_input: new ort.Tensor('float32', new Float32Array([0]), [1]),
    orig_im_size: new ort.Tensor('float32', new Float32Array([dims.ah, dims.aw]), [2]),
  });
  const m = saidas.masks ?? saidas[dec.outputNames[0]];
  const mh = m.dims[m.dims.length - 2];
  const mw = m.dims[m.dims.length - 1];
  return { d: m.data as Float32Array, mw, mh };
}

/**
 * Seleciona o dente sob os pontos (em pixels do canvas W×H). Usa até 5 pontos do traço do mouse.
 * Devolve null se o modelo não achar nada.
 */
export async function selecionarDenteSAM(img: HTMLImageElement, pontos: { x: number; y: number }[], W: number, H: number): Promise<ResultadoSam | null> {
  await prepararSAM(img, W, H);
  const { s } = quadro(W, H);
  const n = Math.min(5, pontos.length);
  const escolhidos: { x: number; y: number }[] = [];
  for (let i = 0; i < n; i++) {
    const p = pontos[n === 1 ? 0 : Math.round((i * (pontos.length - 1)) / (n - 1))];
    escolhidos.push({ x: p.x * s, y: p.y * s });
  }
  const { d: dados, mw, mh } = await rodarDecoder(escolhidos);
  const d = new Uint8Array(mw * mh);
  let x0 = mw;
  let y0 = mh;
  let x1 = -1;
  let y1 = -1;
  let total = 0;
  for (let y = 0; y < mh; y++) {
    for (let x = 0; x < mw; x++) {
      if (dados[y * mw + x] > 0) {
        d[y * mw + x] = 1;
        total++;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  if (total < 20) return null;
  const f = W / mw; // quadro de análise → canvas
  const g = H / mh;
  return { mascara: { w: mw, h: mh, d }, caixa: { x0: x0 * f, y0: y0 * g, x1: (x1 + 1) * f, y1: (y1 + 1) * g } };
}

/**
 * Seleciona TODOS os dentes da imagem: a cor (probPx) diz onde há dente; a partir de pontos nessas áreas o MobileSAM
 * devolve o contorno exato de cada dente. Só entram contornos de tamanho de dente e quase todos em cor de dente
 * (barra gengiva, lábio e blocos grandes). Devolve null se o resultado cobrir pouco do que a cor achou (aí vale a cor).
 */
/**
 * Fica só com os dentes de 2º pré-molar a 2º pré-molar (10 por arcada): separa superiores e
 * inferiores pela altura, ordena da esquerda para a direita e pega os 10 do meio de cada arcada.
 * Molares (mais ao fundo) ficam de fora. Com 10 dentes ou menos numa arcada, mantém todos.
 */
function premolaresAPremolares<T extends { cx: number; cy: number; ax: number }>(lista: T[]): T[] {
  if (lista.length <= 10) return lista;
  // divide em duas arcadas pelo melhor corte em y (maior variância entre grupos)
  const ys = [...lista].sort((a, b) => a.cy - b.cy);
  let melhor = -1;
  let corte = 0;
  let dist = 0;
  const media = ys.reduce((s, t) => s + t.cy, 0) / ys.length;
  for (let i = 1; i < ys.length; i++) {
    const a = ys.slice(0, i);
    const b = ys.slice(i);
    const ma = a.reduce((s, t) => s + t.cy, 0) / a.length;
    const mb = b.reduce((s, t) => s + t.cy, 0) / b.length;
    const v = a.length * (ma - media) ** 2 + b.length * (mb - media) ** 2;
    if (v > melhor) {
      melhor = v;
      corte = i;
      dist = mb - ma;
    }
  }
  const total = ys.reduce((s, t) => s + (t.cy - media) ** 2, 0);
  // só trata como duas arcadas se a altura for claramente de dois grupos
  const larg = [...lista].map((t) => t.ax).sort((a, b) => a - b)[Math.floor(lista.length / 2)];
  const arcadas = total > 0 && melhor / total > 0.6 && dist > larg * 0.8 ? [ys.slice(0, corte), ys.slice(corte)] : [ys];
  const saida: T[] = [];
  for (const arc of arcadas) {
    if (arc.length <= 10) {
      saida.push(...arc);
      continue;
    }
    const porX = [...arc].sort((a, b) => a.cx - b.cx);
    // centro da arcada: ponto médio entre os extremos; pega os 10 dentes mais próximos dele
    const centro = (porX[0].cx + porX[porX.length - 1].cx) / 2;
    const ini = Math.max(0, Math.min(porX.length - 10, Math.round(porX.findIndex((t) => t.cx >= centro) - 5)));
    saida.push(...porX.slice(ini, ini + 10));
  }
  return saida;
}

export async function selecionarTodosDentesSAM(
  img: HTMLImageElement,
  W: number,
  H: number,
  probPx: (r: number, g: number, b: number) => number,
  aoProgredir?: (feitos: number) => void,
): Promise<ResultadoSam | null> {
  await prepararSAM(img, W, H);
  const { aw, ah } = quadro(W, H);
  const c = document.createElement('canvas');
  c.width = aw;
  c.height = ah;
  const cx = c.getContext('2d', { willReadFrequently: true });
  if (!cx) return null;
  cx.drawImage(img, 0, 0, aw, ah);
  const px = cx.getImageData(0, 0, aw, ah).data;
  const n = aw * ah;
  const prob = new Float32Array(n);
  for (let i = 0, j = 0; j < n; i += 4, j++) prob[j] = probPx(px[i], px[i + 1], px[i + 2]);

  // duas passadas: a 1ª parte dos dentes claros; a 2ª, mais permissiva, pega dentes escuros/amarelados
  // que a 1ª deixou de fora (só em pixels ainda não cobertos)
  const passo = Math.max(8, Math.round(aw * 0.03));
  const folga = Math.max(2, Math.round(aw * 0.004));
  const PASSADAS = [
    { semente: 0.6, corMin: 0.3, fracao: 0.8 },
    { semente: 0.3, corMin: 0.15, fracao: 0.8 },
  ];
  const uniao = new Uint8Array(n);
  // cada dente aceito guardado à parte (para limitar a 2º pré-molar a 2º pré-molar)
  const dentes: { m: Uint8Array; cx: number; cy: number; ax: number }[] = [];
  const MAX_CHAMADAS = 80;
  const LIMITE_MS = 30000;
  const inicio = performance.now();
  let chamadas = 0;
  let aceitos = 0;
  for (const ps of PASSADAS) {
    const interior = (x: number, y: number) => {
      for (let dy = -folga; dy <= folga; dy += folga) {
        for (let dx = -folga; dx <= folga; dx += folga) {
          const xx = x + dx;
          const yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= aw || yy >= ah || prob[yy * aw + xx] < ps.semente) return false;
        }
      }
      return true;
    };
    const tentado = new Uint8Array(n);
    for (let y = Math.round(passo / 2); y < ah && chamadas < MAX_CHAMADAS; y += passo) {
      for (let x = Math.round(passo / 2); x < aw && chamadas < MAX_CHAMADAS; x += passo) {
        const idx = y * aw + x;
        if (uniao[idx] || tentado[idx] || !interior(x, y)) continue;
        if (performance.now() - inicio > LIMITE_MS) {
          y = ah;
          break;
        }
        chamadas++;
        const { d, mw, mh } = await rodarDecoder([{ x, y }]);
        if (mw !== aw || mh !== ah) continue;
        let area = 0;
        let dente = 0;
        let novos = 0;
        for (let j = 0; j < n; j++) {
          if (d[j] > 0) {
            area++;
            if (prob[j] > ps.corMin) dente++;
            if (!uniao[j]) novos++;
          }
        }
        aoProgredir?.(chamadas);
        for (let yy = Math.max(0, y - (passo >> 1)); yy < Math.min(ah, y + (passo >> 1)); yy++) {
          for (let xx = Math.max(0, x - (passo >> 1)); xx < Math.min(aw, x + (passo >> 1)); xx++) tentado[yy * aw + xx] = 1;
        }
        if (area < 30 || area > n * 0.06 || dente / area < ps.fracao || novos < area * 0.5) continue;
        aceitos++;
        const m = new Uint8Array(n);
        let sx = 0;
        let sy = 0;
        let x0 = aw;
        let x1 = 0;
        for (let j = 0; j < n; j++) {
          if (d[j] > 0) {
            m[j] = 1;
            uniao[j] = 1;
            const jx = j % aw;
            sx += jx;
            sy += (j - jx) / aw;
            if (jx < x0) x0 = jx;
            if (jx > x1) x1 = jx;
          }
        }
        dentes.push({ m, cx: sx / area, cy: sy / area, ax: x1 - x0 + 1 });
      }
    }
  }
  if (aceitos === 0) return null;
  let achadoCor = 0;
  let cobertoSam = 0;
  for (let j = 0; j < n; j++) {
    if (prob[j] > 0.6) achadoCor++;
    if (uniao[j]) cobertoSam++;
  }
  if (cobertoSam < achadoCor * 0.4) return null;
  const escolhidos = premolaresAPremolares(dentes);
  if (escolhidos.length < dentes.length) {
    uniao.fill(0);
    for (const t of escolhidos) for (let j = 0; j < n; j++) if (t.m[j]) uniao[j] = 1;
  }
  return { mascara: { w: aw, h: ah, d: uniao }, caixa: { x0: 0, y0: 0, x1: W, y1: H } };
}
