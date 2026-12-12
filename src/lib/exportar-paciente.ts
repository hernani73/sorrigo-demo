// Exportação dos dados de UM paciente (LGPD art. 18, II e V: acesso e portabilidade).
// Funções puras: a rota de API busca as linhas e este arquivo monta o resultado.

type Linha = Record<string, unknown>;

// Colunas que dão acesso a páginas públicas: não fazem parte dos dados do titular e,
// num arquivo que sai do sistema, serviriam de chave para abrir o orçamento/consulta.
const COLUNAS_DE_ACESSO = ['token', 'confirmacao_token'];

export function limparLinha(linha: Linha): Linha {
  return Object.fromEntries(Object.entries(linha).filter(([coluna]) => !COLUNAS_DE_ACESSO.includes(coluna)));
}

export interface ExportacaoPaciente {
  gerado_em: string;
  versao_formato: 1;
  clinica: { id: string; nome: string | null };
  paciente: Linha;
  /** Tabelas com os registros ligados ao paciente (vazias omitidas). */
  registros: Record<string, Linha[]>;
  observacoes: string[];
}

export function montarExportacao(entrada: {
  geradoEm: Date;
  clinica: { id: string; nome: string | null };
  paciente: Linha;
  tabelas: Record<string, Linha[]>;
}): ExportacaoPaciente {
  const registros: Record<string, Linha[]> = {};
  for (const nome of Object.keys(entrada.tabelas).sort()) {
    const linhas = entrada.tabelas[nome];
    if (linhas.length > 0) registros[nome] = linhas.map(limparLinha);
  }
  return {
    gerado_em: entrada.geradoEm.toISOString(),
    versao_formato: 1,
    clinica: entrada.clinica,
    paciente: limparLinha(entrada.paciente),
    registros,
    observacoes: [
      'Cópia dos dados do paciente guardados no SorriGo, em formato estruturado (JSON).',
      'Fotos, radiografias e exames são arquivos: os endereços (imagem_url, foto_url) apontam para o armazenamento privado e só abrem para a equipe da clínica.',
      'A clínica é a controladora dos dados; pedidos do titular (LGPD, art. 18) são atendidos por ela.',
    ],
  };
}
