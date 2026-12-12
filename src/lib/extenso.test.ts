import { describe, expect, it } from 'vitest';
import { valorPorExtenso } from './extenso';

describe('valorPorExtenso', () => {
  it.each([
    [1, 'um real'],
    [0.01, 'um centavo'],
    [0.5, 'cinquenta centavos'],
    [100, 'cem reais'],
    [101, 'cento e um reais'],
    [1000, 'mil reais'],
    [1050, 'mil e cinquenta reais'],
    [1500, 'mil e quinhentos reais'],
    [1250.5, 'mil duzentos e cinquenta reais e cinquenta centavos'],
    [21345.67, 'vinte e um mil trezentos e quarenta e cinco reais e sessenta e sete centavos'],
    [1_000_000, 'um milhão de reais'],
    [2_000_100, 'dois milhões e cem reais'],
  ])('%s', (valor, texto) => {
    expect(valorPorExtenso(valor)).toBe(texto);
  });
});
