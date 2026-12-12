import { describe, expect, it } from 'vitest';
import { mensagemRecuperacao, montarRecuperacao, type DadosRecuperacao } from './recuperacao';

const hoje = '2026-12-08';
const vazio: DadosRecuperacao = { planejados: [], agendamentos: [], orcamentos: [] };
const montar = (d: Partial<DadosRecuperacao>) => montarRecuperacao({ ...vazio, ...d }, hoje);

describe('faltas sem remarcação', () => {
  const falta = { paciente_id: 'a', data: '2026-12-01', status: 'FALTOU' };

  it('lista quem faltou ou desmarcou há pouco', () => {
    expect(montar({ agendamentos: [falta] })).toMatchObject([{ motivo: 'falta', desde: '2026-12-01' }]);
  });

  it('ignora quem remarcou, já voltou ou faltou há muito tempo', () => {
    expect(montar({ agendamentos: [falta, { paciente_id: 'a', data: '2026-12-20', status: 'AGENDADO' }] })).toEqual([]);
    expect(montar({ agendamentos: [falta, { paciente_id: 'a', data: '2026-12-03', status: 'ATENDIDO' }] })).toEqual([]);
    expect(montar({ agendamentos: [{ ...falta, data: '2026-09-01' }] })).toEqual([]);
  });
});

describe('tratamentos e orçamentos parados', () => {
  it('soma os procedimentos por paciente e ordena pelo valor', () => {
    const lista = montar({
      planejados: [
        { paciente_id: 'a', valor: 100 },
        { paciente_id: 'b', valor: 500 },
        { paciente_id: 'a', valor: 150 },
      ],
    });
    expect(lista).toMatchObject([
      { paciente_id: 'b', valor: 500, quantidade: 1 },
      { paciente_id: 'a', valor: 250, quantidade: 2 },
    ]);
  });

  it('quem tem consulta marcada não entra em tratamento parado', () => {
    expect(
      montar({
        planejados: [{ paciente_id: 'a', valor: 100 }],
        agendamentos: [{ paciente_id: 'a', data: hoje, status: 'CONFIRMADO' }],
      })
    ).toEqual([]);
  });

  it('orçamento só conta depois de 7 dias sem resposta', () => {
    const orcamento = (enviado_em: string) => ({ paciente_id: 'a', total: 900, enviado_em });
    expect(montar({ orcamentos: [orcamento('2026-12-02T10:00:00Z')] })).toEqual([]);
    expect(montar({ orcamentos: [orcamento('2026-12-01T10:00:00Z')] })).toMatchObject([{ motivo: 'orcamento', valor: 900 }]);
  });
});

it('a mensagem muda conforme o motivo', () => {
  expect(mensagemRecuperacao('falta', 'Ana Souza', 'Clínica X')).toContain('Olá Ana! Aqui é da Clínica X');
  expect(mensagemRecuperacao('orcamento', 'Ana', 'Clínica X')).toContain('orçamento');
});
