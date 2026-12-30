// Unidade de medida no singular ou plural conforme a quantidade ("1 caixa", "7 caixas").

const INVARIAVEIS = new Set(['un', 'cx', 'pct', 'ml', 'g', 'kg', 'mg', 'l', 'cm', 'mm', 'm']);

/** Plural de uma unidade digitada em português (abreviações como "cx", "ml" não mudam). */
export function pluralizarUnidade(unidade: string): string {
  const u = unidade.trim();
  const baixo = u.toLowerCase();
  if (!u || INVARIAVEIS.has(baixo) || baixo.endsWith('s') || baixo.includes(' ') || baixo.includes('.')) return u;
  if (/[rz]$/.test(baixo)) return `${u}es`;
  if (/m$/.test(baixo)) return `${u.slice(0, -1)}ns`;
  if (/al$/.test(baixo)) return `${u.slice(0, -2)}ais`;
  return `${u}s`;
}

/** Singular só até 1 (inclusive frações, como "0,5 caixa"); zero e maiores que 1 vão para o plural. */
export function unidadeDaQuantidade(quantidade: number, unidade: string): string {
  const q = Math.abs(Number(quantidade));
  return q > 0 && q <= 1 ? unidade : pluralizarUnidade(unidade);
}
