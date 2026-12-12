import { supabase, buscarTodos } from '@/lib/supabase';
import { grupoDoRetorno, type GrupoRetorno, type Retorno } from '@/lib/retornos';

export interface RetornoNaLista extends Retorno {
  paciente: { nome: string; telefone: string | null };
  grupo: GrupoRetorno;
  /** Data da próxima consulta já marcada, se houver. */
  consultaEm?: string;
}

/** Retornos pendentes de pacientes ativos, já classificados. */
export async function carregarRetornos(hoje: string): Promise<{ itens: RetornoNaLista[]; erro: string | null }> {
  type Linha = Retorno & { pacientes: { nome: string; telefone: string | null } };
  const { data, error } = await buscarTodos<Linha>((de, ate) =>
    supabase
      .from('retornos')
      .select('*, pacientes!inner ( nome, telefone, arquivado_em )')
      .eq('status', 'PENDENTE')
      .is('pacientes.arquivado_em', null)
      .order('previsto_para')
      .order('id')
      .range(de, ate)
  );
  if (error) return { itens: [], erro: error.message };
  if (data.length === 0) return { itens: [], erro: null };

  const consultas = await buscarTodos<{ paciente_id: string; data: string }>((de, ate) =>
    supabase
      .from('agendamentos')
      .select('paciente_id, data')
      .gte('data', hoje)
      .in('status', ['AGENDADO', 'CONFIRMADO'])
      .not('paciente_id', 'is', null)
      .order('data')
      .order('id')
      .range(de, ate)
  );
  if (consultas.error) return { itens: [], erro: consultas.error.message };

  const proxima = new Map<string, string>();
  for (const c of consultas.data) if (!proxima.has(c.paciente_id)) proxima.set(c.paciente_id, c.data);

  return {
    itens: data.map(({ pacientes, ...r }) => ({
      ...r,
      // Registros importados do Easy Dental podem vir sem motivo.
      motivo: r.motivo || 'Retorno',
      paciente: pacientes,
      consultaEm: proxima.get(r.paciente_id),
      grupo: grupoDoRetorno(r.previsto_para, hoje, proxima.has(r.paciente_id)),
    })),
    erro: null,
  };
}
