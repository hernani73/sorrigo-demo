import { describe, expect, it } from 'vitest';
import { fazAniversario, grupoDoRetorno, mensagemRetorno, somarMeses } from './retornos';

describe('somarMeses', () => {
  it('mantém o dia e vira o ano', () => {
    expect(somarMeses('2026-12-08', 6)).toBe('2027-06-08');
  });

  it('para no último dia quando o mês é mais curto', () => {
    expect(somarMeses('2027-01-31', 1)).toBe('2027-02-28');
    expect(somarMeses('2028-01-31', 1)).toBe('2028-02-29');
  });
});

describe('grupoDoRetorno', () => {
  const hoje = '2026-12-08';

  it('separa atrasado, próximo e futuro', () => {
    expect(grupoDoRetorno('2026-12-07', hoje, false)).toBe('atrasado');
    expect(grupoDoRetorno('2026-12-08', hoje, false)).toBe('proximo');
    expect(grupoDoRetorno('2027-01-07', hoje, false)).toBe('proximo');
    expect(grupoDoRetorno('2027-01-08', hoje, false)).toBe('futuro');
  });

  it('com consulta marcada não aparece como atrasado', () => {
    expect(grupoDoRetorno('2026-01-01', hoje, true)).toBe('agendado');
  });
});

describe('aniversariantes', () => {
  it('compara dia e mês', () => {
    expect(fazAniversario('1990-12-08', '2026-12-08')).toBe(true);
    expect(fazAniversario('1990-12-09', '2026-12-08')).toBe(false);
    expect(fazAniversario(null, '2026-12-08')).toBe(false);
  });

  it('29/02 comemora em 28/02 nos anos comuns', () => {
    expect(fazAniversario('2000-02-29', '2027-02-28')).toBe(true);
    expect(fazAniversario('2000-02-29', '2028-02-28')).toBe(false);
  });
});

describe('mensagemRetorno', () => {
  it('usa o primeiro nome, a clínica e o motivo', () => {
    const texto = mensagemRetorno('Maria Aparecida', 'Clínica X', 'Revisão e profilaxia');
    expect(texto).toContain('Olá Maria!');
    expect(texto).toContain('Clínica X');
    expect(texto).toContain('revisão e profilaxia');
  });
});
