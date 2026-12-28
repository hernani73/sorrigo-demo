import { describe, expect, it } from 'vitest';
import { feriadosDoAno } from './feriados';
import { comFeriados, pausasDoDia, type Pausa } from './pausasAgenda';

const datas = (ano: number) => new Map(feriadosDoAno(ano).map((f) => [f.data, f.nome]));

describe('feriadosDoAno', () => {
  it('calcula os móveis a partir da Páscoa', () => {
    const f26 = datas(2026); // Páscoa em 05/04/2026
    expect(f26.get('2026-02-16')).toBe('Carnaval');
    expect(f26.get('2026-02-17')).toBe('Carnaval');
    expect(f26.get('2026-04-03')).toBe('Sexta-feira Santa');
    expect(f26.get('2026-06-04')).toBe('Corpus Christi');
    const f27 = datas(2027); // Páscoa em 28/03/2027
    expect(f27.get('2027-03-26')).toBe('Sexta-feira Santa');
  });
  it('inclui os fixos e a Consciência Negra só a partir de 2024', () => {
    expect(datas(2026).get('2026-12-25')).toBe('Natal');
    expect(datas(2026).has('2026-11-20')).toBe(true);
    expect(datas(2023).has('2023-11-20')).toBe(false);
  });
});

describe('comFeriados', () => {
  it('fecha o dia todo da clínica toda', () => {
    const p = comFeriados([], [2026]);
    const t = pausasDoDia(p, '2026-12-25');
    expect(t).toHaveLength(1);
    expect(t[0]).toMatchObject({ diaTodo: true, profissional_id: null, motivo: 'Feriado: Natal' });
    expect(pausasDoDia(p, '2026-12-24')).toHaveLength(0);
  });
  it('no feriado não sobra faixa de almoço por cima', () => {
    const almoco: Pausa = {
      id: 'a', profissional_id: null, motivo: 'Almoço', tipo: 'semanal', dias_semana: [0, 1, 2, 3, 4, 5, 6],
      data_inicio: null, data_fim: null, inicio: '12:00', fim: '14:00',
    };
    const p = comFeriados([almoco], [2026]);
    expect(pausasDoDia(p, '2026-12-25').map((t) => t.motivo)).toEqual(['Feriado: Natal']);
    expect(pausasDoDia(p, '2026-12-24').map((t) => t.motivo)).toEqual(['Almoço']);
  });
  it('não repete o feriado que a clínica já cadastrou', () => {
    const minha: Pausa = {
      id: 'x', profissional_id: null, motivo: 'Feriado', tipo: 'datas', dias_semana: null,
      data_inicio: '2026-12-24', data_fim: '2026-12-26', inicio: null, fim: null,
    };
    expect(pausasDoDia(comFeriados([minha], [2026]), '2026-12-25')).toHaveLength(1);
  });
});
