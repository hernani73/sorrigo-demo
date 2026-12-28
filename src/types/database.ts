import type { DetalhesProcedimento } from '@/lib/detalhesClinicos';

export type StatusOdontograma = 'PLANEJADO' | 'REALIZADO' | 'OBSERVADO';

export interface OdontogramaRegistro {
  id: string;
  paciente_id: string;
  /** Vazio nos procedimentos de boca toda (profilaxia, flúor, clareamento...). */
  numero_dente: number | null;
  face: string;
  procedimento: string;
  status: StatusOdontograma;
  valor: number;
  profissional_id?: string | null;
  realizado_em?: string | null;
  created_at?: string;
  criado_em?: string;
  /** Dados técnicos (Endodontia/Implantodontia). Ausente se a migration não rodou. */
  detalhes?: DetalhesProcedimento | null;
}

export interface Paciente {
  id: string;
  nome: string;
  cpf: string;
  telefone: string;
  endereco?: string;
  numero?: string | null;
  complemento?: string | null;
  bairro?: string | null;
  cidade?: string | null;
  uf?: string | null;
  rg?: string | null;
  cep?: string | null;
  responsavel_nome?: string | null;
  responsavel_rg?: string | null;
  responsavel_cpf?: string | null;
  profissao?: string;
  data_nascimento: string;
  sexo?: 'Feminino' | 'Masculino' | null;
  alergias?: string;
  foto_url?: string;
  email?: string | null;
  convenio?: string | null;
  convenio_id?: string | null;
  criado_em?: string;
  denticao_overrides?: Record<string, 'PERMANENTE' | 'DECIDUA'>;
  /** Preenchido quando o paciente foi arquivado (o prontuário continua guardado). */
  arquivado_em?: string | null;
  arquivado_por?: string | null;
  motivo_arquivamento?: string | null;
  /** Ciência do Aviso de Privacidade (LGPD): quando e qual versão. */
  aviso_privacidade_em?: string | null;
  aviso_privacidade_versao?: string | null;
}

export interface Agendamento {
  id: string;
  paciente_id: string;
  data_consulta: string;
  hora_inicio: string;
  duracao_minutos: number;
  procedimento?: string;
  dentista?: string;
  status: 'AGENDADO' | 'CONFIRMADO' | 'EM_ATENDIMENTO' | 'CONCLUIDO' | 'FALTOU';
  observacoes?: string;
  pacientes?: {
    id: string;
    nome: string;
    telefone?: string;
    foto_url?: string;
    alergias?: string;
  };
}

export interface FinanceiroLancamento {
  id: string;
  paciente_id?: string | null;
  tipo: 'RECEITA' | 'DESPESA';
  categoria: string;
  descricao: string;
  valor: number;
  forma_pagamento: string;
  status: 'PAGO' | 'PENDENTE';
  data_vencimento: string;
  criado_em?: string;
  pacientes?: {
    nome: string;
  } | null;
}

export interface ExameIdoc {
  id: string;
  paciente_id: string;
  titulo: string;
  tipo: 'PANORAMICA' | 'PERIAPICAL' | 'TOMOGRAFIA' | 'DOCUMENTACAO';
  dente_relacionado?: number;
  url_idoc?: string;
  imagem_url?: string;
  data_exame: string;
  pacientes?: {
    nome: string;
  } | null;
}
