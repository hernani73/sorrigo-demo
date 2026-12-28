import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabase', () => ({ supabase: {} }));

import { montarRegistrosAusencia, montarRegistrosProcedimento } from './registros';

const base = { pacienteId: 'p1', nomeProcedimento: 'Restauração', bocaToda: false, dentes: [14], faces: ['Oclusal', 'Mesial'], status: 'PLANEJADO' as const, valor: '150,50' };

describe('montarRegistrosProcedimento', () => {
  it('um dente: valor inteiro e faces juntas', () => {
    const [r] = montarRegistrosProcedimento(base);
    expect(r).toMatchObject({ numero_dente: 14, face: 'Oclusal, Mesial', procedimento: 'Restauração', valor: 150.5 });
    expect('profissional_id' in r).toBe(false);
  });
  it('vários dentes: divide o valor e descreve o grupo', () => {
    const rs = montarRegistrosProcedimento({ ...base, dentes: [14, 15, 16], valor: '300' });
    expect(rs).toHaveLength(3);
    expect(rs.every((r) => r.valor === 100)).toBe(true);
    expect(rs[0].procedimento).toBe('Restauração (Grupo: Dentes 14, 15, 16)');
  });
  it('observado não tem valor; profissional só se informado', () => {
    const [r] = montarRegistrosProcedimento({ ...base, status: 'OBSERVADO', profissionalId: 'x' });
    expect(r.valor).toBe(0);
    expect(r.profissional_id).toBe('x');
  });
  it('boca toda: um registro sem dente (vazio), dente inteiro', () => {
    const rs = montarRegistrosProcedimento({ ...base, bocaToda: true, dentes: [], faces: [] });
    expect(rs).toEqual([expect.objectContaining({ numero_dente: null, face: 'Dente Inteiro' })]);
  });
  it('valor inválido vira zero', () => {
    expect(montarRegistrosProcedimento({ ...base, valor: 'abc' })[0].valor).toBe(0);
  });
});

describe('montarRegistrosAusencia', () => {
  it('um registro observado por dente', () => {
    const rs = montarRegistrosAusencia('p1', [18, 28]);
    expect(rs.map((r) => r.numero_dente)).toEqual([18, 28]);
    expect(rs[0]).toMatchObject({ status: 'OBSERVADO', valor: 0, face: 'Dente Inteiro' });
  });
});
