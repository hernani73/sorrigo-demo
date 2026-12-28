import { describe, expect, it } from 'vitest';
import { INSTRUCAO_RECEPCAO, diretrizTom, promptMensagem, promptOrcamento } from './prompts';

const TONS = ['acolhedor', 'formal', 'descontraido'] as const;
const DADOS = 'Paciente: Maria\nData: 20/12/2026';

describe('prompts de mensagem ao paciente', () => {
  it('cada tom gera um pedido diferente e descreve como escrever', () => {
    for (const tipo of ['confirmacao', 'retorno'] as const) {
      const pedidos = TONS.map((t) => promptMensagem(tipo, DADOS, t));
      expect(new Set(pedidos).size).toBe(3);
    }
    expect(new Set(TONS.map((t) => promptOrcamento(DADOS, t))).size).toBe(3);
    expect(promptMensagem('confirmacao', DADOS, 'formal')).toMatch(/Prezado\(a\)/);
    expect(promptMensagem('confirmacao', DADOS, 'formal')).toMatch(/Sem emojis/);
    expect(promptMensagem('confirmacao', DADOS, 'descontraido')).toMatch(/Oi, \[primeiro nome\]/);
    expect(promptMensagem('confirmacao', DADOS, 'acolhedor')).toMatch(/cuidado/);
  });

  it('pede tamanho de mensagem completa, não "curta"', () => {
    expect(promptMensagem('confirmacao', DADOS, 'acolhedor')).not.toMatch(/curta/i);
    expect(promptMensagem('retorno', DADOS, 'acolhedor')).toMatch(/\d+ a \d+ linhas/);
    expect(promptOrcamento(DADOS, 'acolhedor')).toMatch(/8 a 14 linhas/);
  });

  it('a instrução de sistema não fixa um tom para todos', () => {
    expect(INSTRUCAO_RECEPCAO).not.toMatch(/tom acolhedor/i);
    expect(INSTRUCAO_RECEPCAO).not.toMatch(/máximo 2 emojis/i);
  });

  it('tom desconhecido cai no acolhedor', () => {
    expect(diretrizTom('qualquer')).toBe(diretrizTom('acolhedor'));
  });
});
