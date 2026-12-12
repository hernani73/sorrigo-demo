import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// gestao.ts importa o cliente do Supabase; nenhum teste aqui faz consultas.
vi.mock('@/lib/supabase', () => ({ supabase: {}, aoTrocarDeUsuario: () => {} }));

import {
  alertasDaAnamnese,
  anamneseDesatualizada,
  limitesDoMes,
  moeda,
  valorParcela,
  type RespostaAnamnese,
} from './gestao';

const resposta = (r: Partial<RespostaAnamnese>): RespostaAnamnese => ({
  pergunta_id: 'p',
  pergunta: 'Pergunta?',
  tipo: 'SIM_NAO',
  gera_alerta: true,
  resposta: '',
  ...r,
});

describe('valorParcela', () => {
  it('divide o total menos a entrada pelo número de parcelas', () => {
    expect(valorParcela({ total: 1200, entrada: 200, parcelas: 4 })).toBe(250);
    expect(valorParcela({ total: 900, entrada: 0, parcelas: 3 })).toBe(300);
  });

  it('trata parcelas zeradas como pagamento à vista', () => {
    expect(valorParcela({ total: 500, entrada: 0, parcelas: 0 })).toBe(500);
  });

  it('nunca dá parcela negativa quando a entrada passa do total', () => {
    expect(valorParcela({ total: 300, entrada: 500, parcelas: 2 })).toBe(0);
  });
});

describe('alertasDaAnamnese', () => {
  it('gera alerta para "Sim" em pergunta marcada como alerta, com o detalhe', () => {
    const alertas = alertasDaAnamnese({
      respostas: [
        resposta({ pergunta: 'Tem alergia a medicamentos? Quais?', resposta: 'SIM', detalhe: 'Dipirona' }),
        resposta({ pergunta: 'É diabético?', resposta: 'SIM' }),
      ],
    });
    expect(alertas).toEqual(['Tem alergia a medicamentos: Dipirona', 'É diabético']);
  });

  it('ignora "Não", respostas vazias e perguntas que não geram alerta', () => {
    const alertas = alertasDaAnamnese({
      respostas: [
        resposta({ pergunta: 'Fuma?', resposta: 'NAO' }),
        resposta({ pergunta: 'Está grávida?', resposta: '' }),
        resposta({ pergunta: 'Pratica esportes?', resposta: 'SIM', gera_alerta: false }),
      ],
    });
    expect(alertas).toEqual([]);
  });

  it('em pergunta de texto, alerta quando há resposta escrita', () => {
    const alertas = alertasDaAnamnese({
      respostas: [
        resposta({ pergunta: 'Usa algum medicamento?', tipo: 'TEXTO', resposta: ' Losartana 50mg ' }),
        resposta({ pergunta: 'Outras observações?', tipo: 'TEXTO', resposta: '   ' }),
      ],
    });
    expect(alertas).toEqual(['Usa algum medicamento: Losartana 50mg']);
  });

  it('sem anamnese não há alertas', () => {
    expect(alertasDaAnamnese(null)).toEqual([]);
  });
});

describe('anamneseDesatualizada', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-01T12:00:00-03:00'));
  });
  afterEach(() => vi.useRealTimers());

  it('vale por 12 meses', () => {
    expect(anamneseDesatualizada({ atualizado_em: '2026-06-01T12:00:00-03:00' })).toBe(false);
    expect(anamneseDesatualizada({ atualizado_em: '2025-12-02T12:00:00-03:00' })).toBe(false);
    expect(anamneseDesatualizada({ atualizado_em: '2025-11-30T12:00:00-03:00' })).toBe(true);
  });
});

describe('limitesDoMes', () => {
  it('devolve o primeiro e o último dia do mês', () => {
    expect(limitesDoMes(new Date(2026, 1, 10))).toEqual({ inicio: '2026-02-01', fim: '2026-02-28' });
    expect(limitesDoMes(new Date(2028, 1, 10))).toEqual({ inicio: '2028-02-01', fim: '2028-02-29' });
    expect(limitesDoMes(new Date(2026, 11, 31))).toEqual({ inicio: '2026-12-01', fim: '2026-12-31' });
  });
});

describe('moeda', () => {
  it('formata em reais e trata valores vazios como zero', () => {
    // O Intl usa espaço não separável entre "R$" e o número
    expect(moeda(1234.5).replace(/\s/g, ' ')).toBe('R$ 1.234,50');
    expect(moeda(Number.NaN).replace(/\s/g, ' ')).toBe('R$ 0,00');
  });
});
