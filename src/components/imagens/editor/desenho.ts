/** Desenho dos traços do editor de imagem no canvas (inclui o clareamento automático). */
import { amostrarMapaIA } from '@/lib/iaDentes';
import { crescerDente, detectarDentes, limiteDente, mascaraSamParaJanela } from './deteccaoDentes';
import type { Ferramenta, Ponto, Regiao, Traco } from './tipos';

/** Atalhos para simular tratamentos: cor, transparência e modo de mistura prontos. */
export const PREDEFINICOES: { rotulo: string; dica: string; cor: string; opac: number; comp: GlobalCompositeOperation; f: Ferramenta; larg: number }[] = [
  { rotulo: 'Clarear pintando', dica: 'Pinte sobre os dentes para clarear à mão', cor: '#ffffff', opac: 0.75, comp: 'soft-light', f: 'pincel', larg: 28 },
  { rotulo: 'Cor do dente (resina/faceta)', dica: 'Pinte a cor do dente simulado', cor: '#f3e6c8', opac: 0.6, comp: 'source-over', f: 'pincel', larg: 22 },
  { rotulo: 'Marcar cárie / lesão', dica: 'Destaque a área a tratar', cor: '#ef4444', opac: 0.45, comp: 'source-over', f: 'marca', larg: 14 },
  { rotulo: 'Planejamento (linha)', dica: 'Linhas de corte, implante, alinhamento', cor: '#2563eb', opac: 1, comp: 'source-over', f: 'linha', larg: 4 },
];

export const CORES = ['#ef4444', '#f59e0b', '#22c55e', '#2563eb', '#a855f7', '#ffffff', '#111827', '#f3e6c8'];

/**
 * Clareamento automático: dentro da região marcada, acha os pixels de dente (claros, pouco
 * saturados, sem o vermelho da gengiva e do lábio) e clareia e tira o amarelado só deles.
 */
