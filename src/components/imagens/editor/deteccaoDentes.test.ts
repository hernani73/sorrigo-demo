import { describe, it, expect } from 'vitest';
import { detectarDentes, limiteDente, probDente } from './deteccaoDentes';

const BRANCO: [number, number, number] = [235, 230, 220];
const AMARELADO: [number, number, number] = [215, 185, 120];
const GENGIVA: [number, number, number] = [190, 80, 90];

/** Imagem w×h toda de `fundo`, com um retângulo de `cor` no meio. */
function imagem(w: number, h: number, fundo: number[], cor: number[], ret: [number, number, number, number]) {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const dentro = x >= ret[0] && x < ret[0] + ret[2] && y >= ret[1] && y < ret[1] + ret[3];
      const c = dentro ? cor : fundo;
      d.set([c[0], c[1], c[2], 255], (y * w + x) * 4);
    }
  return d;
}

describe('probDente', () => {
  it('dente branco e amarelado têm chance alta; gengiva, quase nenhuma', () => {
    expect(probDente(...BRANCO, 0.5)).toBeGreaterThan(0.7);
    expect(probDente(...AMARELADO, 0.5)).toBeGreaterThan(0.4);
    expect(probDente(...GENGIVA, 0.5)).toBeLessThan(0.05);
  });

  it('preto não é dente e não divide por zero', () => {
    expect(probDente(0, 0, 0, 0.5)).toBe(0);
  });
});

describe('limiteDente', () => {
  it('elipse centrada no traço e 30% maior', () => {
    const lim = limiteDente(
      [
        { x: 100, y: 50 },
        { x: 140, y: 110 },
      ],
      400
    );
    expect(lim).toEqual({ cx: 120, cy: 80, rx: 26, ry: 39 });
  });

  it('traço pequeno ainda dá um limite mínimo proporcional à imagem', () => {
    const lim = limiteDente([{ x: 10, y: 10 }], 1000);
    expect(lim.rx).toBe(30);
    expect(lim.ry).toBe(35);
  });
});

describe('detectarDentes', () => {
  it('marca os dentes e deixa a gengiva de fora', () => {
    const [w, h] = [80, 50];
    const d = imagem(w, h, GENGIVA, BRANCO, [20, 15, 40, 20]);
    const m = detectarDentes(d, w, h, 0.5);
    expect(m).toHaveLength(w * h);
    expect(m[25 * w + 40]).toBeGreaterThan(128); // meio do dente
    expect(m[3 * w + 3]).toBe(0); // canto, só gengiva
  });

  it('imagem sem nada parecido com dente não marca nada', () => {
    const [w, h] = [40, 30];
    const d = imagem(w, h, GENGIVA, GENGIVA, [0, 0, 0, 0]);
    expect(detectarDentes(d, w, h, 0.5).every((v) => v === 0)).toBe(true);
  });
});
