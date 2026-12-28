import { LINK_AVALIACAO_DEMO, MODO_DEMO } from '@/lib/demo';
// Páginas abertas ao paciente, sem login: confirmação de consulta e orçamento.
// Elas não passam pelo protetor de acesso nem mostram o menu do gerenciador.
const PREFIXOS_PUBLICOS = ['/confirmar/', '/orcamento/'];
// Termos, privacidade, status e recuperação de senha abrem sem a sessão normal do gerenciador.
const PAGINAS_PUBLICAS = ['/termos', '/privacidade', '/status', '/recuperar-senha', '/redefinir-senha'];

export function ehRotaPublica(pathname: string | null | undefined): boolean {
  if (!pathname) return false;
  return PAGINAS_PUBLICAS.includes(pathname) || PREFIXOS_PUBLICOS.some((p) => pathname.startsWith(p));
}

export const NOME_CLINICA = process.env.NEXT_PUBLIC_CLINICA_NOME || 'SorriGo';

/**
 * Link para o paciente avaliar a clínica no Google (Perfil da Empresa).
 * Vazio = o botão "Avaliação" da agenda não aparece.
 */
export const LINK_AVALIACAO_GOOGLE = MODO_DEMO
  ? LINK_AVALIACAO_DEMO
  : process.env.NEXT_PUBLIC_GOOGLE_AVALIACAO_URL?.trim() || '';

export const TOKEN_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Endereço público do gerenciador, para montar links enviados ao paciente.
 * No navegador usa o próprio endereço; no servidor, APP_URL ou o domínio da Vercel.
 */
export function urlBase(): string {
  if (typeof window !== 'undefined') return window.location.origin;
  const configurado = limparUrl(process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL);
  if (configurado) return configurado;
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) {
    return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  }
  return 'http://localhost:3000';
}

/**
 * Limpa um endereço vindo das variáveis da Vercel: tira espaços, quebras de linha,
 * aspas e caracteres invisíveis, a barra final e o caminho; põe https:// se faltar.
 * Devolve null se não sobrar um endereço válido.
 */
export function limparUrl(valor: string | undefined | null): string | null {
  if (!valor) return null;
  let v = valor
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/[\s\u00A0"'\u201C\u201D\u2018\u2019]/g, '');
  if (!v) return null;
  if (!/^https?:\/\//i.test(v)) v = `https://${v}`;
  try {
    const url = new URL(v);
    // Exige um domínio de verdade (com ponto) ou localhost.
    if (!/^[a-z0-9.-]+$/i.test(url.hostname)) return null;
    if (!url.hostname.includes('.') && url.hostname !== 'localhost') return null;
    return url.origin;
  } catch {
    return null;
  }
}

export function linkConfirmacao(token: string): string {
  return `${urlBase()}/confirmar/${token}`;
}

export function linkOrcamento(token: string): string {
  return `${urlBase()}/orcamento/${token}`;
}
