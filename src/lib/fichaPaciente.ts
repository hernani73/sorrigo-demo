import { supabase } from '@/lib/supabase';
import { anteciparConsulta } from '@/lib/cacheConsultas';
import type { Anamnese } from '@/lib/gestao';
import type { Paciente, OdontogramaRegistro, ExameIdoc } from '@/types/database';

/** O que o prontuário precisa para abrir: dados, odontograma, exames, anamnese e total pago. */
export interface FichaPaciente {
  paciente: Paciente | null;
  registros: OdontogramaRegistro[];
  exames: ExameIdoc[];
  /** undefined = tabela de anamnese indisponível (migration não rodada); null = não preenchida. */
  anamnese: Anamnese | null | undefined;
  totalPago: number;
}

export const chaveFichaPaciente = (id: string) => `paciente:${id}`;

/** Código do PostgREST para `.single()` sem nenhuma linha: o paciente não existe (ou não é desta clínica). */
const SEM_LINHAS = 'PGRST116';

export async function buscarFichaPaciente(id: string): Promise<FichaPaciente> {
  // Registro de quem abriu o prontuário (só ids; o admin consulta). Não atrasa a ficha nem
  // a impede de abrir: antes da migração 20261229 a função não existe e o erro é ignorado.
  void supabase
    .rpc('registrar_acesso_prontuario', { _paciente_id: id })
    .then(({ error }) => {
      if (error && error.code !== 'PGRST202') console.error('registro de acesso ao prontuário falhou', error);
    });
  const [resPaciente, resOdonto, resExames, resAnamnese, resPagamentos] = await Promise.all([
    supabase.from('pacientes').select('*').eq('id', id).single(),
    supabase
      .from('odontograma_registros')
      .select('*')
      .eq('paciente_id', id)
      .order('criado_em', { ascending: false }),
    supabase
      .from('exames_idoc')
      .select('*')
      .eq('paciente_id', id)
      .order('data_exame', { ascending: false }),
    supabase.from('anamneses').select('*').eq('paciente_id', id).maybeSingle(),
    supabase.from('paciente_pagamentos').select('valor').eq('paciente_id', id),
  ]);

  // Falha de rede ou permissão não pode virar "paciente não encontrado" nem odontograma vazio:
  // o erro vai para o cache, que mantém na tela o que já estava carregado.
  if (resPaciente.error && resPaciente.error.code !== SEM_LINHAS) throw new Error(resPaciente.error.message);
  if (resOdonto.error) throw new Error(resOdonto.error.message);
  if (resExames.error) throw new Error(resExames.error.message);

  return {
    paciente: (resPaciente.data as Paciente | null) ?? null,
    registros: (resOdonto.data as OdontogramaRegistro[]) ?? [],
    exames: (resExames.data as ExameIdoc[]) ?? [],
    anamnese: resAnamnese.error ? undefined : ((resAnamnese.data as Anamnese | null) ?? null),
    totalPago: (resPagamentos.data ?? []).reduce((s, p: { valor: number }) => s + Number(p.valor || 0), 0),
  };
}

/** Começa a carregar o prontuário antes do clique (ex.: ao passar o mouse na lista de pacientes). */
export function anteciparFichaPaciente(id: string) {
  anteciparConsulta(chaveFichaPaciente(id), () => buscarFichaPaciente(id));
}
