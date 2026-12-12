import { describe, expect, it, vi } from 'vitest';

const limpezas: (() => void)[] = [];
vi.mock('@/lib/supabase', () => ({ aoTrocarDeUsuario: (f: () => void) => limpezas.push(f) }));

const { alterarConsulta, anteciparConsulta, buscarConsulta, invalidarConsulta, lerConsulta } = await import('./cacheConsultas');

describe('cacheConsultas', () => {
  it('várias telas pedindo ao mesmo tempo geram uma busca só', async () => {
    const buscar = vi.fn(async () => ['a']);
    await Promise.all([buscarConsulta('x', buscar), buscarConsulta('x', buscar), buscarConsulta('x', buscar)]);
    expect(buscar).toHaveBeenCalledTimes(1);
  });

  it('busca terminada depois da troca de usuário não grava dado antigo', async () => {
    let soltar!: (v: string[]) => void;
    const lenta = () => new Promise<string[]>((r) => (soltar = r));
    const p = buscarConsulta('y', lenta);
    limpezas.forEach((f) => f());
    soltar(['do usuário anterior']);
    await p;
    const nova = vi.fn(async () => ['do usuário novo']);
    await buscarConsulta('y', nova);
    expect(nova).toHaveBeenCalledTimes(1);
  });

  it('antecipar não busca de novo um dado ainda fresco', async () => {
    const buscar = vi.fn(async () => [1]);
    anteciparConsulta('z', buscar);
    await buscarConsulta('z', buscar);
    anteciparConsulta('z', buscar);
    expect(buscar).toHaveBeenCalledTimes(1);
  });

  it('invalidar faz o próximo antecipar buscar de novo', async () => {
    const buscar = vi.fn(async () => [1]);
    await buscarConsulta('agenda:2026-12-10', buscar);
    invalidarConsulta('agenda:');
    anteciparConsulta('agenda:2026-12-10', buscar);
    await Promise.resolve();
    expect(buscar).toHaveBeenCalledTimes(2);
  });

  it('alterar troca o dado na hora; a próxima busca manda', async () => {
    await buscarConsulta('w', async () => ['a', 'b']);
    alterarConsulta<string[]>('w', (l) => (l ?? []).filter((x) => x !== 'a'));
    expect(lerConsulta<string[]>('w').dados).toEqual(['b']);
    invalidarConsulta('w');
    await buscarConsulta('w', async () => ['a', 'b', 'c']);
    expect(lerConsulta<string[]>('w').dados).toEqual(['a', 'b', 'c']);
  });

  it('erro na busca mantém o último dado bom e informa o erro', async () => {
    await buscarConsulta('v', async () => ['ok']);
    invalidarConsulta('v');
    await buscarConsulta('v', async () => {
      throw new Error('sem rede');
    });
    expect(lerConsulta('v')).toMatchObject({ dados: ['ok'], erro: 'sem rede', carregando: false });
  });
});
