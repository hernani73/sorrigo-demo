import { describe, expect, it } from 'vitest';
import { verificar } from './status';

describe('status do sistema', () => {
  it('erro e demora contam como falha, sem expor a mensagem', async () => {
    const s = await verificar(
      [
        { nome: 'ok', para: '', testar: async () => true },
        { nome: 'erro', para: '', testar: async () => { throw new Error('senha do banco'); } },
        { nome: 'lento', para: '', testar: () => new Promise<boolean>(() => {}) },
      ],
      10
    );
    expect(s.itens.map((i) => i.ok)).toEqual([true, false, false]);
    expect(JSON.stringify(s)).not.toContain('senha');
  });
});
