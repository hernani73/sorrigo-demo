import { afterEach, describe, expect, it, vi } from 'vitest';
import { semSaidaPorTempo } from './inatividade';

function aparelho(toque: boolean, instalado: boolean, guardado = new Map<string, string>()) {
  vi.stubGlobal('window', {
    matchMedia: (q: string) => ({ matches: q.includes('coarse') ? toque : instalado }),
  });
  vi.stubGlobal('navigator', {});
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => guardado.get(k) ?? null,
    setItem: (k: string, v: string) => guardado.set(k, v),
  });
  return guardado;
}

describe('semSaidaPorTempo', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('vale no aplicativo instalado no celular', () => {
    aparelho(true, true);
    expect(semSaidaPorTempo()).toBe(true);
  });

  it('não vale no computador nem no navegador de celular sem o aplicativo', () => {
    aparelho(false, true);
    expect(semSaidaPorTempo()).toBe(false);
    aparelho(false, false);
    expect(semSaidaPorTempo()).toBe(false);
    aparelho(true, false);
    expect(semSaidaPorTempo()).toBe(false);
  });

  it('continua valendo no navegador do mesmo aparelho depois de aberto o aplicativo', () => {
    const guardado = aparelho(true, true);
    semSaidaPorTempo();
    aparelho(true, false, guardado);
    expect(semSaidaPorTempo()).toBe(true);
  });
});
