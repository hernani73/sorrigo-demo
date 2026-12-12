import { describe, expect, it } from 'vitest';
import { dataBR, diaSeguinte, diasAte, escaparHtml, hojeSaoPaulo, moeda, semAcento, somarMeses } from './formatar';

describe('moeda', () => {
  it('formata em reais e trata vazio como zero', () => {
    expect(moeda(1234.5).replace(/\s/g, ' ')).toBe('R$ 1.234,50');
    expect(moeda(null)).toBe(moeda(0));
    expect(moeda(undefined)).toBe(moeda(0));
    expect(moeda('abc')).toBe(moeda(0));
  });
});

describe('dataBR', () => {
  it('inverte a data sem mexer no fuso', () => {
    expect(dataBR('2026-12-09')).toBe('09/12/2026');
    expect(dataBR('2026-12-09T23:30:00Z')).toBe('09/12/2026');
  });
  it('vazio e inválido', () => {
    expect(dataBR(null)).toBe('');
    expect(dataBR('')).toBe('');
    expect(dataBR('xx')).toBe('xx');
  });
});

describe('hojeSaoPaulo', () => {
  it('usa o fuso de São Paulo (UTC-3), não o UTC', () => {
    expect(hojeSaoPaulo(new Date('2026-12-10T01:30:00Z'))).toBe('2026-12-09');
    expect(hojeSaoPaulo(new Date('2026-12-10T03:30:00Z'))).toBe('2026-12-10');
  });
});

describe('somarMeses', () => {
  it('não pula de mês', () => {
    expect(somarMeses('2026-01-31', 1)).toBe('2026-02-28');
    expect(somarMeses('2028-01-31', 1)).toBe('2028-02-29');
    expect(somarMeses('2026-11-15', 3)).toBe('2027-02-15');
    expect(somarMeses('2026-03-31', -1)).toBe('2026-02-28');
  });
});

describe('diasAte e diaSeguinte', () => {
  it('conta dias e aceita data com hora', () => {
    expect(diasAte('2026-12-10', '2026-12-09')).toBe(1);
    expect(diasAte('2026-12-08', '2026-12-09')).toBe(-1);
    expect(diasAte('2026-12-09T15:00:00Z', '2026-12-09')).toBe(0);
  });
  it('dia seguinte vira mês e ano', () => {
    expect(diaSeguinte('2026-12-31')).toBe('2027-01-01');
    expect(diaSeguinte('2028-02-28')).toBe('2028-02-29');
  });
});

describe('semAcento e escaparHtml', () => {
  it('tira acentos e caixa', () => {
    expect(semAcento('JOÃO Ação')).toBe('joao acao');
  });
  it('escapa HTML', () => {
    expect(escaparHtml(`<a href="x">'&'</a>`)).toBe('&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;');
  });
});
