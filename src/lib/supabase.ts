import { createClient, type PostgrestError } from '@supabase/supabase-js';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

export const supabase = createClient(supabaseUrl, supabaseAnonKey);

// Caches em memória (clínica atual, plano, links de arquivos) pertencem a um usuário.
// Como o app troca de tela sem recarregar a página, sair e entrar com outra conta
// reaproveitaria a clínica e o plano do usuário anterior. Quem guarda cache registra aqui
// como limpá-lo, e a limpeza roda sempre que o usuário da sessão muda.
const limpezasDeCache = new Set<() => void>();

export function aoTrocarDeUsuario(limpar: () => void): void {
  limpezasDeCache.add(limpar);
}

if (typeof window !== 'undefined') {
  let usuarioAtual: string | null | undefined;
  supabase.auth.onAuthStateChange((_evento, sessao) => {
    const id = sessao?.user.id ?? null;
    if (usuarioAtual !== undefined && id !== usuarioAtual) limpezasDeCache.forEach((limpar) => limpar());
    usuarioAtual = id;
  });
}

// O Supabase devolve no máximo 1000 linhas por consulta. Para listas que podem
// passar disso (ex.: todos os pacientes), busca em páginas até acabar.
// A consulta precisa ter uma ordem estável (ex.: .order('id')) para não pular linhas.
const TAMANHO_PAGINA = 1000;

export async function buscarTodos<T>(
  consulta: (
    de: number,
    ate: number
  ) => PromiseLike<{ data: T[] | null; error: PostgrestError | null }>
): Promise<{ data: T[]; error: PostgrestError | null }> {
  const todos: T[] = [];
  for (let de = 0; ; de += TAMANHO_PAGINA) {
    const { data, error } = await consulta(de, de + TAMANHO_PAGINA - 1);
    if (error) return { data: todos, error };
    todos.push(...(data ?? []));
    if (!data || data.length < TAMANHO_PAGINA) return { data: todos, error: null };
  }
}
