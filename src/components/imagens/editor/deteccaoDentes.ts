/**
 * Detecção de dentes por cor (e, se houver, pelo mapa da IA) usada no clareamento automático.
 * Funções puras sobre os pixels RGBA: não tocam no React nem no canvas.
 */
import type { MascaraDente } from '@/lib/samDentes';
import type { Ponto } from './tipos';

function suavizar(a: number, b: number, x: number) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/** Chance (0–1) de um pixel ser dente. Sensibilidade alta aceita dente mais amarelado/sombreado. */
export function probDente(r: number, g: number, b: number, sens: number): number {
  const max = Math.max(r, g, b);
  const sat = max === 0 ? 0 : (max - Math.min(r, g, b)) / max;
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  const gr = r === 0 ? 1 : g / r;
  const k = sens - 0.5;
  const branco =
    suavizar(0.3 - k * 0.1, 0.5 - k * 0.1, lum) *
    suavizar(0.74 - k * 0.1, 0.88 - k * 0.1, gr) *
    (1 - suavizar(0.34 + k * 0.2, 0.52 + k * 0.2, sat));
  // dente amarelado, manchado ou com cálculo: bem amarelo/marrom (azul bem abaixo do verde), o que gengiva e lábio nunca são
  const amarelo =
    suavizar(0.18, 0.3, lum) *
    suavizar(0.66 - k * 0.06, 0.76 - k * 0.06, gr) *
    (1 - suavizar(0.74 + k * 0.06, 0.84 + k * 0.06, g === 0 ? 1 : b / g)) *
    (1 - suavizar(0.62, 0.75, sat));
  return Math.max(branco, amarelo * 0.85);
}

/** Média em caixa (raio r) de um mapa w×h, usando soma acumulada. */
function mediaCaixa(src: Float32Array, w: number, h: number, r: number): Float32Array {
  const I = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    let lin = 0;
    for (let x = 0; x < w; x++) {
      lin += src[y * w + x];
      I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + lin;
    }
  }
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const ya = Math.max(0, y - r);
    const yb = Math.min(h, y + r + 1);
    for (let x = 0; x < w; x++) {
      const xa = Math.max(0, x - r);
      const xb = Math.min(w, x + r + 1);
      const soma = I[yb * (w + 1) + xb] - I[ya * (w + 1) + xb] - I[yb * (w + 1) + xa] + I[ya * (w + 1) + xa];
      out[y * w + x] = soma / ((xb - xa) * (yb - ya));
    }
  }
  return out;
}

export interface LimiteDente {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
}

