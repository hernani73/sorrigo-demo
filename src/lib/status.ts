// Página /status: confere se as partes do sistema respondem. O resultado é público,
// por isso sai só "funcionando ou não", sem mensagens de erro, endereços ou chaves.

export interface Verificacao {
  nome: string;
  para: string;
  ok: boolean;
}
export interface Situacao {
  em: string;
  itens: Verificacao[];
}
export interface Prova {
  nome: string;
  para: string;
  testar: () => Promise<boolean>;
}

/** Roda uma prova sem deixar a página esperando: erro ou demora contam como falha. */
async function comPrazo(testar: () => Promise<boolean>, prazoMs: number): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const prazo = new Promise<boolean>((resolve) => {
      timer = setTimeout(() => resolve(false), prazoMs);
    });
    return await Promise.race([testar(), prazo]);
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export async function verificar(provas: Prova[], prazoMs = 6000, agora = new Date()): Promise<Situacao> {
  const itens = await Promise.all(
    provas.map(async ({ nome, para, testar }) => ({ nome, para, ok: await comPrazo(testar, prazoMs) }))
  );
  return { em: agora.toISOString(), itens };
}
