'use client';

import type { CanalAutorizacao } from '@/lib/autorizacoes';
import { useConsulta } from '@/lib/cacheConsultas';
import { supabase } from '@/lib/supabase';

// Tipos e leitura dos cadastros administrativos (migration 20261122_gestao_clinica).

export interface Profissional {
  id: string;
  nome: string;
  nome_completo?: string | null;
  cro?: string | null;
  especialidade?: string | null;
  telefone?: string | null;
  email?: string | null;
  cpf?: string | null;
  rg?: string | null;
  endereco?: string | null;
  numero?: string | null;
  complemento?: string | null;
  bairro?: string | null;
  cep?: string | null;
  sexo?: 'Feminino' | 'Masculino' | null;
  data_nascimento?: string | null;
  cidade?: string | null;
  uf?: string | null;
  cor: string;
  percentual_comissao: number;
  padrao: boolean;
  ativo: boolean;
}

export interface Convenio {
  id: string;
  nome: string;
  registro_ans?: string | null;
  telefone?: string | null;
  email?: string | null;
  desconto_percentual: number;
  prazo_recebimento_dias?: number | null;
  observacoes?: string | null;
  ativo: boolean;
  // Preparo para integração TISS futura (sem credenciais ainda).
  tiss_codigo_operadora?: string | null;
  tiss_webservice_url?: string | null;
  // Regras de autorização (ver src/lib/autorizacoes.ts).
  autorizacao_canal?: CanalAutorizacao | null;
  autorizacao_url?: string | null;
  autorizacao_prazo_dias_uteis?: number | null;
  autorizacao_prazo_complexo_dias_uteis?: number | null;
  autorizacao_urgencia_dispensa?: boolean;
  autorizacao_urgencia_prazo_dias_uteis?: number | null;
  autorizacao_pericia_inicial?: boolean;
  autorizacao_pericia_final?: boolean;
  autorizacao_documentos?: string | null;
  autorizacao_instrucoes?: string | null;
}

/** Profissionais e convênios cadastrados (ativos e inativos). */
function useTabela<T>(tabela: string, ordem: string) {
  // Compartilhado entre telas e componentes (src/lib/cacheConsultas.ts): uma busca só,
  // e ao trocar de tela a lista aparece na hora enquanto é atualizada em segundo plano.
  const { dados, carregando, erro, recarregar } = useConsulta<T[]>(`tabela:${tabela}:${ordem}`, async () => {
    const { data, error } = await supabase.from(tabela).select('*').order(ordem, { ascending: true });
    if (error) throw new Error(error.message);
    return (data as T[]) ?? [];
  });
  return { itens: dados ?? SEM_ITENS, carregando, erro, recarregar };
}

// Referência fixa enquanto carrega, para não disparar efeitos a cada render.
const SEM_ITENS: never[] = [];

/** Pausas e fechamentos da agenda (almoço, férias...). Antes da migração 20261215: lista vazia. */
export function usePausasAgenda() {
  const { itens, ...resto } = useTabela<import('@/lib/pausasAgenda').Pausa>('agenda_pausas', 'criado_em');
  return { pausas: itens, ...resto };
}

export function useProfissionais() {
  const { itens, ...resto } = useTabela<Profissional>('profissionais', 'nome');
  return { profissionais: itens, ...resto };
}

export interface Unidade {
  id: string;
  nome: string;
  ativo: boolean;
}

export function useUnidades() {
  const { itens, ...resto } = useTabela<Unidade>('unidades', 'nome');
  return { unidades: itens, ...resto };
}

/** Nomes das unidades ativas da clínica. Clínica nova começa sem nenhuma. */
export function useNomesUnidades(): string[] {
  const { unidades } = useUnidades();
  return unidades.filter((u) => u.ativo).map((u) => u.nome);
}

export function useConvenios() {
  const { itens, ...resto } = useTabela<Convenio>('convenios', 'nome');
  return { convenios: itens, ...resto };
}

/**
 * Prestadores da agenda: profissionais ativos do cadastro da clínica. Clínica
 * nova abre sem nenhum prestador; eles são cadastrados e alterados em Cadastros.
 */
export function usePrestadoresAgenda(): { nome: string; cor: string }[] {
  const { profissionais } = useProfissionais();
  return profissionais.filter((p) => p.ativo).map((p) => ({ nome: p.nome, cor: p.cor }));
}

// ---------------------------------------------------------------- Anamnese

export interface PerguntaAnamnese {
  id: string;
  texto: string;
  tipo: 'SIM_NAO' | 'TEXTO';
  gera_alerta: boolean;
  ordem: number;
  ativo: boolean;
}

export interface RespostaAnamnese {
  pergunta_id: string;
  pergunta: string;
  tipo: 'SIM_NAO' | 'TEXTO';
  gera_alerta: boolean;
  resposta: 'SIM' | 'NAO' | '' | string;
  detalhe?: string;
}

export interface Anamnese {
  id: string;
  paciente_id: string;
  respostas: RespostaAnamnese[];
  observacoes?: string | null;
  atualizado_em: string;
  atualizado_por?: string | null;
}

