import { describe, expect, it } from 'vitest';
import { interpretarRegiao, traduzirFacesEasyDental } from './importacaoEasyDental';

describe('traduzirFacesEasyDental', () => {
  it('traduz as siglas sem repetir faces', () => {
    expect(traduzirFacesEasyDental('MOD')).toBe('Mesial, Oclusal, Distal');
    expect(traduzirFacesEasyDental('oi')).toBe('Oclusal');
    expect(traduzirFacesEasyDental('VL')).toBe('Vestibular, Lingual');
  });
  it('vazio ou desconhecido vira dente inteiro', () => {
    expect(traduzirFacesEasyDental('')).toBe('Dente Inteiro');
    expect(traduzirFacesEasyDental('  ')).toBe('Dente Inteiro');
    expect(traduzirFacesEasyDental('XZ')).toBe('Dente Inteiro');
  });
});

describe('interpretarRegiao', () => {
  it('dente simples', () => {
    expect(interpretarRegiao('37')).toEqual({ dente: 37, complemento: '' });
  });
  it('arcadas', () => {
    expect(interpretarRegiao('AS')).toEqual({ dente: 11, complemento: ' [Arcada Superior]' });
    expect(interpretarRegiao('ai')).toEqual({ dente: 41, complemento: ' [Arcada Inferior]' });
  });
  it('faixa usa o primeiro dente', () => {
    expect(interpretarRegiao('14-17')).toEqual({ dente: 14, complemento: ' [Região 14-17]' });
    expect(interpretarRegiao('99-17').dente).toBe(11);
  });
  it('vazio e fora do intervalo caem no dente 11', () => {
    expect(interpretarRegiao('')).toEqual({ dente: 11, complemento: '' });
    expect(interpretarRegiao('abc')).toEqual({ dente: 11, complemento: ' [Região abc]' });
    expect(interpretarRegiao('9')).toEqual({ dente: 11, complemento: ' [Região 9]' });
  });
});
