// Regras de acesso que valem no navegador e no servidor (senha, segundo fator, inatividade).

/** Tamanho mínimo da senha de quem cadastra a clínica (antes: 6). */
export const SENHA_MINIMA = 10;

// Senhas comuns que passam na regra de tamanho, mas que aparecem primeiro em ataques.
const SENHAS_COMUNS = new Set([
  '1234567890',
  '0123456789',
  '12345678910',
  'qwertyuiop',
  'senha12345',
  'senha123456',
  'password123',
  'abc1234567',
  'mudar12345',
  'dentista123',
  'odonto12345',
  'clinica123',
  'clinica1234',
]);

/**
 * Motivo pelo qual a senha não serve, ou null se ela serve.
 * Regra: pelo menos SENHA_MINIMA caracteres, com letra e número, sem ser
 * uma senha comum nem conter o e-mail.
 */
export function problemaNaSenha(senha: string, email = ''): string | null {
  if (senha.length < SENHA_MINIMA) return `A senha precisa ter ao menos ${SENHA_MINIMA} caracteres.`;
  if (senha.length > 72) return 'A senha pode ter no máximo 72 caracteres.';
  if (!/[a-zA-Z]/.test(senha) || !/\d/.test(senha)) return 'A senha precisa ter letras e números.';
  const minuscula = senha.toLowerCase();
  if (SENHAS_COMUNS.has(minuscula) || /^(.)\1+$/.test(senha)) return 'Essa senha é muito fácil de adivinhar.';
  const usuario = email.split('@')[0]?.toLowerCase() ?? '';
  if (usuario.length >= 4 && minuscula.includes(usuario)) return 'A senha não pode conter o seu e-mail.';
  return null;
}

/**
 * Horas sem uso até a sessão ser encerrada. Longo de propósito: o dentista usa o sistema
 * o dia todo, e a pausa do almoço não deve pedir login; o computador que fica ligado
 * depois do expediente, sim. Ajuste na Vercel com NEXT_PUBLIC_HORAS_INATIVIDADE
 * (de 1 a 24; 0 desliga).
 */
export const HORAS_INATIVIDADE_PADRAO = 4;

export function horasInatividade(valor: string | undefined = process.env.NEXT_PUBLIC_HORAS_INATIVIDADE): number {
  if (valor === undefined || valor.trim() === '') return HORAS_INATIVIDADE_PADRAO;
  const n = Number(valor.replace(',', '.'));
  if (!Number.isFinite(n) || n < 0) return HORAS_INATIVIDADE_PADRAO;
  if (n === 0) return 0;
  return Math.min(Math.max(n, 1), 24);
}

/** Aviso antes de sair, para quem está lendo sem mexer no mouse. */
export const MINUTOS_AVISO_INATIVIDADE = 5;

/**
 * Nível de autenticação (aal) gravado no token do Supabase: 'aal1' = só senha,
 * 'aal2' = senha + código do aplicativo autenticador.
 * Só lê o conteúdo; quem confere a assinatura do token é o supabase.auth.getUser,
 * que as rotas chamam antes.
 */
export function nivelDoToken(token: string): 'aal1' | 'aal2' | null {
  const partes = token.split('.');
  if (partes.length !== 3) return null;
  try {
    const base64 = partes[1].replace(/-/g, '+').replace(/_/g, '/');
    const json = atob(base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '='));
    const aal = (JSON.parse(json) as { aal?: unknown }).aal;
    return aal === 'aal1' || aal === 'aal2' ? aal : null;
  } catch {
    return null;
  }
}
