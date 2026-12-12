import { supabase, buscarTodos } from '@/lib/supabase';
import type { TrabalhoProtese } from '@/lib/protese';

export interface TrabalhoNoQuadro extends TrabalhoProtese {
  paciente: { nome: string };
  /** Próxima consulta marcada do paciente, se houver. */
  consultaEm?: string;
}

/** Trabalhos em andamento e os instalados desde `instaladosDesde`. */
export async function carregarProteses(
  hoje: string,
  instaladosDesde: string
): Promise<{ itens: TrabalhoNoQuadro[]; erro: string | null }> {
  type Linha = TrabalhoProtese & { pacientes: { nome: string } };
  const { data, error } = await buscarTodos<Linha>((de, ate) =>
    supabase
      .from('trabalhos_protese')
      .select('*, pacientes!inner ( nome, arquivado_em )')
      .neq('status', 'CANCELADO')
      .is('pacientes.arquivado_em', null)
      .or(`status.neq.INSTALADO,instalado_em.gte.${instaladosDesde}`)
      .order('previsto_para', { nullsFirst: false })
      .order('id')
      .range(de, ate)
  );
  if (error) return { itens: [], erro: error.message };
  if (data.length === 0) return { itens: [], erro: null };

  const consultas = await supabase
    .from('agendamentos')
    .select('paciente_id, data')
    .in('paciente_id', [...new Set(data.map((t) => t.paciente_id))])
    .gte('data', hoje)
    .in('status', ['AGENDADO', 'CONFIRMADO'])
    .order('data');
  if (consultas.error) return { itens: [], erro: consultas.error.message };

  const proxima = new Map<string, string>();
  for (const c of consultas.data) if (!proxima.has(c.paciente_id)) proxima.set(c.paciente_id, c.data);

  return {
    itens: data.map(({ pacientes, ...t }) => ({ ...t, paciente: pacientes, consultaEm: proxima.get(t.paciente_id) })),
    erro: null,
  };
}
