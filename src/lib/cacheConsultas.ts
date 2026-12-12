import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { aoTrocarDeUsuario } from '@/lib/supabase';

/**
 * Cache compartilhado de consultas pequenas e muito repetidas (cadastros de apoio,
 * nome da clínica). Cada chave é buscada uma vez mesmo com vários componentes pedindo
 * ao mesmo tempo; ao abrir outra tela o dado aparece na hora e é atualizado em
 * segundo plano (stale-while-revalidate). Tudo é descartado ao trocar de usuário.
 */

export interface EstadoConsulta<T> {
  dados: T | undefined;
  erro: string | null;
  carregando: boolean;
}

interface Entrada {
  estado: EstadoConsulta<unknown>;
  pendente: Promise<void> | null;
  atualizadoEm: number;
  ouvintes: Set<() => void>;
  /** Última função de busca usada, para atualizar ao voltar à aba do navegador. */
  buscar: (() => Promise<unknown>) | null;
}

const entradas = new Map<string, Entrada>();
let geracao = 0;

/** Dado com menos que isso não é buscado de novo só por abrir outra tela. */
const FRESCO_MS = 30_000;

aoTrocarDeUsuario(() => {
  geracao++;
  for (const e of entradas.values()) {
    e.estado = { dados: undefined, erro: null, carregando: true };
    e.pendente = null;
    e.atualizadoEm = 0;
    e.ouvintes.forEach((f) => f());
  }
});

function entrada(chave: string): Entrada {
  let e = entradas.get(chave);
  if (!e) {
    e = {
      estado: { dados: undefined, erro: null, carregando: true },
      pendente: null,
      atualizadoEm: 0,
      ouvintes: new Set(),
      buscar: null,
    };
    entradas.set(chave, e);
  }
  return e;
}

function publicar(e: Entrada, estado: EstadoConsulta<unknown>) {
  e.estado = estado;
  e.ouvintes.forEach((f) => f());
}

/** Busca (ou reaproveita a busca em andamento) e guarda o resultado para todos. */
export function buscarConsulta<T>(chave: string, buscar: () => Promise<T>): Promise<void> {
  const e = entrada(chave);
  e.buscar = buscar;
  if (e.pendente) return e.pendente;
  const minha = geracao;
  if (e.estado.dados === undefined && !e.estado.carregando) publicar(e, { ...e.estado, carregando: true });
  e.pendente = buscar()
    .then((dados) => {
      if (minha !== geracao) return;
      e.atualizadoEm = Date.now();
      publicar(e, { dados, erro: null, carregando: false });
    })
    .catch((err: unknown) => {
      if (minha !== geracao) return;
      publicar(e, { ...e.estado, erro: err instanceof Error ? err.message : String(err), carregando: false });
    })
    .finally(() => {
      if (minha === geracao) e.pendente = null;
    });
  return e.pendente;
}

/** Estado atual guardado de uma chave (para leitura fora de componentes e testes). */
export function lerConsulta<T>(chave: string): EstadoConsulta<T> {
  return entrada(chave).estado as EstadoConsulta<T>;
}

/** Marca a chave como velha e busca de novo para quem estiver usando (ex.: depois de salvar). */
export function invalidarConsulta(prefixo: string) {
  for (const [chave, e] of entradas) {
    if (!chave.startsWith(prefixo)) continue;
    e.atualizadoEm = 0;
  }
}

/**
 * Busca antes de precisar (ex.: o dia seguinte da agenda), para a próxima tela abrir na hora.
 * Não faz nada se o dado ainda está fresco.
 */
export function anteciparConsulta<T>(chave: string, buscar: () => Promise<T>) {
  const e = entrada(chave);
  if (Date.now() - e.atualizadoEm > FRESCO_MS) void buscarConsulta(chave, buscar);
}

/** Troca o dado guardado na hora (mudança otimista); a próxima busca confirma ou desfaz. */
export function alterarConsulta<T>(chave: string, mudar: (atual: T | undefined) => T) {
  const e = entrada(chave);
  publicar(e, { ...e.estado, dados: mudar(e.estado.dados as T | undefined) });
}

// Ao voltar para a aba do navegador, atualiza o que está na tela: outra pessoa da
// equipe pode ter mudado a agenda ou o financeiro enquanto isso.
const ESPERA_FOCO_MS = 5_000;
if (typeof window !== 'undefined') {
  const aoVoltar = () => {
    if (document.visibilityState !== 'visible') return;
    for (const [chave, e] of entradas) {
      if (e.ouvintes.size > 0 && e.buscar && Date.now() - e.atualizadoEm > ESPERA_FOCO_MS) {
        void buscarConsulta(chave, e.buscar);
      }
    }
  };
  document.addEventListener('visibilitychange', aoVoltar);
  window.addEventListener('focus', aoVoltar);
}

const VAZIO: EstadoConsulta<never> = { dados: undefined, erro: null, carregando: true };

/**
 * Com `chave` null não busca nada (ex.: só buscar quando uma janela abrir).
 * `frescoMs`: por quanto tempo o dado guardado dispensa nova busca ao abrir a tela.
 * Use 0 em listas que outras telas alteram: mostra o guardado na hora e sempre confere.
 */
export function useConsulta<T>(chave: string | null, buscar: () => Promise<T>, { frescoMs = FRESCO_MS } = {}) {
  const assinar = useCallback(
    (f: () => void) => {
      if (chave === null) return () => {};
      const e = entrada(chave);
      e.ouvintes.add(f);
      return () => {
        e.ouvintes.delete(f);
      };
    },
    [chave]
  );
  const estado = useSyncExternalStore(
    assinar,
    () => (chave === null ? VAZIO : (entrada(chave).estado as EstadoConsulta<T>)),
    () => VAZIO
  );

  useEffect(() => {
    if (chave === null) return;
    const e = entrada(chave);
    e.buscar = buscar;
    if (Date.now() - e.atualizadoEm >= frescoMs) void buscarConsulta(chave, buscar);
    // a função de busca é estável por chave; mudar a chave é o que dispara nova busca
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chave]);

  const recarregar = useCallback(async () => {
    if (chave === null) return;
    entrada(chave).atualizadoEm = 0;
    return buscarConsulta(chave, buscar);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chave]);

  const alterar = useCallback(
    (mudar: (atual: T | undefined) => T) => {
      if (chave !== null) alterarConsulta<T>(chave, mudar);
    },
    [chave]
  );

  return { ...estado, recarregar, alterar };
}
