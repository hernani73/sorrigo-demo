// Textos e constantes legais (Termos de Uso e Política de Privacidade).
// Ao mudar o conteúdo das páginas /termos ou /privacidade, mude também VERSAO_TERMOS:
// é essa versão que fica gravada no aceite da clínica e na ciência do paciente.
export const VERSAO_TERMOS = '2026-12-15';

/**
 * Quem oferece o SorriGo (pessoa física, sem CNPJ). O Decreto nº 7.962/2013, art. 2º, pede
 * nome, CPF e endereços físico e eletrônico em local de destaque; a LGPD, a identificação
 * do controlador e o contato.
 */
export const RESPONSAVEL_SORRIGO = 'Hernani Godinho de Souza';
export const CPF_RESPONSAVEL = '149.740.388-00';
export const ENDERECO_SORRIGO =
  'Rua Benedito Wenceslau Mendes, 192, Jardim Nova Manchester, Sorocaba/SP, CEP 18052-000';

/** Canal do encarregado (Res. CD/ANPD nº 18/2024, art. 11: identidade e contato divulgados). */
export const CONTATO_PRIVACIDADE =
  process.env.NEXT_PUBLIC_PRIVACIDADE_EMAIL?.trim() || 'drhernani@sorrigo.com.br';

export function dataBRDaVersao(versao: string): string {
  const [a, m, d] = versao.split('-');
  return a && m && d ? `${d}/${m}/${a}` : versao;
}
