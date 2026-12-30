import { describe, expect, it } from 'vitest';
import { pluralizarUnidade, unidadeDaQuantidade } from '@/lib/unidades';

describe('unidades', () => {
  it('pluraliza palavras', () => {
    expect(pluralizarUnidade('caixa')).toBe('caixas');
    expect(pluralizarUnidade('seringa')).toBe('seringas');
    expect(pluralizarUnidade('kit')).toBe('kits');
    expect(pluralizarUnidade('pacote')).toBe('pacotes');
    expect(pluralizarUnidade('par')).toBe('pares');
    expect(pluralizarUnidade('item')).toBe('itens');
    expect(pluralizarUnidade('jornal')).toBe('jornais');
  });
  it('não mexe em abreviações nem no que já está no plural', () => {
    for (const u of ['un', 'cx', 'pct', 'ml', 'g', 'caixas']) expect(pluralizarUnidade(u)).toBe(u);
  });
  it('singular só até 1', () => {
    expect(unidadeDaQuantidade(1, 'caixa')).toBe('caixa');
    expect(unidadeDaQuantidade(0.5, 'caixa')).toBe('caixa');
    expect(unidadeDaQuantidade(7, 'caixa')).toBe('caixas');
    expect(unidadeDaQuantidade(0, 'caixa')).toBe('caixas');
    expect(unidadeDaQuantidade(1.5, 'seringa')).toBe('seringas');
  });
});
