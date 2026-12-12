import { aoTrocarDeUsuario, supabase } from '@/lib/supabase';

// Id da clínica do usuário logado. A RLS (Fase 2) devolve só a(s) clínica(s) de que
// ele é membro, então pegamos a primeira. Cacheado por sessão (uma consulta só).
// Usado para prefixar os caminhos dos arquivos no Storage com `clinica_id/…`.

let cache: string | null = null;
let pendente: Promise<string | null> | null = null;
// Sobe a cada troca de usuário: uma consulta que estava em andamento não grava o resultado antigo.
let geracao = 0;

aoTrocarDeUsuario(() => {
  cache = null;
  pendente = null;
  geracao++;
});

export async function clinicaAtualId(): Promise<string | null> {
  if (cache) return cache;
  if (pendente) return pendente;
  const minha = geracao;
  pendente = (async () => {
    const { data, error } = await supabase
      .from('clinicas')
      .select('id')
      .order('criado_em')
      .limit(1)
      .maybeSingle();
    if (minha !== geracao) return null; // o usuário trocou no meio da consulta
    pendente = null;
    if (error || !data) {
      console.error('clínica atual não encontrada', error);
      return null;
    }
    cache = data.id as string;
    return cache;
  })();
  return pendente;
}

export type EstadoAcesso = 'liberado' | 'bloqueado' | 'nao_membro';

// Estado de acesso do usuário logado, lido da própria clínica (a RLS mostra a clínica
// mesmo suspensa, via e_membro). 'liberado' = pode usar o gerenciador;
// 'bloqueado' = é da equipe mas a clínica está suspensa/cancelada/trial vencido
// (mostrar tela de assinatura); 'nao_membro' = não é equipe (paciente) → login.
export async function estadoAcesso(): Promise<EstadoAcesso> {
  const { data, error } = await supabase
    .from('clinicas')
    .select('status, trial_ends_at')
    .order('criado_em')
    .limit(1)
    .maybeSingle();
  if (error || !data) return 'nao_membro';
  const status = data.status as string;
  if (status === 'ativa' || status === 'atrasada') return 'liberado';
  if (status === 'trial') {
    const dentroDoPrazo =
      !data.trial_ends_at || new Date(data.trial_ends_at as string) > new Date();
    return dentroDoPrazo ? 'liberado' : 'bloqueado';
  }
  return 'bloqueado'; // suspensa, cancelada
}
