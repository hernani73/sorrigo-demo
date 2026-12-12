'use client';

import { useConsulta } from '@/lib/cacheConsultas';
import { buscarTodos, supabase } from '@/lib/supabase';

export interface NomePaciente {
  id: string;
  nome: string;
}

async function buscarNomesPacientes(): Promise<NomePaciente[]> {
  const { data, error } = await buscarTodos<NomePaciente>((de, ate) =>
    supabase.from('pacientes').select('id, nome').order('nome', { ascending: true }).order('id', { ascending: true }).range(de, ate)
  );
  if (error) throw new Error(error.message);
  return data;
}

/**
 * Nomes de todos os pacientes, para listas de escolha. Pesado em clínicas grandes,
 * então só é buscado quando `precisa` for true (ex.: ao abrir o formulário) e fica
 * guardado para as próximas vezes.
 */
export function useNomesPacientes(precisa: boolean) {
  const { dados, carregando, erro } = useConsulta(precisa ? 'pacientes:nomes' : null, buscarNomesPacientes);
  return { pacientes: dados ?? SEM_PACIENTES, carregando: precisa && carregando, erro };
}

const SEM_PACIENTES: NomePaciente[] = [];
