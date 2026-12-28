import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { ErroIA, type Uso } from './gemini-servico';

// Registro e limite de uso. A tabela ia_usos guarda QUEM usou, QUANDO, QUAL função e QUANTOS tokens,
// nunca o conteúdo enviado ou recebido.

export type FuncaoIA =
  | 'clinico_resumo_anamnese'
  | 'clinico_alertas'
  | 'clinico_evolucao'
  | 'recepcao_mensagem'
  | 'recepcao_orcamento'
  | 'extracao_avaliacao';

export function limitePorMinuto(): number {
  const n = Number(process.env.IA_LIMITE_POR_MINUTO);
  return Number.isInteger(n) && n > 0 ? n : 10;
}

/** Barra o usuário que passou do limite no último minuto. Na dúvida (erro do banco), deixa passar. */
export async function conferirLimite(supabase: SupabaseClient, userId: string): Promise<void> {
  const desde = new Date(Date.now() - 60_000).toISOString();
  const { count, error } = await supabase
    .from('ia_usos')
    .select('id', { count: 'exact', head: true })
    .eq('usuario_id', userId)
    .gte('criado_em', desde);
  if (error) return;
  if ((count ?? 0) >= limitePorMinuto()) {
    throw new ErroIA('limite', 'Muitas solicitações de IA em pouco tempo. Aguarde um minuto.');
  }
}

/** Quantas chamadas ok a clínica pode fazer por dia, quando o desenvolvedor não definiu um limite. */
export const LIMITE_DIARIO_PADRAO = 500;

/**
 * Regras da clínica definidas pelo desenvolvedor: IA ligada e limite das últimas 24 horas.
 * Na dúvida (erro do banco, coluna ainda não criada), deixa passar: o limite por minuto continua valendo.
 */
export async function conferirClinica(supabase: SupabaseClient, clinicaId: string): Promise<void> {
  const { data, error } = await supabase
    .from('clinicas')
    .select('ia_ativa, ia_limite_diario')
    .eq('id', clinicaId)
    .maybeSingle();
  if (error || !data) return;
  if (data.ia_ativa === false) {
    throw new ErroIA('desativada', 'A IA está desativada para esta clínica. Fale com o suporte.');
  }
  const limite = typeof data.ia_limite_diario === 'number' ? data.ia_limite_diario : LIMITE_DIARIO_PADRAO;
  const desde = new Date(Date.now() - 24 * 60 * 60_000).toISOString();
  const { count, error: erroContagem } = await supabase
    .from('ia_usos')
    .select('id', { count: 'exact', head: true })
    .eq('clinica_id', clinicaId)
    .eq('status', 'ok')
    .gte('criado_em', desde);
  if (erroContagem) return;
  if ((count ?? 0) >= limite) {
    throw new ErroIA('limite', 'O limite diário de IA da clínica foi atingido. Tente novamente amanhã.');
  }
}

export async function registrarUso(
  supabase: SupabaseClient,
  dados: { clinicaId: string; usuarioId: string; funcao: FuncaoIA; duracaoMs: number; uso?: Uso; erro?: ErroIA }
): Promise<void> {
  const { error } = await supabase.from('ia_usos').insert({
    clinica_id: dados.clinicaId,
    usuario_id: dados.usuarioId,
    funcao: dados.funcao,
    modelo: dados.uso?.modelo ?? null,
    tokens_entrada: dados.uso?.tokensEntrada ?? 0,
    tokens_saida: dados.uso?.tokensSaida ?? 0,
    tentativas: dados.uso?.tentativas ?? dados.erro?.tentativas ?? 1,
    duracao_ms: Math.round(dados.duracaoMs),
    status: dados.erro ? dados.erro.codigo : 'ok',
  });
  // Só o código do erro vai para o log, nunca dados do paciente.
  if (error) console.error('ia_usos: falha ao registrar uso', error.code);
}
