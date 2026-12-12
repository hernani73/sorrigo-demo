import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { assinarAvisos, avisar, confirmar, estadoAvisos, fecharAviso } from './avisos';

describe('avisos', () => {
  let cancelar: () => void;
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('window', { confirm: vi.fn(() => true) });
    cancelar = assinarAvisos(() => {});
  });
  afterEach(() => {
    cancelar();
    estadoAvisos().avisos.forEach((a) => fecharAviso(a.id));
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('mostra o aviso com o tipo certo e some sozinho', () => {
    avisar.erro('Falhou');
    const [aviso] = estadoAvisos().avisos;
    expect(aviso).toMatchObject({ tipo: 'erro', mensagem: 'Falhou' });
    vi.advanceTimersByTime(8000);
    expect(estadoAvisos().avisos).toHaveLength(0);
  });

  it('guarda no máximo 4 avisos na tela', () => {
    for (let i = 0; i < 6; i++) avisar.info(`Aviso ${i}`);
    const mensagens = estadoAvisos().avisos.map((a) => a.mensagem);
    expect(mensagens).toEqual(['Aviso 2', 'Aviso 3', 'Aviso 4', 'Aviso 5']);
  });

  it('confirmar devolve a resposta do usuário e atende um pedido por vez', async () => {
    const primeiro = confirmar('Excluir A?', { perigo: true });
    const segundo = confirmar('Excluir B?');
    expect(estadoAvisos().confirmacao).toMatchObject({ mensagem: 'Excluir A?', perigo: true });

    estadoAvisos().confirmacao!.responder(true);
    await expect(primeiro).resolves.toBe(true);
    expect(estadoAvisos().confirmacao).toMatchObject({ mensagem: 'Excluir B?', perigo: false });

    estadoAvisos().confirmacao!.responder(false);
    await expect(segundo).resolves.toBe(false);
    expect(estadoAvisos().confirmacao).toBeNull();
  });

  it('sem a central na tela, usa o confirm do navegador', async () => {
    cancelar();
    await expect(confirmar('Seguir?')).resolves.toBe(true);
    expect(window.confirm).toHaveBeenCalledWith('Seguir?');
    cancelar = assinarAvisos(() => {});
  });
});
