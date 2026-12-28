import { describe, expect, it } from 'vitest';
import { analisarRegistros } from './analise';
import { ALTERACOES_DENTAIS, GRUPOS_ALTERACAO, alteracaoDoRegistro, ehAlteracao, montarRegistroAlteracao } from './alteracoes';
import type { OdontogramaRegistro } from '@/types/database';

const reg = (numero: number, procedimento: string, status = 'OBSERVADO'): OdontogramaRegistro =>
  ({ id: `${numero}-${procedimento}`, paciente_id: 'p', numero_dente: numero, face: 'Dente Inteiro', procedimento, status, valor: 0 }) as OdontogramaRegistro;

describe('alterações dentais', () => {
  it('monta o registro como observado e sem valor', () => {
    const r = montarRegistroAlteracao('p', 26, ALTERACOES_DENTAIS[0]);
    expect(r).toMatchObject({ numero_dente: 26, procedimento: 'Alteração dental: Migração mesial', status: 'OBSERVADO', valor: 0 });
    expect(ehAlteracao(r.procedimento)).toBe(true);
    expect(alteracaoDoRegistro(r.procedimento)?.sigla).toBe('MM');
    expect(alteracaoDoRegistro('Restauração')).toBeNull();
  });

  it('a análise lista a alteração e não a trata como outro procedimento nem pinta a raiz', () => {
    const a = analisarRegistros([reg(11, 'Alteração dental: Extrusão'), reg(11, 'Alteração dental: Giroversão')]).get(11)!;
    expect(a.alteracoes.map((x) => x.sigla)).toEqual(['EX', 'GV']);
    expect(a.outros).toBeNull();
    expect(a.geral).toBeNull();
    expect(a.marcadoAusente).toBe(false);
  });

  it('não repete a mesma alteração e convive com outros procedimentos', () => {
    const a = analisarRegistros([reg(11, 'Alteração dental: Extrusão'), reg(11, 'Alteração dental: Extrusão'), reg(11, 'Consulta de avaliação', 'REALIZADO')]).get(11)!;
    expect(a.alteracoes).toHaveLength(1);
    expect(a.outros?.nomes).toEqual(['Consulta de avaliação']);
  });

  it('nomes e siglas não se repetem e todo item tem grupo conhecido', () => {
    expect(new Set(ALTERACOES_DENTAIS.map((a) => a.nome)).size).toBe(ALTERACOES_DENTAIS.length);
    expect(new Set(ALTERACOES_DENTAIS.map((a) => a.sigla)).size).toBe(ALTERACOES_DENTAIS.length);
    for (const a of ALTERACOES_DENTAIS) expect(GRUPOS_ALTERACAO).toContain(a.grupo);
  });
});
