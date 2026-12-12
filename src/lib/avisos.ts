/**
 * Avisos (toasts) e confirmações no estilo do sistema, no lugar de alert() e confirm()
 * do navegador. Podem ser chamados de qualquer lugar (inclusive fora de componentes);
 * quem desenha na tela é o <CentralAvisos />, montado uma vez no layout raiz.
 */

export type TipoAviso = 'sucesso' | 'erro' | 'info';

export interface Aviso {
  id: number;
  tipo: TipoAviso;
  mensagem: string;
}

export interface PedidoConfirmacao {
  id: number;
  mensagem: string;
  titulo?: string;
  textoConfirmar: string;
  textoCancelar: string;
  perigo: boolean;
  responder: (ok: boolean) => void;
}

export interface OpcoesConfirmacao {
  titulo?: string;
  textoConfirmar?: string;
  textoCancelar?: string;
  /** Ação destrutiva (excluir, cancelar, descartar): botão vermelho. */
  perigo?: boolean;
}

interface Estado {
  avisos: Aviso[];
  confirmacao: PedidoConfirmacao | null;
}

let estado: Estado = { avisos: [], confirmacao: null };
const ouvintes = new Set<() => void>();
const filaConfirmacoes: PedidoConfirmacao[] = [];
let proximoId = 1;

function publicar(novo: Partial<Estado>) {
  estado = { ...estado, ...novo };
  ouvintes.forEach((f) => f());
}

export function assinarAvisos(ouvinte: () => void) {
  ouvintes.add(ouvinte);
  return () => {
    ouvintes.delete(ouvinte);
  };
}

export function estadoAvisos(): Estado {
  return estado;
}

const ESTADO_SERVIDOR: Estado = { avisos: [], confirmacao: null };
export function estadoAvisosServidor(): Estado {
  return ESTADO_SERVIDOR;
}

const DURACAO_MS: Record<TipoAviso, number> = { sucesso: 4000, info: 5000, erro: 8000 };

function mostrar(tipo: TipoAviso, mensagem: string) {
  const id = proximoId++;
  publicar({ avisos: [...estado.avisos, { id, tipo, mensagem }].slice(-4) });
  setTimeout(() => fecharAviso(id), DURACAO_MS[tipo]);
}

export function fecharAviso(id: number) {
  if (!estado.avisos.some((a) => a.id === id)) return;
  publicar({ avisos: estado.avisos.filter((a) => a.id !== id) });
}

/** Mostra um aviso rápido no canto da tela. */
export const avisar = {
  sucesso: (mensagem: string) => mostrar('sucesso', mensagem),
  erro: (mensagem: string) => mostrar('erro', mensagem),
  info: (mensagem: string) => mostrar('info', mensagem),
};

/**
 * Pergunta ao usuário e espera a resposta. Uso: `if (!(await confirmar('Excluir?', { perigo: true }))) return;`
 * Sem a central montada (ex.: testes), cai no confirm() do navegador.
 */
export function confirmar(mensagem: string, opcoes: OpcoesConfirmacao = {}): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if (ouvintes.size === 0) return Promise.resolve(window.confirm(mensagem));
  return new Promise((resolve) => {
    const pedido: PedidoConfirmacao = {
      id: proximoId++,
      mensagem,
      titulo: opcoes.titulo,
      textoConfirmar: opcoes.textoConfirmar ?? (opcoes.perigo ? 'Sim, continuar' : 'Confirmar'),
      textoCancelar: opcoes.textoCancelar ?? 'Voltar',
      perigo: opcoes.perigo ?? false,
      responder: (ok) => {
        resolve(ok);
        publicar({ confirmacao: filaConfirmacoes.shift() ?? null });
      },
    };
    if (estado.confirmacao) filaConfirmacoes.push(pedido);
    else publicar({ confirmacao: pedido });
  });
}