/** Anamnese com mais de 12 meses é considerada desatualizada. */
export const VALIDADE_ANAMNESE_MESES = 12;

export function anamneseDesatualizada(a: Pick<Anamnese, 'atualizado_em'>): boolean {
  const limite = new Date();
  limite.setMonth(limite.getMonth() - VALIDADE_ANAMNESE_MESES);
  return new Date(a.atualizado_em) < limite;
}

/** Respostas que viram alerta clínico ("Sim" ou texto preenchido em pergunta de alerta). */
export function alertasDaAnamnese(a: Pick<Anamnese, 'respostas'> | null): string[] {
  if (!a) return [];
  return a.respostas
    .filter((r) => {
      if (!r.gera_alerta) return false;
      if (r.tipo === 'TEXTO') return Boolean(r.resposta?.trim());
      return r.resposta === 'SIM';
    })
    .map((r) => {
      const pergunta = r.pergunta.replace(/\?.*$/, '').trim();
      const detalhe = (r.tipo === 'TEXTO' ? r.resposta : r.detalhe)?.trim();
      return detalhe ? `${pergunta}: ${detalhe}` : pergunta;
    });
}

// -------------------------------------------------------------- Orçamentos

export interface ItemOrcamento {
  registro_id?: string | null;
  procedimento: string;
  dente?: number | null;
  face?: string | null;
  valor: number;
}

export type StatusOrcamento = 'RASCUNHO' | 'ENVIADO' | 'APROVADO' | 'RECUSADO';

export interface Orcamento {
  /** Orçamento aprovado já pago por inteiro: não entra no saldo a receber do paciente. */
  quitado_em?: string | null;
  id: string;
  numero: number;
  paciente_id: string;
  profissional_id?: string | null;
  tipo: 'PARTICULAR' | 'CONVENIO';
  convenio_id?: string | null;
  itens: ItemOrcamento[];
  subtotal: number;
  desconto: number;
  total: number;
  entrada: number;
  parcelas: number;
  forma_pagamento?: string | null;
  validade?: string | null;
  observacoes?: string | null;
  status: StatusOrcamento;
  token: string;
  enviado_em?: string | null;
  aprovado_em?: string | null;
  aprovado_pelo_paciente: boolean;
  criado_em: string;
}

export const ROTULO_STATUS_ORCAMENTO: Record<StatusOrcamento, string> = {
  RASCUNHO: 'Rascunho',
  ENVIADO: 'Enviado',
  APROVADO: 'Aprovado',
  RECUSADO: 'Recusado',
};

export const COR_STATUS_ORCAMENTO: Record<StatusOrcamento, string> = {
  RASCUNHO: 'bg-slate-100 text-slate-700 border-slate-300',
  ENVIADO: 'bg-amber-100 text-amber-800 border-amber-300',
  APROVADO: 'bg-emerald-100 text-emerald-800 border-emerald-300',
  RECUSADO: 'bg-rose-100 text-rose-800 border-rose-300',
};

/** Valor de cada parcela, descontada a entrada. */
export function valorParcela(o: Pick<Orcamento, 'total' | 'entrada' | 'parcelas'>): number {
  const restante = Math.max(0, Number(o.total) - Number(o.entrada || 0));
  return restante / Math.max(1, o.parcelas || 1);
}

// ----------------------------------------------------------------- Estoque

export interface EstoqueItem {
  id: string;
  nome: string;
  categoria?: string | null;
  unidade: string;
  quantidade: number;
  quantidade_minima: number;
  custo_unitario?: number | null;
  fornecedor?: string | null;
  fornecedor_id?: string | null;
  validade?: string | null;
  ativo: boolean;
}

export interface EstoqueMovimento {
  id: string;
  item_id: string;
  tipo: 'ENTRADA' | 'SAIDA' | 'AJUSTE';
  quantidade: number;
  motivo?: string | null;
  criado_por?: string | null;
  criado_em: string;
}

// ------------------------------------------------------------- Utilidades

export { moeda } from '@/lib/formatar';

/** Primeiro e último dia (AAAA-MM-DD) do mês de uma data. */
export function limitesDoMes(ref: Date): { inicio: string; fim: string } {
  const ini = new Date(ref.getFullYear(), ref.getMonth(), 1);
  const fim = new Date(ref.getFullYear(), ref.getMonth() + 1, 0);
  const f = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return { inicio: f(ini), fim: f(fim) };
}

/** E-mail do usuário logado (para registrar quem alterou). */
export async function emailUsuarioAtual(): Promise<string | null> {
  const { data } = await supabase.auth.getUser();
  return data.user?.email ?? null;
}

/** Token da sessão, para chamar as rotas /api que exigem a equipe. */
export async function tokenSessao(): Promise<string | null> {
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
}

/** Tratamento do profissional nos documentos: Dra. para o sexo feminino, Dr. nos demais casos. */
export function tratamentoDentista(sexo?: string | null): 'Dr.' | 'Dra.' {
  return sexo === 'Feminino' ? 'Dra.' : 'Dr.';
}