/** "Um dente": o traço do mouse mostra onde e quão grande é o dente; o limite é uma elipse um pouco maior que o traço. */
export function limiteDente(pts: Ponto[], larguraImagem: number): LimiteDente {
  const xs = pts.map((q) => q.x);
  const ys = pts.map((q) => q.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  return {
    cx: (minX + maxX) / 2,
    cy: (minY + maxY) / 2,
    rx: Math.max(((maxX - minX) / 2) * 1.3, larguraImagem * 0.03),
    ry: Math.max(((maxY - minY) / 2) * 1.3, larguraImagem * 0.035),
  };
}

/**
 * Seleciona um único dente: cresce a partir dos pontos do traço, aceitando pixels de dente com cor parecida
 * com a da semente, sem cruzar as linhas escuras entre os dentes nem sair da elipse-limite.
 */
export function crescerDente(d: Uint8ClampedArray, w: number, h: number, sementes: { x: number; y: number }[], lim: LimiteDente, sens: number, ia?: Float32Array | null): Uint8Array {
  const n = w * h;
  const lum = new Float32Array(n);
  const prob = new Float32Array(n);
  for (let i = 0, j = 0; j < n; i += 4, j++) {
    lum[j] = (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) / 255;
    prob[j] = ia ? ia[j] : probDente(d[i], d[i + 1], d[i + 2], sens);
  }
  const fina = mediaCaixa(lum, w, h, 1);
  const local = mediaCaixa(lum, w, h, Math.max(3, Math.round(Math.min(w, h) * 0.03)));
  const sombra = (j: number) => fina[j] < local[j] - 0.035; // sulco escuro entre dois dentes

  const limiar = ia ? 0.5 : 0.3;
  const dentro = (x: number, y: number) => ((x - lim.cx) / lim.rx) ** 2 + ((y - lim.cy) / lim.ry) ** 2 <= 1;
  const ini: number[] = [];
  for (const sm of sementes) {
    const x = Math.min(w - 1, Math.max(0, Math.round(sm.x)));
    const y = Math.min(h - 1, Math.max(0, Math.round(sm.y)));
    if (prob[y * w + x] > limiar) ini.push(y * w + x);
  }
  if (ini.length === 0) {
    // nenhum ponto do traço caiu num pixel de dente: procura o mais provável perto do centro
    let melhor = -1;
    let pm = limiar;
    const cx = Math.round(sementes.reduce((a, q) => a + q.x, 0) / sementes.length);
    const cy = Math.round(sementes.reduce((a, q) => a + q.y, 0) / sementes.length);
    const raio = Math.max(4, Math.round(w * 0.04));
    for (let y = Math.max(0, cy - raio); y <= Math.min(h - 1, cy + raio); y++) {
      for (let x = Math.max(0, cx - raio); x <= Math.min(w - 1, cx + raio); x++) {
        if (prob[y * w + x] > pm) {
          pm = prob[y * w + x];
          melhor = y * w + x;
        }
      }
    }
    if (melhor < 0) return new Uint8Array(n);
    ini.push(melhor);
  }
  let sr = 0;
  let sg = 0;
  let sb = 0;
  for (const j of ini) {
    sr += d[j * 4];
    sg += d[j * 4 + 1];
    sb += d[j * 4 + 2];
  }
  sr /= ini.length;
  sg /= ini.length;
  sb /= ini.length;
  const tol = 45 + (sens - 0.5) * 30;

  const out = new Uint8Array(n);
  const fila: number[] = [];
  for (const j of ini) {
    out[j] = 1;
    fila.push(j);
  }
  for (let q = 0; q < fila.length; q++) {
    const j = fila[q];
    const x = j % w;
    const y = (j / w) | 0;
    const viz = [x > 0 ? j - 1 : -1, x < w - 1 ? j + 1 : -1, y > 0 ? j - w : -1, y < h - 1 ? j + w : -1];
    for (const v of viz) {
      if (v < 0 || out[v]) continue;
      const vx = v % w;
      const vy = (v / w) | 0;
      if (!dentro(vx, vy) || prob[v] <= limiar || sombra(v)) continue;
      if (Math.abs(lum[v] - lum[j]) >= 0.07) continue;
      if (Math.max(Math.abs(d[v * 4] - sr), Math.abs(d[v * 4 + 1] - sg), Math.abs(d[v * 4 + 2] - sb)) >= tol) continue;
      out[v] = 1;
      fila.push(v);
    }
  }
  // fecha pequenos buracos (reflexos, textura) e devolve como máscara 0–255
  const fechado = inverter(dilatar(inverter(dilatar(out, w, h, 2)), w, h, 2));
  const res = new Uint8Array(n);
  for (let j = 0; j < n; j++) if (fechado[j] && dentro(j % w, (j / w) | 0)) res[j] = 255;
  return res;
}

/**
 * Converte a máscara do MobileSAM (quadro de análise) para a janela sw×sh da região em clareamento.
 * Ainda descarta pixels que são claramente gengiva ou lábio (cor), caso o contorno vaze.
 */
export function mascaraSamParaJanela(m: MascaraDente, d: Uint8ClampedArray, x0: number, y0: number, w: number, h: number, W: number, H: number, sw: number, sh: number): Uint8Array {
  const out = new Uint8Array(sw * sh);
  for (let y = 0; y < sh; y++) {
    const my = Math.min(m.h - 1, Math.max(0, Math.floor(((y0 + ((y + 0.5) * h) / sh) / H) * m.h)));
    for (let x = 0; x < sw; x++) {
      const mx = Math.min(m.w - 1, Math.max(0, Math.floor(((x0 + ((x + 0.5) * w) / sw) / W) * m.w)));
      if (!m.d[my * m.w + mx]) continue;
      const i = (y * sw + x) * 4;
      const gr = d[i] === 0 ? 1 : d[i + 1] / d[i];
      const lum = (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) / 255;
      const gengiva = gr < 0.6 && lum < 0.7; // bem avermelhado
      out[y * sw + x] = gengiva ? 0 : 255;
    }
  }
  return out;
}

/** Expande (max) uma máscara binária em quadrados de raio r — separável. */
function dilatar(src: Uint8Array, w: number, h: number, r: number): Uint8Array {
  if (r <= 0) return src;
  const tmp = new Uint8Array(w * h);
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let v = 0;
      for (let k = Math.max(0, x - r); k <= Math.min(w - 1, x + r); k++) {
        if (src[y * w + k]) {
          v = 1;
          break;
        }
      }
      tmp[y * w + x] = v;
    }
  }
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) {
      let v = 0;
      for (let k = Math.max(0, y - r); k <= Math.min(h - 1, y + r); k++) {
        if (tmp[k * w + x]) {
          v = 1;
          break;
        }
      }
      out[y * w + x] = v;
    }
  }
  return out;
}

function inverter(a: Uint8Array): Uint8Array {
  const o = new Uint8Array(a.length);
  for (let i = 0; i < a.length; i++) o[i] = a[i] ? 0 : 1;
  return o;
}

