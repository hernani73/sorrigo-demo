// Textos e constantes legais (Termos de Uso e Política de Privacidade).
// Ao mudar o conteúdo das páginas /termos ou /privacidade, mude também VERSAO_TERMOS:
// é essa versão que fica gravada no aceite da clínica e na ciência do paciente.
export const VERSAO_TERMOS = '2026-12-09';

/** Canal do encarregado (Res. CD/ANPD nº 18/2024, art. 11: identidade e contato divulgados). */
export const CONTATO_PRIVACIDADE = process.env.NEXT_PUBLIC_PRIVACIDADE_EMAIL?.trim() || '';

/** Nome do responsável pelo SorriGo, quando configurado. */
export const RESPONSAVEL_SORRIGO = process.env.NEXT_PUBLIC_RESPONSAVEL_SORRIGO?.trim() || '';

export function dataBRDaVersao(versao: string): string {
  const [a, m, d] = versao.split('-');
  return a && m && d ? `${d}/${m}/${a}` : versao;
}
