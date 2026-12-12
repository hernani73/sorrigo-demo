import type { SupabaseClient, User } from '@supabase/supabase-js';
import { nivelDoToken } from './seguranca';

// Acesso do desenvolvedor do sistema (não é um papel de clínica): só o usuário cujo
// id está em DESENVOLVEDOR_USER_ID, variável que existe apenas no servidor.
// Usa o id (e não o e-mail), que ninguém consegue escolher ao criar conta.
// Sem a variável configurada, ninguém entra.
export async function exigirDesenvolvedor(
  supabase: SupabaseClient,
  request: Request,
  idDesenvolvedor: string | undefined = process.env.DESENVOLVEDOR_USER_ID
): Promise<{ user: User } | { erro: string; status: 401 | 403 }> {
  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
  if (!token) return { erro: 'não autenticado', status: 401 };

  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user) return { erro: 'sessão inválida', status: 401 };

  const esperado = idDesenvolvedor?.trim().toLowerCase();
  if (!esperado || data.user.id.toLowerCase() !== esperado) {
    return { erro: 'acesso restrito ao desenvolvedor', status: 403 };
  }
  // O painel abre os dados de todas as clínicas: exige sempre o segundo fator, a partir
  // da migração 20261229 (antes dela ninguém tem como cadastrar o aplicativo pelo app).
  if (nivelDoToken(token) !== 'aal2' && (await segundoFatorAtivo(supabase))) {
    return { erro: 'confirme o código do aplicativo autenticador para abrir o painel', status: 403 };
  }
  return { user: data.user };
}

// Colunas ausentes no PostgREST: a migração 20261229 ainda não foi aplicada.
const COLUNA_AUSENTE = ['42703', 'PGRST204'];

async function segundoFatorAtivo(supabase: SupabaseClient): Promise<boolean> {
  const { error } = await supabase.from('clinicas').select('exige_dois_fatores').limit(1);
  return !(error && COLUNA_AUSENTE.includes(error.code));
}
