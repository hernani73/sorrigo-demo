import { describe, expect, it } from 'vitest';
import { MENSAGEM_MAX, validarMensagem } from './ajuda';

describe('validarMensagem', () => {
  it('aceita e apara a mensagem', () => {
    expect(validarMensagem('Dúvida', '  Como marco a consulta?  ')).toEqual({ tipo: 'Dúvida', mensagem: 'Como marco a consulta?' });
  });
  it('recusa tipo desconhecido, texto curto e texto longo', () => {
    expect(validarMensagem('Spam', 'uma mensagem qualquer')).toHaveProperty('erro');
    expect(validarMensagem('Crítica', 'oi')).toHaveProperty('erro');
    expect(validarMensagem('Crítica', 'a'.repeat(MENSAGEM_MAX + 1))).toHaveProperty('erro');
  });
});
