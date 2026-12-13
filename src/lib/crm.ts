// CRM de vendas: tipos e utilitários (migration supabase/migrations/20261124b_crm_vendas.sql).

import { formatarDataISO, formatarTelefoneWhatsApp } from '@/lib/agenda';
import { urlWhatsApp } from '@/lib/demo';
import { dataBR } from '@/lib/formatar';

export const MIGRATION_CRM = 'supabase/migrations/20261124b_crm_vendas.sql';

export type TipoEtapa = 'ABERTA' | 'GANHO' | 'PERDIDO';

export interface EtapaCrm {
  id: string;
  nome: string;
  ordem: number;
  cor: string;
  tipo: TipoEtapa;
  /** Identificador fixo usado pela automação (migration 20261230); o nome pode mudar. */
  chave?: ChaveEtapa | null;
}

export type ChaveEtapa =
  | 'NOVO'
  | 'CONTATO'
  | 'AVALIACAO'
  | 'AVALIADO'
  | 'ORCAMENTO'
  | 'NEGOCIACAO'
  | 'GANHO'
  | 'PERDIDO';

/** Etapa em aberto pela chave; sem a chave (banco ainda sem a migration), pelo nome. */
export function acharEtapaAberta(etapas: EtapaCrm[], chave: ChaveEtapa, nome: RegExp): EtapaCrm | undefined {
  const abertas = [...etapas].sort((a, b) => a.ordem - b.ordem).filter((e) => e.tipo === 'ABERTA');
  return abertas.find((e) => e.chave === chave) ?? abertas.find((e) => nome.test(e.nome));
}

export interface NegociacaoCrm {
  id: string;
  etapa_id: string;
  nome: string;
  telefone?: string | null;
  email?: string | null;
  origem?: string | null;
  campanha?: string | null;
  paciente_id?: string | null;
  orcamento_id?: string | null;
  site_profile_id?: string | null;
  procedimento_interesse?: string | null;
  valor_estimado: number;
  responsavel_id?: string | null;
  proxima_acao?: string | null;
  proxima_acao_em?: string | null;
  motivo_perda?: string | null;
  observacoes?: string | null;
  fechado_em?: string | null;
  criado_por?: string | null;
  criado_em: string;
  atualizado_em: string;
}

export type TipoAtividade =
  | 'NOTA'
  | 'LIGACAO'
  | 'WHATSAPP'
  | 'EMAIL'
  | 'REUNIAO'
  | 'ETAPA'
  | 'AGENDAMENTO'
  | 'SISTEMA';

export interface AtividadeCrm {
  id: string;
  negociacao_id: string;
  tipo: TipoAtividade;
  descricao: string;
  autor?: string | null;
  em: string;
}

export const ROTULO_ATIVIDADE: Record<TipoAtividade, string> = {
  NOTA: 'Anotação',
  LIGACAO: 'Ligação',
  WHATSAPP: 'WhatsApp',
  EMAIL: 'E-mail',
  REUNIAO: 'Atendimento presencial',
  ETAPA: 'Etapa',
  AGENDAMENTO: 'Agendamento',
  SISTEMA: 'Sistema',
};

/** Tipos que a equipe registra à mão no histórico. */
export const ATIVIDADES_MANUAIS: TipoAtividade[] = ['NOTA', 'LIGACAO', 'WHATSAPP', 'EMAIL', 'REUNIAO'];

export const ORIGENS_LEAD = [
  'Indicação',
  'Instagram',
  'Facebook',
  'Google',
  'Site',
  'WhatsApp',
  'Passou na frente',
  'Convênio',
  'Orçamento',
  'Retorno',
  'Campanha',
  'Outro',
];

export const MOTIVOS_PERDA = [
  'Preço',
  'Fechou com outra clínica',
  'Sem retorno / não responde',
  'Sem interesse no momento',
  'Sem condições financeiras',
  'Convênio não cobre',
  'Distância / horário',
  'Outro',
];

export const CORES_ETAPA = [
  '#38bdf8', '#a78bfa', '#facc15', '#fb923c', '#f472b6', '#22c55e', '#94a3b8', '#14b8a6', '#ef4444',
];

/** True quando o erro do Supabase indica que as tabelas do CRM ainda não existem. */
export function faltaMigrationCrm(mensagem: string | null | undefined): boolean {
  if (!mensagem) return false;
  return /crm_(etapas|negociacoes|atividades)/i.test(mensagem) &&
    /does not exist|schema cache|not find|relation/i.test(mensagem);
}

export function hojeISO(): string {
  return formatarDataISO(new Date());
}

/** Próxima ação vencida (data anterior a hoje) numa negociação em aberto. */
export function acaoAtrasada(n: NegociacaoCrm, etapa: EtapaCrm | undefined): boolean {
  return Boolean(etapa?.tipo === 'ABERTA' && n.proxima_acao_em && n.proxima_acao_em < hojeISO());
}

export function acaoHoje(n: NegociacaoCrm, etapa: EtapaCrm | undefined): boolean {
  return Boolean(etapa?.tipo === 'ABERTA' && n.proxima_acao_em === hojeISO());
}

export function linkWhatsApp(telefone: string | null | undefined, mensagem = ''): string | null {
  const numero = formatarTelefoneWhatsApp(telefone || '');
  if (numero.length < 12) return null;
  return urlWhatsApp(numero, mensagem);
}

export { dataBR };

export function momentoBR(iso: string): string {
  return new Date(iso).toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export interface LinhaCsv {
  nome: string;
  telefone: string;
  email: string;
  origem: string;
  procedimento: string;
  valor: number;
}

/**
 * Lê leads colados de uma planilha: uma linha por lead, colunas
 * nome; telefone; e-mail; origem; procedimento; valor (separadas por ; , ou tab).
 * Uma primeira linha de cabeçalho com "nome" é ignorada.
 */
export function lerCsvLeads(texto: string): LinhaCsv[] {
  const linhas = texto.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (linhas.length === 0) return [];
  const sep = linhas[0].includes('\t') ? '\t' : linhas[0].includes(';') ? ';' : ',';
  const corpo = /^"?nome"?\s*[;,\t]/i.test(linhas[0]) || /^nome$/i.test(linhas[0]) ? linhas.slice(1) : linhas;
  return corpo
    .map((l) => l.split(sep).map((c) => c.trim().replace(/^"|"$/g, '')))
    .filter((c) => c[0])
    .map(([nome, telefone = '', email = '', origem = '', procedimento = '', valor = '']) => {
      const v = Number(valor.replace(/[^\d,.-]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'));
      return {
        nome,
        telefone,
        email,
        origem,
        procedimento,
        valor: Number.isFinite(v) ? v : 0,
      };
    });
}
