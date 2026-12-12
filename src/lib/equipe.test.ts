import { describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { ehEquipe, usuarioDaEquipe } from './equipe';

// Cliente falso do Supabase: só o que usuarioDaEquipe usa (auth.getUser e rpc tem_acesso).
function clienteFalso({
  usuario = { id: 'u1', email: 'recepcao@clinica.com.br' } as { id: string; email: string } | null,
  ehStaff = true,
  exigeDoisFatores = false,
  erroRpc = null as { message: string } | null,
  erroDoisFatores = null as { message: string; code?: string } | null,
} = {}) {
  const getUser = vi.fn(async (token: string) =>
    TOKENS_VALIDOS.includes(token) && usuario
      ? { data: { user: usuario }, error: null }
      : { data: { user: null }, error: { message: 'invalid JWT' } }
  );
  const rpc = vi.fn(async (nome: string) => {
    if (nome === 'usuario_exige_dois_fatores') {
      return { data: erroDoisFatores ? null : exigeDoisFatores, error: erroDoisFatores };
    }
    return { data: erroRpc ? null : ehStaff, error: erroRpc };
  });
  return { cliente: { auth: { getUser }, rpc } as unknown as SupabaseClient, getUser, rpc };
}

// Token no formato JWT com o nível de autenticação (aal) no conteúdo, como o do Supabase.
const tokenCom = (aal: string) =>
  ['cabecalho', Buffer.from(JSON.stringify({ aal })).toString('base64url'), 'assinatura'].join('.');
const TOKEN_AAL1 = tokenCom('aal1');
const TOKEN_AAL2 = tokenCom('aal2');
const TOKENS_VALIDOS = ['token-valido', TOKEN_AAL1, TOKEN_AAL2];

const pedido = (authorization?: string) =>
  new Request('http://localhost/api/teste', {
    headers: authorization ? { authorization } : {},
  });

describe('usuarioDaEquipe (proteção das rotas /api)', () => {
  it('recusa pedido sem token com 401', async () => {
    const { cliente, getUser } = clienteFalso();
    expect(await usuarioDaEquipe(cliente, pedido())).toEqual({ erro: 'não autenticado', status: 401 });
    expect(getUser).not.toHaveBeenCalled();
  });

  it('recusa token inválido ou expirado com 401', async () => {
    const { cliente } = clienteFalso();
    expect(await usuarioDaEquipe(cliente, pedido('Bearer token-falso'))).toEqual({
      erro: 'sessão inválida',
      status: 401,
    });
  });

  it('recusa usuário logado que não é da equipe (ex.: paciente do site) com 403', async () => {
    const { cliente, rpc } = clienteFalso({ ehStaff: false });
    expect(await usuarioDaEquipe(cliente, pedido('Bearer token-valido'))).toEqual({
      erro: 'acesso restrito à equipe',
      status: 403,
    });
    expect(rpc).toHaveBeenCalledWith('tem_acesso', { _user_id: 'u1' });
  });

  it('libera membro da equipe e devolve o usuário', async () => {
    const { cliente, getUser } = clienteFalso();
    const resultado = await usuarioDaEquipe(cliente, pedido('Bearer token-valido'));
    expect(resultado).toEqual({ user: { id: 'u1', email: 'recepcao@clinica.com.br' } });
    expect(getUser).toHaveBeenCalledWith('token-valido');
  });

  it('aceita "bearer" em minúsculas no cabeçalho', async () => {
    const { cliente } = clienteFalso();
    expect(await usuarioDaEquipe(cliente, pedido('bearer token-valido'))).toHaveProperty('user');
  });
});

describe('usuarioDaEquipe (segundo fator)', () => {
  it('recusa sessão sem o código do autenticador quando a clínica exige', async () => {
    const { cliente, rpc } = clienteFalso({ exigeDoisFatores: true });
    expect(await usuarioDaEquipe(cliente, pedido(`Bearer ${TOKEN_AAL1}`))).toMatchObject({ status: 403 });
    expect(rpc).toHaveBeenCalledWith('usuario_exige_dois_fatores', { _user_id: 'u1' });
  });

  it('libera sessão confirmada com o código (aal2) sem consultar a exigência', async () => {
    const { cliente, rpc } = clienteFalso({ exigeDoisFatores: true });
    expect(await usuarioDaEquipe(cliente, pedido(`Bearer ${TOKEN_AAL2}`))).toHaveProperty('user');
    expect(rpc).not.toHaveBeenCalledWith('usuario_exige_dois_fatores', expect.anything());
  });

  it('na dúvida (erro do banco), exige o código', async () => {
    const { cliente } = clienteFalso({ erroDoisFatores: { message: 'timeout' } });
    expect(await usuarioDaEquipe(cliente, pedido(`Bearer ${TOKEN_AAL1}`))).toMatchObject({ status: 403 });
  });

  it('antes da migração (função ausente), não bloqueia', async () => {
    const { cliente } = clienteFalso({ erroDoisFatores: { message: 'não existe', code: 'PGRST202' } });
    expect(await usuarioDaEquipe(cliente, pedido(`Bearer ${TOKEN_AAL1}`))).toHaveProperty('user');
  });
});

describe('ehEquipe', () => {
  it('em caso de erro na verificação, nega o acesso', async () => {
    const erroConsole = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { cliente } = clienteFalso({ erroRpc: { message: 'função não existe' } });
    expect(await ehEquipe(cliente, 'u1')).toBe(false);
    erroConsole.mockRestore();
  });
});
