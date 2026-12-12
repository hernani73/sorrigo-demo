import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { hojeSaoPaulo } from '@/lib/formatar';

// Leitura de um orçamento para a página pública (/orcamento/<token>) e o e-mail.

export interface OrcamentoPublico {
  id: string;
  clinica_id: string;
  numero: number;
  status: string;
  tipo: string;
  itens: { procedimento: string; dente?: number | null; face?: string | null; valor: number }[];
  subtotal: number;
  desconto: number;
  total: number;
  entrada: number;
  parcelas: number;
  forma_pagamento: string | null;
  validade: string | null;
  observacoes: string | null;
  criado_em: string;
  aprovado_em: string | null;
  aprovado_pelo_paciente: boolean;
  token: string;
  assinatura_paciente: string | null;
  assinado_em: string | null;
  paciente: { nome: string; email: string | null; cpf: string | null } | null;
  profissional: { nome: string; nome_completo: string | null; cro: string | null } | null;
  convenio: { nome: string } | null;
}

const CAMPOS = `id, clinica_id, numero, status, tipo, itens, subtotal, desconto, total, entrada, parcelas,
  forma_pagamento, validade, observacoes, criado_em, aprovado_em, aprovado_pelo_paciente, token, assinatura_paciente, assinado_em,
  paciente:pacientes ( nome, email, cpf ),
  profissional:profissionais ( nome, nome_completo, cro ),
  convenio:convenios ( nome )`;

function umSo<T>(v: T | T[] | null | undefined): T | null {
  return Array.isArray(v) ? (v[0] ?? null) : (v ?? null);
}

export async function lerOrcamento(
  supabase: SupabaseClient,
  filtro: { token: string } | { id: string }
): Promise<OrcamentoPublico | null> {
  const consulta = supabase.from('orcamentos').select(CAMPOS);
  const { data } = await ('token' in filtro
    ? consulta.eq('token', filtro.token)
    : consulta.eq('id', filtro.id)
  ).maybeSingle();
  if (!data) return null;
  const d = data as unknown as OrcamentoPublico & {
    paciente: unknown;
    profissional: unknown;
    convenio: unknown;
  };
  return {
    ...d,
    paciente: umSo(d.paciente as OrcamentoPublico['paciente']),
    profissional: umSo(d.profissional as OrcamentoPublico['profissional']),
    convenio: umSo(d.convenio as OrcamentoPublico['convenio']),
  };
}

/** O paciente pode aprovar pelo link enquanto não aprovado/recusado e dentro da validade. */
export function podeAprovar(o: Pick<OrcamentoPublico, 'status' | 'validade'>): boolean {
  if (o.status !== 'RASCUNHO' && o.status !== 'ENVIADO') return false;
  return !o.validade || o.validade >= hojeSaoPaulo();
}
