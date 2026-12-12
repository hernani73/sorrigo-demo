import type { User } from '@supabase/supabase-js';

// Quem o admin cadastrou na aba Equipe entra com senha provisória e é levado a trocá-la.
export const ROTA_NOVA_SENHA = '/nova-senha';

/** A pessoa ainda está com a senha provisória? (marcado em user_metadata.trocar_senha) */
export function precisaTrocarSenha(user: Pick<User, 'user_metadata'> | null | undefined): boolean {
  return user?.user_metadata?.trocar_senha === true;
}
