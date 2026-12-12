// Histórico do prontuário: leitura e descrição das linhas de
// public.prontuario_historico, gravadas por gatilho no banco a cada inclusão,
// alteração ou exclusão em pacientes, odontograma, anamnese e exames.

export type OperacaoHistorico = 'INSERT' | 'UPDATE' | 'DELETE';

export interface EntradaHistorico {
  id: number;
  tabela: string;
  registro_id: string;
  operacao: OperacaoHistorico;
  dados_antes: Record<string, unknown> | null;
  dados_depois: Record<string, unknown> | null;
  usuario_id: string | null;
  usuario_email: string | null;
  em: string;
}

export const ROTULO_TABELA: Record<string, string> = {
  pacientes: 'Dados do paciente',
  odontograma_registros: 'Procedimento',
  anamneses: 'Anamnese',
  exames_idoc: 'Exame',
  orcamentos: 'Orçamento',
  financeiro_lancamentos: 'Lançamento financeiro',
  agendamentos: 'Agendamento',
};

const ROTULO_OPERACAO: Record<OperacaoHistorico, string> = {
  INSERT: 'incluído',
  UPDATE: 'alterado',
  DELETE: 'excluído',
};

// Campos que mudam sozinhos ou não interessam a quem lê o histórico.
const CAMPOS_IGNORADOS = new Set(['id', 'clinica_id', 'paciente_id', 'criado_em', 'atualizado_em']);

const ROTULO_CAMPO: Record<string, string> = {
  nome: 'nome',
  cpf: 'CPF',
  telefone: 'telefone',
  email: 'e-mail',
  endereco: 'endereço',
  data_nascimento: 'nascimento',
  alergias: 'alergias',
  convenio_id: 'convênio',
  foto_url: 'foto',
  arquivado_em: 'arquivamento',
  motivo_arquivamento: 'motivo do arquivamento',
  numero_dente: 'dente',
  face: 'face',
  procedimento: 'procedimento',
  status: 'status',
  valor: 'valor',
  respostas: 'respostas',
  observacoes: 'observações',
  titulo: 'título',
  tipo: 'tipo',
  data_exame: 'data do exame',
};

function igual(a: unknown, b: unknown): boolean {
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}

/** Nomes (em português) dos campos que mudaram numa alteração. */
export function camposAlterados(
  antes: Record<string, unknown> | null,
  depois: Record<string, unknown> | null
): string[] {
  if (!antes || !depois) return [];
  const chaves = new Set([...Object.keys(antes), ...Object.keys(depois)]);
  const mudou: string[] = [];
  for (const chave of chaves) {
    if (CAMPOS_IGNORADOS.has(chave)) continue;
    if (!igual(antes[chave], depois[chave])) mudou.push(ROTULO_CAMPO[chave] ?? chave.replace(/_/g, ' '));
  }
  return mudou.sort((a, b) => a.localeCompare(b, 'pt-BR'));
}

function texto(v: unknown): string {
  return v === null || v === undefined ? '' : String(v).trim();
}

/** Uma linha que diz o que aconteceu, ex.: "Procedimento excluído: Restauração (dente 16)". */
export function resumoEntrada(e: EntradaHistorico): string {
  const linha = e.dados_depois ?? e.dados_antes ?? {};
  const rotulo = ROTULO_TABELA[e.tabela] ?? e.tabela;

  if (e.tabela === 'pacientes' && e.operacao === 'UPDATE') {
    const arquivouAgora = !e.dados_antes?.arquivado_em && Boolean(e.dados_depois?.arquivado_em);
    const reativou = Boolean(e.dados_antes?.arquivado_em) && !e.dados_depois?.arquivado_em;
    if (arquivouAgora) return 'Paciente arquivado';
    if (reativou) return 'Paciente reativado';
  }

  let titulo = `${rotulo} ${ROTULO_OPERACAO[e.operacao]}`;
  if (e.tabela === 'pacientes' && e.operacao === 'INSERT') titulo = 'Paciente cadastrado';
  if (e.tabela === 'anamneses' && e.operacao === 'INSERT') titulo = 'Anamnese preenchida';
  if (e.tabela === 'pacientes' && e.operacao === 'DELETE') titulo = 'Paciente excluído definitivamente';

  let detalhe = '';
  if (e.tabela === 'odontograma_registros') {
    const dente = texto(linha.numero_dente);
    detalhe = `${texto(linha.procedimento)}${dente ? ` (dente ${dente})` : ''}`;
  } else if (e.tabela === 'exames_idoc') {
    detalhe = texto(linha.titulo);
  } else if (e.tabela === 'financeiro_lancamentos') {
    detalhe = texto(linha.descricao);
  } else if (e.tabela === 'orcamentos') {
    detalhe = linha.numero ? `nº ${texto(linha.numero)}` : '';
  }

  return detalhe ? `${titulo}: ${detalhe}` : titulo;
}

/** Valores de um registro para mostrar antes/depois (sem os campos técnicos). */
export function camposVisiveis(dados: Record<string, unknown> | null): [string, string][] {
  if (!dados) return [];
  return Object.entries(dados)
    .filter(([chave, valor]) => !CAMPOS_IGNORADOS.has(chave) && valor !== null && valor !== '')
    .map(([chave, valor]) => [
      ROTULO_CAMPO[chave] ?? chave.replace(/_/g, ' '),
      typeof valor === 'object' ? JSON.stringify(valor) : String(valor),
    ]);
}
