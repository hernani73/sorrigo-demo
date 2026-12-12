import type { SupabaseClient, User } from '@supabase/supabase-js';
import { nivelDoToken } from './seguranca';

// Código do PostgREST para função que não existe (migração 20261229 ainda não aplicada).
const FUNCAO_AUSENTE = 'PGRST202';

// Só usa o gerenciador quem é membro ativo de uma clínica com acesso liberado
// (ativa, atrasada, ou trial dentro do prazo). Pacientes que criam conta no site
// (mesmo banco) ficam de fora; clínica suspensa/cancelada/trial vencido também.
export async function ehEquipe(supabase: SupabaseClient, userId: string): Promise<boolean> {
  const { data, error } = await supabase.rpc('tem_acesso', { _user_id: userId });
  if (error) {
    console.error('Erro ao verificar acesso da equipe', error);
    return false;
  }
  return data === true;
}

// Para rotas de API: valida o token do pedido e exige que o usuário seja da equipe.
// `supabase` deve ser o cliente com service_role do servidor.
export async function usuarioDaEquipe(
  supabase: SupabaseClient,
  request: Request
): Promise<{ user: User } | { erro: string; status: 401 | 403 }> {
  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
  if (!token) return { erro: 'não autenticado', status: 401 };

  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user) return { erro: 'sessão inválida', status: 401 };

  if (!(await ehEquipe(supabase, data.user.id))) {
    return { erro: 'acesso restrito à equipe', status: 403 };
  }
  if (nivelDoToken(token) !== 'aal2' && (await exigeDoisFatores(supabase, data.user.id))) {
    return { erro: 'confirme o código do aplicativo autenticador para continuar', status: 403 };
  }
  return { user: data.user };
}

// Alguma clínica do usuário exige segundo fator? Na dúvida (erro do banco), exige.
async function exigeDoisFatores(supabase: SupabaseClient, userId: string): Promise<boolean> {
  const { data, error } = await supabase.rpc('usuario_exige_dois_fatores', { _user_id: userId });
  if (error) return error.code !== FUNCAO_AUSENTE;
  return data === true;
}

// Admin ou dentista da clínica (dados clínicos: anamnese, exames, prescrições, exportação).
// `supabase` é o cliente com service_role. Antes da migração 20261229 todos tinham acesso.
export async function podeVerClinico(supabase: SupabaseClient, userId: string, clinicaId: string): Promise<boolean> {
  const { data, error } = await supabase.rpc('pode_ver_clinico', { _user_id: userId, _clinica_id: clinicaId });
  if (error) {
    if (error.code === FUNCAO_AUSENTE) {
      const { data: membro } = await supabase.rpc('is_membro', { _user_id: userId, _clinica_id: clinicaId });
      return membro === true;
    }
    console.error('Erro ao conferir o papel', error);
    return false;
  }
  return data === true;
}

// Só valida o token, sem exigir assinatura em dia — usado pela página /assinatura,
// que precisa funcionar mesmo com a clínica suspensa (é lá que o dono paga).
export async function usuarioAutenticado(
  supabase: SupabaseClient,
  request: Request
): Promise<{ user: User } | { erro: string; status: 401 }> {
  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
  if (!token) return { erro: 'não autenticado', status: 401 };

  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user) return { erro: 'sessão inválida', status: 401 };
  return { user: data.user };
}
