import { supabase } from '@/lib/supabase';

// Segundo fator (TOTP, aplicativo autenticador como Google Authenticator, Microsoft
// Authenticator ou 1Password) pelo MFA do Supabase Auth.
//   'ok'        — a sessão já confirmou o código (aal2), ou a clínica não exige.
//   'verificar' — o usuário tem o aplicativo cadastrado e precisa digitar o código.
//   'cadastrar' — o usuário ainda não cadastrou o aplicativo.
// O banco confere a mesma coisa (migração 20261229): sem o código, as tabelas voltam vazias.
export type EstadoDoisFatores = 'ok' | 'verificar' | 'cadastrar';

export const ROTA_VERIFICACAO = '/verificacao';

/**
 * A clínica do usuário exige o segundo fator? Sem a coluna (migração 20261229 ainda não
 * aplicada), não exige: assim o app pode ir para produção antes da migração sem mudar nada
 * para a equipe, e o segundo fator passa a valer junto com a regra do banco.
 */
async function clinicaExige(): Promise<boolean> {
  const { data } = await supabase.from('clinicas').select('*').order('criado_em').limit(1).maybeSingle();
  const valor = (data as { exige_dois_fatores?: unknown } | null)?.exige_dois_fatores;
  return valor === true;
}

export async function estadoDoisFatores(): Promise<EstadoDoisFatores> {
  const { data, error } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (error || !data) return 'verificar';
  if (data.currentLevel === 'aal2') return 'ok';
  if (!(await clinicaExige())) return 'ok';
  return data.nextLevel === 'aal2' ? 'verificar' : 'cadastrar';
}

/** Aplicativo já confirmado do usuário (o primeiro TOTP verificado), se houver. */
export async function fatorVerificado(): Promise<string | null> {
  const { data } = await supabase.auth.mfa.listFactors();
  return data?.totp.find((f) => f.status === 'verified')?.id ?? null;
}

/**
 * Começa o cadastro do aplicativo: apaga tentativas que não chegaram ao fim e devolve
 * o QR code e o segredo (para digitar à mão).
 */
export async function iniciarCadastro(): Promise<{ fatorId: string; qrCode: string; segredo: string }> {
  const { data: fatores } = await supabase.auth.mfa.listFactors();
  for (const f of fatores?.all ?? []) {
    if (f.status !== 'verified') await supabase.auth.mfa.unenroll({ factorId: f.id });
  }
  const { data, error } = await supabase.auth.mfa.enroll({
    factorType: 'totp',
    friendlyName: `SorriGo ${new Date().toISOString().slice(0, 16)}`,
    issuer: 'SorriGo',
  });
  if (error || !data) throw new Error(error?.message ?? 'não foi possível iniciar o cadastro');
  return { fatorId: data.id, qrCode: data.totp.qr_code, segredo: data.totp.secret };
}

/** Confere o código de 6 dígitos; dá certo, a sessão passa a aal2. */
export async function confirmarCodigo(fatorId: string, codigo: string): Promise<void> {
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: fatorId, code: codigo.replace(/\s/g, '') });
  if (error) throw new Error('Código incorreto ou vencido. Confira o relógio do celular e tente de novo.');
}