export function clarearRegiao(ctx: CanvasRenderingContext2D, t: Traco) {
  const W = ctx.canvas.width;
  const H = ctx.canvas.height;
  const umDente = t.forma === 'dente';
  const sam = umDente && !!t.mascara && !!t.caixa;
  const lim = umDente && !sam && t.pts.length >= 1 ? limiteDente(t.pts, W) : null;
  // "Um dente": a região é a elipse-limite em volta do traço; a seleção exata vem do crescimento a partir dele.
  const cx = t.caixa;
  const p: Ponto[] = lim
    ? [{ x: lim.cx - lim.rx, y: lim.cy - lim.ry }, { x: lim.cx + lim.rx, y: lim.cy + lim.ry }]
    : sam && cx
      ? [{ x: cx.x0 - 3, y: cx.y0 - 3 }, { x: cx.x1 + 3, y: cx.y1 + 3 }]
      : t.pts;
  if (p.length < 2) return;
  const xs = p.map((q) => q.x);
  const ys = p.map((q) => q.y);
  const x0 = Math.max(0, Math.floor(Math.min(...xs)));
  const y0 = Math.max(0, Math.floor(Math.min(...ys)));
  const x1 = Math.min(W, Math.ceil(Math.max(...xs)));
  const y1 = Math.min(H, Math.ceil(Math.max(...ys)));
  const w = x1 - x0;
  const h = y1 - y0;
  if (w < 4 || h < 4) return;

  // Máscara da região (com borda suave) desenhada num canvas à parte; o canal alfa é a máscara.
  const m = document.createElement('canvas');
  m.width = w;
  m.height = h;
  const mc = m.getContext('2d');
  if (!mc) return;
  mc.filter = `blur(${Math.max(0, (t.suave ?? 0.2) * 16)}px)`;
  mc.fillStyle = '#000';
  const a = p[0];
  const b = p[p.length - 1];
  mc.beginPath();
  if (t.forma === 'laco') {
    mc.moveTo(p[0].x - x0, p[0].y - y0);
    for (const q of p.slice(1)) mc.lineTo(q.x - x0, q.y - y0);
    mc.closePath();
  } else if (t.forma === 'elipse' || (umDente && !sam)) {
    mc.ellipse((a.x + b.x) / 2 - x0, (a.y + b.y) / 2 - y0, Math.abs(b.x - a.x) / 2, Math.abs(b.y - a.y) / 2, 0, 0, Math.PI * 2);
  } else {
    mc.rect(Math.min(a.x, b.x) - x0, Math.min(a.y, b.y) - y0, Math.abs(b.x - a.x), Math.abs(b.y - a.y));
  }
  mc.fill();

  let img: ImageData;
  let masc: ImageData;
  try {
    img = ctx.getImageData(x0, y0, w, h);
    masc = mc.getImageData(0, 0, w, h);
  } catch {
    return; // o navegador bloqueou a leitura dos pixels
  }
  const d = img.data;
  const f = t.forca ?? 0.6;
  // Mapa de dentes calculado numa versão reduzida da região e ampliado com borda suave.
  let dentes: Uint8ClampedArray | null = null;
  if (t.soDentes !== false || umDente) {
    const esc = Math.min(1, 480 / Math.max(w, h));
    const sw = Math.max(8, Math.round(w * esc));
    const sh = Math.max(8, Math.round(h * esc));
    const pq = document.createElement('canvas');
    pq.width = sw;
    pq.height = sh;
    const pc = pq.getContext('2d');
    const gc = document.createElement('canvas');
    gc.width = w;
    gc.height = h;
    const gx = gc.getContext('2d');
    if (pc && gx) {
      gx.putImageData(img, 0, 0);
      pc.imageSmoothingQuality = 'high';
      pc.drawImage(gc, 0, 0, sw, sh);
      const pequeno = pc.getImageData(0, 0, sw, sh);
      const ia = t.ia ? amostrarMapaIA(x0, y0, w, h, W, H, sw, sh) : null;
      const mapa =
        sam && t.mascara
          ? mascaraSamParaJanela(t.mascara, pequeno.data, x0, y0, w, h, W, H, sw, sh)
          : umDente && lim
          ? crescerDente(
              pequeno.data,
              sw,
              sh,
              t.pts.map((q) => ({ x: ((q.x - x0) * sw) / w, y: ((q.y - y0) * sh) / h })),
              { cx: ((lim.cx - x0) * sw) / w, cy: ((lim.cy - y0) * sh) / h, rx: (lim.rx * sw) / w, ry: (lim.ry * sh) / h },
              t.sens ?? 0.5,
              ia,
            )
          : detectarDentes(pequeno.data, sw, sh, t.sens ?? 0.5, ia);
      const mm = document.createElement('canvas');
      mm.width = sw;
      mm.height = sh;
      const mmc = mm.getContext('2d');
      if (mmc) {
        const im = mmc.createImageData(sw, sh);
        for (let j = 0; j < sw * sh; j++) im.data[j * 4 + 3] = mapa[j];
        mmc.putImageData(im, 0, 0);
        const gr = document.createElement('canvas');
        gr.width = w;
        gr.height = h;
        const grc = gr.getContext('2d');
        if (grc) {
          grc.imageSmoothingQuality = 'high';
          grc.filter = `blur(${Math.max(1, Math.round(1 / esc))}px)`;
          grc.drawImage(mm, 0, 0, w, h);
          dentes = grc.getImageData(0, 0, w, h).data;
        }
      }
    }
  }
  for (let i = 0; i < d.length; i += 4) {
    const mascara = masc.data[i + 3] / 255;
    if (mascara <= 0) continue;
    const r = d[i];
    const g = d[i + 1];
    const bl = d[i + 2];
    const pDente = t.soDentes !== false || umDente ? (dentes ? dentes[i + 3] / 255 : 0) : 1;
    const k = pDente * mascara * f;
    if (k <= 0) continue;
    const cinza = 0.299 * r + 0.587 * g + 0.114 * bl;
    // tira o amarelado (reduz a saturação, sobe o azul) e clareia
    // quanto mais amarelo/manchado o pixel, mais cor é retirada
    const mx = Math.max(r, g, bl);
    const satPx = mx === 0 ? 0 : (mx - Math.min(r, g, bl)) / mx;
    const tira = Math.min(0.95, 0.7 + 0.35 * satPx);
    let nr = cinza + (r - cinza) * (1 - tira * k);
    let ng = cinza + (g - cinza) * (1 - tira * k);
    let nb = cinza + (bl - cinza) * (1 - tira * k) + (255 - bl) * 0.08 * k;
    nr += (255 - nr) * 0.32 * k;
    ng += (255 - ng) * 0.32 * k;
    nb += (255 - nb) * 0.34 * k;
    d[i] = Math.min(255, nr);
    d[i + 1] = Math.min(255, ng);
    d[i + 2] = Math.min(255, nb);
  }
  ctx.putImageData(img, x0, y0);
}

