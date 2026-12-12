import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/gestao', () => ({ tokenSessao: async () => null }));

import { formatarCep, montarEndereco, normalizarViaCep, somenteDigitosCep } from './cep';

describe('cep', () => {
  it('formata e limita a 8 dígitos', () => {
    expect(formatarCep('18051720')).toBe('18051-720');
    expect(formatarCep('1805')).toBe('1805');
    expect(somenteDigitosCep('18051-720999')).toBe('18051720');
  });
  it('normaliza a resposta do ViaCEP', () => {
    const e = normalizarViaCep({ logradouro: 'Rua A', bairro: 'Centro', localidade: 'Sorocaba', uf: 'sp' });
    expect(e).toEqual({ logradouro: 'Rua A', bairro: 'Centro', cidade: 'Sorocaba', uf: 'SP' });
    expect(normalizarViaCep({ erro: true })).toBeNull();
    expect(normalizarViaCep(null)).toBeNull();
  });
  it('CEP geral de cidade (sem rua) ainda é aceito', () => {
    expect(normalizarViaCep({ logradouro: '', localidade: 'Cidade', uf: 'SP' })?.cidade).toBe('Cidade');
  });
  it('monta o endereço sem vírgulas sobrando', () => {
    expect(montarEndereco({ logradouro: 'Rua A', bairro: '', cidade: 'Sorocaba', uf: 'SP' })).toBe('Rua A, Sorocaba/SP');
  });
});

import { colunasEnderecoParaSalvar, enderecoCompleto, enderecoLinha } from './cep';

describe('endereço em campos', () => {
  const e = { endereco: 'Rua das Flores', numero: '123', complemento: 'apto 4', bairro: 'Centro', cidade: 'Santos', uf: 'SP' };
  it('monta a linha e o endereço completo', () => {
    expect(enderecoLinha(e)).toBe('Rua das Flores, 123, apto 4, Centro');
    expect(enderecoCompleto(e)).toBe('Rua das Flores, 123, apto 4, Centro, Santos/SP');
  });
  it('ignora campos vazios e endereço antigo em campo único', () => {
    expect(enderecoLinha({ endereco: 'Rua A, Centro, Santos/SP', numero: '', bairro: null })).toBe('Rua A, Centro, Santos/SP');
    expect(enderecoCompleto({})).toBe('');
  });
  it('só envia colunas novas se preenchidas ou já existentes no registro', () => {
    const chaves = ['numero', 'bairro'] as const;
    expect(colunasEnderecoParaSalvar({ numero: '', bairro: '' }, { id: 1 }, chaves)).toEqual({});
    expect(colunasEnderecoParaSalvar({ numero: '10', bairro: '' }, { id: 1 }, chaves)).toEqual({ numero: '10' });
    expect(colunasEnderecoParaSalvar({ numero: '', bairro: '' }, { numero: '5', bairro: null }, chaves)).toEqual({ numero: null, bairro: null });
  });
});
