import { describe, expect, it } from 'vitest';
import {
  descreverDias,
  descreverQuando,
  formParaLinha,
  formVazio,
  pausaNoHorario,
  pausaParaForm,
  pausasDoDia,
  tirarPausas,
  type Pausa,
} from './pausasAgenda';

const ANA = 'ana';
const BIA = 'bia';
const almoco: Pausa = {
  id: '1', profissional_id: null, motivo: 'Almoço', tipo: 'semanal', dias_semana: [1, 2, 3, 4, 5],
  data_inicio: null, data_fim: null, inicio: '12:00:00', fim: '14:00:00',
};
const feriasAna: Pausa = {
  id: '2', profissional_id: ANA, motivo: 'Férias', tipo: 'datas', dias_semana: null,
  data_inicio: '2027-01-04', data_fim: '2027-01-15', inicio: null, fim: null,
};
const cursoBia: Pausa = {
  id: '3', profissional_id: BIA, motivo: 'Curso', tipo: 'datas', dias_semana: null,
  data_inicio: '2027-01-08', data_fim: '2027-01-08', inicio: '14:00', fim: '18:00',
};
const todas = [almoco, feriasAna, cursoBia];

describe('pausasDoDia', () => {
  it('almoço da clínica vale nos dias da semana marcados', () => {
    expect(pausasDoDia(todas, '2026-12-15', ANA).map((t) => t.motivo)).toEqual(['Almoço']); // terça
    expect(pausasDoDia(todas, '2026-12-19', ANA)).toEqual([]); // sábado
  });

  it('férias de uma dentista não fecham a agenda da outra', () => {
    const ana = pausasDoDia(todas, '2027-01-05', ANA);
    expect(ana.some((t) => t.motivo === 'Férias' && t.diaTodo)).toBe(true);
    expect(pausasDoDia(todas, '2027-01-05', BIA).map((t) => t.motivo)).toEqual(['Almoço']);
  });

  it('período inclui o primeiro e o último dia', () => {
    expect(pausasDoDia([feriasAna], '2027-01-04', ANA)).toHaveLength(1);
    expect(pausasDoDia([feriasAna], '2027-01-15', ANA)).toHaveLength(1);
    expect(pausasDoDia([feriasAna], '2027-01-16', ANA)).toHaveLength(0);
  });

  it('sem dentista informado traz todas as do dia', () => {
    expect(pausasDoDia(todas, '2027-01-08').map((t) => t.motivo)).toEqual(['Férias', 'Almoço', 'Curso']);
  });
});

describe('tirarPausas', () => {
  it('almoço parte o expediente em dois', () => {
    const trechos = pausasDoDia([almoco], '2026-12-15', ANA);
    expect(tirarPausas([{ inicio: '08:00', fim: '19:30' }], trechos)).toEqual([
      { inicio: '08:00', fim: '12:00' },
      { inicio: '14:00', fim: '19:30' },
    ]);
  });

  it('dia todo fechado zera o expediente', () => {
    const trechos = pausasDoDia([feriasAna], '2027-01-05', ANA);
    expect(tirarPausas([{ inicio: '08:00', fim: '19:30' }], trechos)).toEqual([]);
  });

  it('pausa na borda só encurta', () => {
    expect(tirarPausas([{ inicio: '13:30', fim: '18:00' }], [{ inicio: '12:00', fim: '14:00' }])).toEqual([
      { inicio: '14:00', fim: '18:00' },
    ]);
  });
});

describe('pausaNoHorario', () => {
  const trechos = pausasDoDia([almoco], '2026-12-15', ANA);
  it('acha a consulta que invade o almoço', () => {
    expect(pausaNoHorario(trechos, '11:30', 60)?.motivo).toBe('Almoço');
    expect(pausaNoHorario(trechos, '13:30', 30)?.motivo).toBe('Almoço');
  });
  it('encostar no almoço não conta', () => {
    expect(pausaNoHorario(trechos, '11:30', 30)).toBeNull();
    expect(pausaNoHorario(trechos, '14:00', 30)).toBeNull();
  });
});

describe('textos', () => {
  it('descreve os dias de um jeito simples', () => {
    expect(descreverDias([1, 2, 3, 4, 5])).toBe('seg a sex');
    expect(descreverDias([1, 3, 5])).toBe('seg, qua e sex');
    expect(descreverDias([6])).toBe('sáb');
    expect(descreverDias([0, 1, 2, 3, 4, 5, 6])).toBe('todos os dias');
  });
  it('descreve quando', () => {
    expect(descreverQuando(almoco)).toBe('toda semana, seg a sex, das 12:00 às 14:00');
    expect(descreverQuando(feriasAna)).toBe('de 04/01/2027 até 15/01/2027, o dia todo');
    expect(descreverQuando(cursoBia)).toBe('em 08/01/2027, das 14:00 às 18:00');
  });
});

describe('formulário', () => {
  it('o padrão é o almoço de seg a sex, 12h às 14h, para a clínica toda', () => {
    const r = formParaLinha(formVazio('2026-12-14'));
    expect('linha' in r && r.linha).toMatchObject({
      motivo: 'Almoço', profissional_id: null, tipo: 'semanal', dias_semana: [1, 2, 3, 4, 5], inicio: '12:00', fim: '14:00',
    });
  });

  it('férias o dia todo não guardam horas', () => {
    const r = formParaLinha({ ...formVazio('2026-12-14'), motivo: 'Férias', tipo: 'datas', diaTodo: true, data_inicio: '2027-01-04', data_fim: '2027-01-15', profissional_id: ANA });
    expect('linha' in r && r.linha).toMatchObject({ inicio: null, fim: null, dias_semana: null, profissional_id: ANA });
  });

  it('recusa com mensagens claras', () => {
    const base = formVazio('2026-12-14');
    expect(formParaLinha({ ...base, motivo: ' ' })).toEqual({ erro: 'Escreva o motivo (ex.: Almoço, Férias).' });
    expect(formParaLinha({ ...base, fim: '11:00' })).toHaveProperty('erro');
    expect(formParaLinha({ ...base, dias_semana: [] })).toHaveProperty('erro');
    expect(formParaLinha({ ...base, tipo: 'datas', data_inicio: '2027-01-10', data_fim: '2027-01-01' })).toHaveProperty('erro');
  });

  it('ida e volta entre pausa e formulário', () => {
    const r = formParaLinha(pausaParaForm(feriasAna, '2026-12-14'));
    expect('linha' in r && r.linha).toMatchObject({ data_inicio: '2027-01-04', data_fim: '2027-01-15', inicio: null });
  });
});
