import { describe, expect, it } from 'vitest';
import { camposAlterados, camposVisiveis, resumoEntrada, type EntradaHistorico } from './historico';

function entrada(parcial: Partial<EntradaHistorico>): EntradaHistorico {
  return {
    id: 1,
    tabela: 'odontograma_registros',
    registro_id: '00000000-0000-0000-0000-000000000001',
    operacao: 'INSERT',
    dados_antes: null,
    dados_depois: null,
    usuario_id: null,
    usuario_email: null,
    em: '2026-12-06T12:00:00Z',
    ...parcial,
  };
}

describe('camposAlterados', () => {
  it('lista só o que mudou, em português, sem campos técnicos', () => {
    const antes = { id: 'a', clinica_id: 'c', status: 'PLANEJADO', valor: 100, face: 'O' };
    const depois = { id: 'a', clinica_id: 'c', status: 'REALIZADO', valor: 120, face: 'O' };
    expect(camposAlterados(antes, depois)).toEqual(['status', 'valor']);
  });

  it('compara objetos pelo conteúdo', () => {
    expect(camposAlterados({ respostas: [{ p: 1 }] }, { respostas: [{ p: 1 }] })).toEqual([]);
    expect(camposAlterados({ respostas: [{ p: 1 }] }, { respostas: [{ p: 2 }] })).toEqual(['respostas']);
  });

  it('não acusa mudança em inclusão ou exclusão', () => {
    expect(camposAlterados(null, { status: 'X' })).toEqual([]);
    expect(camposAlterados({ status: 'X' }, null)).toEqual([]);
  });
});

describe('resumoEntrada', () => {
  it('descreve a exclusão de um procedimento com o dente', () => {
    const e = entrada({
      operacao: 'DELETE',
      dados_antes: { procedimento: 'Restauração', numero_dente: 16 },
    });
    expect(resumoEntrada(e)).toBe('Procedimento excluído: Restauração (dente 16)');
  });

  it('reconhece arquivamento e reativação do paciente', () => {
    const arquivou = entrada({
      tabela: 'pacientes',
      operacao: 'UPDATE',
      dados_antes: { arquivado_em: null },
      dados_depois: { arquivado_em: '2026-12-06T12:00:00Z' },
    });
    expect(resumoEntrada(arquivou)).toBe('Paciente arquivado');

    const reativou = entrada({
      tabela: 'pacientes',
      operacao: 'UPDATE',
      dados_antes: { arquivado_em: '2026-12-06T12:00:00Z' },
      dados_depois: { arquivado_em: null },
    });
    expect(resumoEntrada(reativou)).toBe('Paciente reativado');
  });

  it('usa o título do exame', () => {
    const e = entrada({ tabela: 'exames_idoc', operacao: 'INSERT', dados_depois: { titulo: 'Panorâmica' } });
    expect(resumoEntrada(e)).toBe('Exame incluído: Panorâmica');
  });
});

describe('camposVisiveis', () => {
  it('omite vazios e campos técnicos', () => {
    expect(camposVisiveis({ id: 'x', procedimento: 'Canal', face: null, valor: 300 })).toEqual([
      ['procedimento', 'Canal'],
      ['valor', '300'],
    ]);
  });
});
