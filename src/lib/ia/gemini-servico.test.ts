import { ApiError } from '@google/genai';
import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('./gemini-cliente', () => ({ clienteGemini: () => null, modeloGemini: () => 'm', timeoutGeminiMs: () => 1000 }));

import { comRetry, ehTransitorio, ErroIA, traduzirErro } from './gemini-servico';

const api = (status: number) => new ApiError({ message: 'texto do prompt com CPF 123.456.789-09', status });
const rapido = { dormir: async () => {}, aleatorio: () => 1 };

describe('retry', () => {
  it('repete 429 e 503 com espera exponencial e depois funciona', async () => {
    const esperas: number[] = [];
    const fn = vi.fn().mockRejectedValueOnce(api(429)).mockRejectedValueOnce(api(503)).mockResolvedValue('ok');
    const r = await comRetry(fn, { baseMs: 100, dormir: async (ms) => void esperas.push(ms), aleatorio: () => 1 });
    expect(r).toBe('ok');
    expect(fn).toHaveBeenCalledTimes(3);
    expect(esperas).toEqual([100, 200]);
  });

  it('não repete erro de requisição (400/401)', async () => {
    const fn = vi.fn().mockRejectedValue(api(401));
    await expect(comRetry(fn, rapido)).rejects.toMatchObject({ codigo: 'requisicao' });
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('desiste após o limite de tentativas e traduz 429 para "limite"', async () => {
    const fn = vi.fn().mockRejectedValue(api(429));
    const erro = await comRetry(fn, { ...rapido, tentativas: 3 }).catch((e) => e);
    expect(erro).toBeInstanceOf(ErroIA);
    expect(erro).toMatchObject({ codigo: 'limite', status: 429, tentativas: 3 });
    expect(fn).toHaveBeenCalledTimes(3);
  });

  it('trata falha de rede e timeout como transitórios', () => {
    expect(ehTransitorio(new TypeError('fetch failed'))).toBe(true);
    expect(ehTransitorio(Object.assign(new Error('x'), { name: 'AbortError' }))).toBe(true);
    expect(ehTransitorio(api(400))).toBe(false);
  });

  it('distingue modelo desativado (404) de chave recusada (401)', () => {
    expect(traduzirErro(api(404), 1).message).toMatch(/GEMINI_MODELO/);
    expect(traduzirErro(api(404), 1).message).toMatch(/404/);
    expect(traduzirErro(api(401), 1).message).toMatch(/401/);
  });

  it('a mensagem do erro traduzido nunca copia o texto original (pode ter dados do paciente)', () => {
    const e = traduzirErro(api(500), 1);
    expect(e.message).not.toMatch(/CPF|123\.456/);
    expect(e.codigo).toBe('indisponivel');
  });
});