export function desenharTraco(ctx: CanvasRenderingContext2D, t: Traco, img: HTMLImageElement, esc: number, filtro: string) {
  const p = t.pts;
  if (p.length === 0 || t.f === 'modelo' || t.f === 'gota') return;
  if (t.f === 'clarear') {
    clarearRegiao(ctx, t);
    return;
  }
  ctx.save();
  ctx.globalAlpha = t.opac;
  ctx.globalCompositeOperation = t.comp;
  ctx.strokeStyle = t.cor;
  ctx.fillStyle = t.cor;
  ctx.lineWidth = t.larg;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const a = p[0];
  const b = p[p.length - 1];
  if (t.f === 'pincel' || t.f === 'marca') {
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    for (const q of p.slice(1)) ctx.lineTo(q.x, q.y);
    if (p.length === 1) ctx.lineTo(a.x + 0.01, a.y);
    ctx.stroke();
  } else if (t.f === 'linha' || t.f === 'seta') {
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    if (t.f === 'seta') {
      const ang = Math.atan2(b.y - a.y, b.x - a.x);
      const tam = Math.max(14, t.larg * 4);
      ctx.beginPath();
      ctx.moveTo(b.x, b.y);
      ctx.lineTo(b.x - tam * Math.cos(ang - Math.PI / 6), b.y - tam * Math.sin(ang - Math.PI / 6));
      ctx.lineTo(b.x - tam * Math.cos(ang + Math.PI / 6), b.y - tam * Math.sin(ang + Math.PI / 6));
      ctx.closePath();
      ctx.fill();
    }
  } else if (t.f === 'retangulo') {
    const w = b.x - a.x;
    const h = b.y - a.y;
    if (t.preencher) ctx.fillRect(a.x, a.y, w, h);
    else ctx.strokeRect(a.x, a.y, w, h);
  } else if (t.f === 'elipse') {
    ctx.beginPath();
    ctx.ellipse((a.x + b.x) / 2, (a.y + b.y) / 2, Math.abs(b.x - a.x) / 2, Math.abs(b.y - a.y) / 2, 0, 0, Math.PI * 2);
    if (t.preencher) ctx.fill();
    else ctx.stroke();
  } else if (t.f === 'laco') {
    // Preenche a falha com a cor escolhida; a borda é suavizada para se misturar ao dente.
    if (p.length >= 3) {
      ctx.filter = `blur(${Math.max(0, (t.suave ?? 0.2) * 20)}px)`;
      ctx.beginPath();
      ctx.moveTo(p[0].x, p[0].y);
      for (const q of p.slice(1)) ctx.lineTo(q.x, q.y);
      ctx.closePath();
      ctx.fill();
    }
  } else if (t.f === 'colar' && t.reg) {
    // Copia o dente modelo (borda suave), com a escala pedida, e cola no ponto clicado.
    const r = t.reg;
    const off = document.createElement('canvas');
    off.width = Math.max(1, Math.round(r.w));
    off.height = Math.max(1, Math.round(r.h));
    const o = off.getContext('2d');
    if (o) {
      o.filter = filtro;
      o.drawImage(img, r.x / esc, r.y / esc, r.w / esc, r.h / esc, 0, 0, off.width, off.height);
      o.filter = 'none';
      o.globalCompositeOperation = 'destination-in';
      o.save();
      o.translate(off.width / 2, off.height / 2);
      o.scale(off.width / 2, off.height / 2);
      const g = o.createRadialGradient(0, 0, Math.max(0, 1 - (t.suave ?? 0.25)), 0, 0, 1);
      g.addColorStop(0, 'rgba(0,0,0,1)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      o.fillStyle = g;
      o.fillRect(-1, -1, 2, 2);
      o.restore();
      ctx.translate(a.x, a.y);
      ctx.scale((t.flip ? -1 : 1) * (t.sx ?? 1), t.sy ?? 1);
      ctx.drawImage(off, -off.width / 2, -off.height / 2);
    }
  } else if (t.f === 'texto' && t.texto) {
    ctx.font = `bold ${Math.max(16, t.larg * 5)}px sans-serif`;
    ctx.textBaseline = 'top';
    ctx.fillText(t.texto, a.x, a.y);
  }
  ctx.restore();
}

export function regiaoDe(pts: Ponto[]): Regiao | null {
  if (pts.length < 2) return null;
  const a = pts[0];
  const b = pts[pts.length - 1];
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y) };
}

export function hex(n: number) {
  return Math.round(n).toString(16).padStart(2, '0');
}
