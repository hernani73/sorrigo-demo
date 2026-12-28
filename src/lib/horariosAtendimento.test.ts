import { describe, expect, it } from 'vitest';
import { linhasParaSemana, semanaParaLinhas, semanaSugerida } from './horariosAtendimento';

describe('horários de atendimento', () => {
  it('sugere segunda a sexta com almoço', () => {
    const s = semanaSugerida();
    expect(s.filter((d) => d.atende)).toHaveLength(5);
    expect(s[0].atende).toBe(false);
  });
  it('ida e volta entre a tela e o banco', () => {
    const r = semanaParaLinhas(semanaSugerida());
    expect('linhas' in r && r.linhas).toHaveLength(10);
    if ('linhas' in r) {
      const volta = linhasParaSemana(r.linhas.map((l) => ({ ...l, inicio: `${l.inicio}:00`, fim: `${l.fim}:00` })));
      expect(volta).toEqual(semanaSugerida());
    }
  });
  it('recusa turno invertido, 2º turno incompleto ou sobreposto', () => {
    const s = semanaSugerida();
    s[1] = { atende: true, inicio1: '12:00', fim1: '08:00', inicio2: '', fim2: '' };
    expect(semanaParaLinhas(s)).toEqual({ erro: 'Segunda: o fim do 1º turno precisa ser depois do início.' });
    s[1] = { atende: true, inicio1: '08:00', fim1: '12:00', inicio2: '13:00', fim2: '' };
    expect('erro' in semanaParaLinhas(s)).toBe(true);
    s[1] = { atende: true, inicio1: '08:00', fim1: '12:00', inicio2: '11:00', fim2: '14:00' };
    expect(semanaParaLinhas(s)).toEqual({ erro: 'Segunda: o 2º turno precisa começar depois do fim do 1º.' });
  });
  it('exige ao menos um dia', () => {
    expect(semanaParaLinhas(semanaSugerida().map((d) => ({ ...d, atende: false })))).toEqual({ erro: 'Marque ao menos um dia de atendimento.' });
  });
});
