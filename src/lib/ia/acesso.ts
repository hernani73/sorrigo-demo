import 'server-only';
import type { SupabaseClient, User } from '@supabase/supabase-js';
import { podeVerClinico, usuarioDaEquipe } from '@/lib/equipe';
import { ErroIA } from './gemini-servico';

export type NivelIA = 'clinico' | 'equipe';

export interface Autorizado {
  user: User;
  clinicaId: string;
}

export class ErroAcesso extends Error {
  constructor(
    mensagem: string,
    public readonly status: 401 | 403 | 404
  ) {
    super(mensagem);
  }
}

/**
 * Quem pode o quê:
 *  - 'clinico': admin e dentista (anamnese, alertas, evolução, extração de avaliação);
 *  - 'equipe': admin, dentista e recepção (mensagens e explicação de orçamento).
 * Também garante que o registro é da clínica do usuário (as rotas usam service_role).
 */
export async function autorizar(
  supabase: SupabaseClient,
  request: Request,
  nivel: NivelIA,
  clinicaDoRegistro: () => Promise<string | null>
): Promise<Autorizado> {
  const acesso = await usuarioDaEquipe(supabase, request);
  if ('erro' in acesso) throw new ErroAcesso(acesso.erro, acesso.status);

  const clinicaId = await clinicaDoRegistro();
  if (!clinicaId) throw new ErroAcesso('registro não encontrado', 404);

  const { data: membro } = await supabase.rpc('is_membro', { _user_id: acesso.user.id, _clinica_id: clinicaId });
  if (!membro) throw new ErroAcesso('registro de outra clínica', 403);

  if (nivel === 'clinico' && !(await podeVerClinico(supabase, acesso.user.id, clinicaId))) {
    throw new ErroAcesso('seu papel não acessa dados clínicos', 403);
  }
  return { user: acesso.user, clinicaId };
}

export { ErroIA };
