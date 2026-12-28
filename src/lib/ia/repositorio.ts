import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';

// Leitura dos dados que alimentam os prompts. As rotas usam service_role (passam por cima da RLS),
// então quem chama já conferiu que o usuário é da clínica dona do registro (ver acesso.ts).

export interface PacienteIA {
  id: string;
  clinica_id: string;
  nome: string;
  responsavel_nome: string | null;
  data_nascimento: string | null;
  alergias: string | null;
}

export interface RespostaAnamneseIA {
  pergunta: string;
  tipo?: string;
  gera_alerta?: boolean;
  resposta: string;
  detalhe?: string;
}

export interface AgendamentoIA {
  id: string;
  clinica_id: string;
  paciente_id: string;
  /** A agenda grava a data em `data`; `data_consulta` só existe em registros antigos ou da API. */
  data: string | null;
  data_consulta: string | null;
  hora_inicio: string | null;
  procedimento: string | null;
  dentista: string | null;
  prestador: string | null;
  confirmacao_token: string | null;
}

export async function lerPaciente(supabase: SupabaseClient, pacienteId: string): Promise<PacienteIA | null> {
  const { data } = await supabase
    .from('pacientes')
    .select('id, clinica_id, nome, responsavel_nome, data_nascimento, alergias')
    .eq('id', pacienteId)
    .maybeSingle();
  return (data as PacienteIA | null) ?? null;
}

export async function lerAnamnese(
  supabase: SupabaseClient,
  pacienteId: string
): Promise<{ respostas: RespostaAnamneseIA[]; observacoes: string | null } | null> {
  const { data } = await supabase.from('anamneses').select('respostas, observacoes').eq('paciente_id', pacienteId).maybeSingle();
  if (!data) return null;
  const respostas = Array.isArray(data.respostas) ? (data.respostas as RespostaAnamneseIA[]) : [];
  return { respostas, observacoes: (data.observacoes as string | null) ?? null };
}

export async function lerProcedimentosRecentes(
  supabase: SupabaseClient,
  pacienteId: string,
  limite = 12
): Promise<{ dente: number | null; procedimento: string; status: string }[]> {
  const { data } = await supabase
    .from('odontograma_registros')
    .select('numero_dente, procedimento, status')
    .eq('paciente_id', pacienteId)
    .order('criado_em', { ascending: false })
    .limit(limite);
  return (data ?? []).map((r) => ({
    dente: (r.numero_dente as number | null) ?? null,
    procedimento: r.procedimento as string,
    status: r.status as string,
  }));
}

export async function lerAgendamento(supabase: SupabaseClient, id: string): Promise<AgendamentoIA | null> {
  const { data } = await supabase
    .from('agendamentos')
    .select('id, clinica_id, paciente_id, data, data_consulta, hora_inicio, procedimento, dentista, prestador, confirmacao_token')
    .eq('id', id)
    .maybeSingle();
  return (data as AgendamentoIA | null) ?? null;
}

export async function nomeDaClinica(supabase: SupabaseClient, clinicaId: string): Promise<string> {
  const { data } = await supabase.from('clinicas').select('nome').eq('id', clinicaId).maybeSingle();
  return (data?.nome as string | undefined) ?? 'a clínica';
}

/** Último atendimento concluído do paciente (para o convite de retorno semestral). */
export async function ultimaConsultaConcluida(supabase: SupabaseClient, pacienteId: string): Promise<string | null> {
  const { data } = await supabase
    .from('agendamentos')
    .select('data, data_consulta')
    .eq('paciente_id', pacienteId)
    .eq('status', 'ATENDIDO')
    .order('data', { ascending: false })
    .limit(1)
    .maybeSingle();
  return ((data?.data ?? data?.data_consulta) as string | null | undefined) ?? null;
}
