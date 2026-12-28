// Montagem e gravação dos registros do odontograma (sem estado de tela).
import { supabase } from '@/lib/supabase';
import type { StatusClinico } from '@/lib/odontograma/regras';

export const PROCEDIMENTO_AUSENTE = 'Dente Ausente / Removido do Odontograma';

export interface LancamentoProcedimento {
  pacienteId: string;
  nomeProcedimento: string;
  /** Boca toda: um registro só, sem dente (numero_dente fica vazio). */
  bocaToda: boolean;
  dentes: number[];
  faces: string[];
  status: StatusClinico;
  /** Valor digitado (texto, aceita vírgula). */
  valor: string;
  profissionalId?: string | null;
}

/** Registros a inserir para um lançamento: o valor é dividido entre os dentes e vários dentes viram "Grupo". */
export function montarRegistrosProcedimento(l: LancamentoProcedimento) {
  const valorNumerico = l.status === 'OBSERVADO' ? 0 : l.valor ? parseFloat(l.valor.replace(',', '.')) || 0 : 0;
  const dentes: (number | null)[] = l.bocaToda ? [null] : l.dentes;
  const valorPorDente = dentes.length > 1 ? Number((valorNumerico / dentes.length).toFixed(2)) : valorNumerico;
  const descricao = dentes.length > 1 ? `${l.nomeProcedimento} (Grupo: Dentes ${dentes.join(', ')})` : l.nomeProcedimento;
  return dentes.map((numero) => ({
    paciente_id: l.pacienteId,
    numero_dente: numero,
    face: l.bocaToda ? 'Dente Inteiro' : l.faces.join(', '),
    procedimento: descricao,
    status: l.status,
    valor: valorPorDente,
    ...(l.profissionalId ? { profissional_id: l.profissionalId } : {}),
  }));
}

export function montarRegistrosAusencia(pacienteId: string, dentes: number[]) {
  return dentes.map((numero) => ({
    paciente_id: pacienteId,
    numero_dente: numero,
    face: 'Dente Inteiro',
    procedimento: PROCEDIMENTO_AUSENTE,
    status: 'OBSERVADO',
    valor: 0,
  }));
}

export function inserirRegistros(registros: object[]) {
  return supabase.from('odontograma_registros').insert(registros).select();
}

export function excluirRegistroOdonto(id: string) {
  return supabase.from('odontograma_registros').delete().eq('id', id);
}

export function atualizarStatusRegistro(id: string, status: StatusClinico) {
  const payload: { status: StatusClinico; valor?: number } = { status };
  if (status === 'OBSERVADO') payload.valor = 0;
  return supabase.from('odontograma_registros').update(payload).eq('id', id);
}

/** Troca manual da dentição (permanente/decídua) por posição, guardada no paciente. */
export function salvarDenticaoOverrides(pacienteId: string, overrides: Record<string, 'PERMANENTE' | 'DECIDUA'>) {
  return supabase.from('pacientes').update({ denticao_overrides: overrides }).eq('id', pacienteId);
}
