import { aoTrocarDeUsuario, supabase } from '@/lib/supabase';
import { papelDoBanco, type Papel } from '@/lib/papeis';

// Papel do usuário logado na clínica atual. Cacheado por sessão, mesmo padrão de planoAtual.
// Só decide o que a tela mostra; quem garante o acesso é a RLS do banco.
let cache: Papel | null = null;
let pendente: Promise<Papel | null> | null = null;
let geracao = 0; // ver clinica.ts

aoTrocarDeUsuario(() => {
  cache = null;
  pendente = null;
  geracao++;
});

export async function meuPapel(): Promise<Papel | null> {
  if (cache) return cache;
  if (pendente) return pendente;
  const minha = geracao;
  pendente = (async () => {
    const { data: sessao } = await supabase.auth.getSession();
    const userId = sessao.session?.user.id;
    if (!userId) {
      pendente = null;
      return null;
    }
    const { data, error } = await supabase
      .from('clinica_usuarios')
      .select('papel')
      .eq('user_id', userId)
      .eq('ativo', true)
      .order('criado_em')
      .limit(1)
      .maybeSingle();
    if (minha !== geracao) return null;
    pendente = null;
    if (error || !data) return null;
    cache = papelDoBanco(data.papel);
    return cache;
  })();
  return pendente;
}
