// Formatadores e utilitários de data/texto compartilhados. Funções puras, sem dependência de
// navegador ou servidor: servem às telas, às rotas de API e aos e-mails. Antes cada arquivo
// tinha a sua cópia (moeda em 4, dataBR em 7, hojeSaoPaulo em 3...), e as cópias já divergiam.

const DIA_MS = 86_400_000;
const FUSO_CLINICA = 'America/Sao_Paulo';

/** R$ 1.234,56. Valor vazio ou inválido vira R$ 0,00. */
export const moeda = (v: number | string | null | undefined): string =>
  (Number(v) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

/** "2026-12-09" (ou "2026-12-09T10:00:00Z") -> "09/12/2026". Vazio vira ''. Sem conversão de fuso. */
export function dataBR(iso?: string | null): string {
  if (!iso) return '';
  const [a, m, d] = iso.slice(0, 10).split('-');
  return d && m && a ? `${d}/${m}/${a}` : iso;
}

/** Hoje no fuso da clínica, como AAAA-MM-DD. */
export function hojeSaoPaulo(agora = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: FUSO_CLINICA }).format(agora);
}

const utc = (iso: string) => Date.parse(`${iso.slice(0, 10)}T00:00:00Z`);

/** Dias de `hoje` até `iso` (negativo = já passou). */
export function diasAte(iso: string, hoje: string): number {
  return Math.round((utc(iso) - utc(hoje)) / DIA_MS);
}

/** Soma meses a uma data ISO sem pular de mês: 31/01 + 1 mês = 28/02. */
export function somarMeses(iso: string, meses: number): string {
  const [ano, mes, dia] = iso.split('-').map(Number);
  const ultimoDia = new Date(Date.UTC(ano, mes + meses, 0)).getUTCDate();
  return new Date(Date.UTC(ano, mes - 1 + meses, Math.min(dia, ultimoDia))).toISOString().slice(0, 10);
}

/** Dia seguinte (AAAA-MM-DD). */
export function diaSeguinte(iso: string): string {
  const d = new Date(`${iso.slice(0, 10)}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

/** Minúsculas e sem acentos, para comparar e buscar texto. */
export function semAcento(texto: string): string {
  return texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/** Escapa texto para colocar dentro de HTML (e-mails). */
export function escaparHtml(texto: string): string {
  return texto
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