/**
 * Detecta os dentes numa imagem pequena (RGBA). Devolve uma máscara 0–255.
 * 1) cor: claro, pouco saturado, verde perto do vermelho (gengiva, lábio e pele têm bem menos verde);
 * 2) limpa ruído (abertura/fechamento) e descarta manchas pequenas;
 * 3) se há gengiva/lábio na cena, só aceita manchas coladas neles (dente fica dentro da boca).
 */
export function detectarDentes(d: Uint8ClampedArray, w: number, h: number, sens: number, ia?: Float32Array | null): Uint8Array {
  const n = w * h;
  const prob = new Float32Array(n);
  const oral = new Uint8Array(n);
  let somaSat = 0;
  for (let i = 0, j = 0; j < n; i += 4, j++) {
    const r = d[i];
    const g = d[i + 1];
    const b = d[i + 2];
    const max = Math.max(r, g, b);
    const sat = max === 0 ? 0 : (max - Math.min(r, g, b)) / max;
    somaSat += sat;
    const gr = r === 0 ? 1 : g / r;
    prob[j] = probDente(r, g, b, sens);
    if (gr < 0.7 && r > 80 && sat > 0.28) oral[j] = 1; // gengiva / lábio
  }
  if (ia) {
    // IA: o mapa do modelo manda; só se protege a gengiva/lábio (vermelhos) caso o modelo erre.
    const r = new Uint8Array(n);
    for (let j = 0; j < n; j++) r[j] = oral[j] ? 0 : Math.round(suavizar(0.35, 0.6, ia[j]) * 255);
    return r;
  }
  const cinza = somaSat / n < 0.07; // radiografia: sem cor para separar, só a luminosidade
  let bin: Uint8Array = new Uint8Array(n);
  for (let j = 0; j < n; j++) bin[j] = prob[j] > 0.45 ? 1 : 0;
  if (cinza) return Uint8Array.from(prob, (v) => Math.round(v * 255));

  // abertura (tira ruído fino) e fechamento (tapa buracos pequenos)
  const r1 = Math.max(1, Math.round(Math.min(w, h) * 0.006));
  bin = dilatar(inverter(dilatar(inverter(bin), w, h, r1)), w, h, r1); // abertura
  bin = inverter(dilatar(inverter(dilatar(bin, w, h, r1 * 2)), w, h, r1 * 2)); // fechamento

  // componentes conexos
  const rot = new Int32Array(n);
  const areas: number[] = [0];
  const pilha: number[] = [];
  let nc = 0;
  for (let s0 = 0; s0 < n; s0++) {
    if (!bin[s0] || rot[s0]) continue;
    nc++;
    let area = 0;
    rot[s0] = nc;
    pilha.push(s0);
    while (pilha.length) {
      const q = pilha.pop() as number;
      area++;
      const x = q % w;
      const y = (q / w) | 0;
      if (x > 0 && bin[q - 1] && !rot[q - 1]) {
        rot[q - 1] = nc;
        pilha.push(q - 1);
      }
      if (x < w - 1 && bin[q + 1] && !rot[q + 1]) {
        rot[q + 1] = nc;
        pilha.push(q + 1);
      }
      if (y > 0 && bin[q - w] && !rot[q - w]) {
        rot[q - w] = nc;
        pilha.push(q - w);
      }
      if (y < h - 1 && bin[q + w] && !rot[q + w]) {
        rot[q + w] = nc;
        pilha.push(q + w);
      }
    }
    areas.push(area);
  }
  const maior = Math.max(0, ...areas);
  let nOral = 0;
  for (let j = 0; j < n; j++) nOral += oral[j];
  const temContexto = nOral > n * 0.015;
  const perto = temContexto ? dilatar(oral, w, h, Math.max(3, Math.round(w * 0.06))) : oral;
  const dentro = new Float64Array(nc + 1);
  for (let j = 0; j < n; j++) if (rot[j] && perto[j]) dentro[rot[j]]++;
  // Cor média de cada mancha: dente é quente (azul abaixo do verde); afastador/metal e reflexos são neutros ou frios.
  const somaG = new Float64Array(nc + 1);
  const somaB = new Float64Array(nc + 1);
  for (let j = 0; j < n; j++) {
    if (!rot[j]) continue;
    somaG[rot[j]] += d[j * 4 + 1];
    somaB[rot[j]] += d[j * 4 + 2];
  }
  const ok = new Uint8Array(nc + 1);
  for (let c = 1; c <= nc; c++) {
    const grande = areas[c] >= Math.max(10, maior * 0.08);
    const naBoca = !temContexto || dentro[c] / areas[c] >= 0.4;
    const principal = areas[c] === maior;
    const frio = somaG[c] > 0 && somaB[c] / somaG[c] >= 1.0 + (sens - 0.5) * 0.06;
    ok[c] = grande && naBoca && (principal || !frio) ? 1 : 0;
  }
  const out = new Uint8Array(n);
  for (let j = 0; j < n; j++) if (rot[j] && ok[rot[j]]) out[j] = Math.round(Math.min(1, prob[j] * 1.6) * 255);
  return out;
}
