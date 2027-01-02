import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { NOME_CLINICA } from '@/lib/publico';
import { ehClinicaPrincipal } from '@/lib/remetente';

export interface ClinicaExibida {
  /** Nome mostrado ao paciente. */
  nome: string;
  principal: boolean;
  /** Link para o paciente avaliar a clínica no Google (vazio = não configurado). */
  linkAvaliacao: string;
}

/** A clínica principal usa o nome configurado; as demais, o nome cadastrado. */
export async function clinicaExibida(supabase: SupabaseClient, clinicaId: string): Promise<ClinicaExibida> {
  if (ehClinicaPrincipal(clinicaId, process.env.CLINICA_PRINCIPAL_ID)) {
    return { nome: NOME_CLINICA, principal: true, linkAvaliacao: await linkAvaliacao(supabase, clinicaId) };
  }
  const { data } = await supabase.from('clinicas').select('nome').eq('id', clinicaId).maybeSingle();
  return { nome: data?.nome?.trim() || 'SorriGo', principal: false, linkAvaliacao: await linkAvaliacao(supabase, clinicaId) };
}

/** Antes da migration 20270108 a coluna não existe: a consulta falha e o link fica vazio. */
async function linkAvaliacao(supabase: SupabaseClient, clinicaId: string): Promise<string> {
  const { data, error } = await supabase.from('clinicas').select('link_avaliacao_google').eq('id', clinicaId).maybeSingle();
  if (error) return '';
  return String((data as { link_avaliacao_google?: string | null } | null)?.link_avaliacao_google ?? '').trim();
}
