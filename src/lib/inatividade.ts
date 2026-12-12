import { horasInatividade, MINUTOS_AVISO_INATIVIDADE } from '@/lib/seguranca';

// Saída automática por inatividade. A última atividade fica no localStorage para valer
// entre abas: mexer em uma aba mantém as outras abertas, e reabrir o navegador depois
// do prazo pede login de novo.
const CHAVE = 'sorrigo:ultima-atividade';
/** 0 = saída por inatividade desligada. */
export const LIMITE_MS = horasInatividade() * 60 * 60 * 1000;
export const AVISO_MS = MINUTOS_AVISO_INATIVIDADE * 60 * 1000;

export type SituacaoInatividade = { tipo: 'ativo' } | { tipo: 'aviso'; segundos: number } | { tipo: 'sair' };

/** O que fazer, dado o momento da última atividade. Sem registro, conta como ativo. */
export function situacaoInatividade(ultima: number | null, agora: number, limiteMs = LIMITE_MS): SituacaoInatividade {
  if (limiteMs <= 0 || ultima === null || !Number.isFinite(ultima)) return { tipo: 'ativo' };
  const parado = agora - ultima;
  if (parado >= limiteMs) return { tipo: 'sair' };
  if (parado >= limiteMs - AVISO_MS) return { tipo: 'aviso', segundos: Math.ceil((limiteMs - parado) / 1000) };
  return { tipo: 'ativo' };
}

export function lerUltimaAtividade(): number | null {
  try {
    const v = localStorage.getItem(CHAVE);
    return v ? Number(v) : null;
  } catch {
    return null;
  }
}

export function marcarAtividade(agora = Date.now()): void {
  try {
    localStorage.setItem(CHAVE, String(agora));
  } catch {
    // modo privado sem localStorage: a saída por inatividade vale só nesta aba
  }
}

export function limparAtividade(): void {
  try {
    localStorage.removeItem(CHAVE);
  } catch {
    // idem
  }
}
