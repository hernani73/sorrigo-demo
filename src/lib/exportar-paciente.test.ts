import { describe, expect, it } from 'vitest';
import { limparLinha, montarExportacao } from './exportar-paciente';

describe('exportação dos dados do paciente', () => {
  it('remove as colunas que abrem páginas públicas', () => {
    expect(limparLinha({ id: 1, token: 'x', confirmacao_token: 'y', total: 10 })).toEqual({ id: 1, total: 10 });
  });

  it('omite tabelas vazias, ordena e limpa cada linha', () => {
    const r = montarExportacao({
      geradoEm: new Date('2026-12-09T12:00:00Z'),
      clinica: { id: 'c1', nome: 'Clínica' },
      paciente: { id: 'p1', nome: 'Ana', token: 't' },
      tabelas: {
        orcamentos: [{ id: 'o1', token: 't', total: 100 }],
        agendamentos: [],
        anamneses: [{ id: 'a1' }],
      },
    });
    expect(Object.keys(r.registros)).toEqual(['anamneses', 'orcamentos']);
    expect(r.registros.orcamentos).toEqual([{ id: 'o1', total: 100 }]);
    expect(r.paciente).toEqual({ id: 'p1', nome: 'Ana' });
    expect(r.gerado_em).toBe('2026-12-09T12:00:00.000Z');
    expect(r.observacoes.length).toBeGreaterThan(0);
  });
});
