'use client';

import { useEffect, useId, useRef, type HTMLAttributes, type ReactNode } from 'react';

/**
 * Camada de janela (modal) acessível. Substitui o `<div className="fixed inset-0 ...">`
 * das janelas: mantém o visual de quem chama (className) e acrescenta
 * - role="dialog" e aria-modal, com nome para leitores de tela (rotulo);
 * - Esc fecha (só a janela de cima, quando há uma sobre a outra);
 * - o foco entra na janela, o Tab circula só dentro dela e volta ao botão de origem ao fechar;
 * - a página por trás não rola enquanto a janela está aberta.
 */

const FOCAVEIS =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"]), [contenteditable="true"]';

// Pilha das janelas abertas: só a última responde ao Esc e prende o Tab.
const pilha: string[] = [];
let bloqueiosRolagem = 0;
let overflowOriginal = '';

type Props = Omit<HTMLAttributes<HTMLDivElement>, 'role'> & {
  children: ReactNode;
  /** Chamado com Esc. Sem ele, o Esc não fecha (ex.: janela salvando). */
  onFechar?: () => void;
  /** Nome da janela para leitores de tela, quando não há aria-labelledby. */
  rotulo?: string;
  /** Use 'alertdialog' em confirmações. */
  papel?: 'dialog' | 'alertdialog';
  /** Não move o foco ao abrir (para janelas que já focam um campo próprio). */
  semFocoInicial?: boolean;
};

export function Modal({ children, onFechar, rotulo, papel = 'dialog', semFocoInicial, className, ...resto }: Props) {
  const id = useId();
  const ref = useRef<HTMLDivElement>(null);
  const onFecharRef = useRef(onFechar);
  useEffect(() => {
    onFecharRef.current = onFechar;
  });

  useEffect(() => {
    pilha.push(id);
    const anterior = document.activeElement as HTMLElement | null;

    if (bloqueiosRolagem++ === 0) {
      overflowOriginal = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
    }

    const el = ref.current;
    if (el && !semFocoInicial && !el.contains(document.activeElement)) {
      const auto = el.querySelector<HTMLElement>('[autofocus], [data-autofocus]');
      const primeiro = auto ?? el.querySelector<HTMLElement>(FOCAVEIS);
      (primeiro ?? el).focus({ preventScroll: true });
    }

    function tecla(e: KeyboardEvent) {
      if (pilha[pilha.length - 1] !== id || !ref.current) return;
      if (e.key === 'Escape' && onFecharRef.current) {
        e.stopPropagation();
        onFecharRef.current();
        return;
      }
      if (e.key !== 'Tab') return;
      const itens = [...ref.current.querySelectorAll<HTMLElement>(FOCAVEIS)].filter(
        (n) => n.offsetParent !== null || n === document.activeElement
      );
      if (itens.length === 0) {
        e.preventDefault();
        ref.current.focus();
        return;
      }
      const primeiro = itens[0];
      const ultimo = itens[itens.length - 1];
      const ativo = document.activeElement;
      if (e.shiftKey && (ativo === primeiro || !ref.current.contains(ativo))) {
        e.preventDefault();
        ultimo.focus();
      } else if (!e.shiftKey && (ativo === ultimo || !ref.current.contains(ativo))) {
        e.preventDefault();
        primeiro.focus();
      }
    }
    document.addEventListener('keydown', tecla);

    return () => {
      document.removeEventListener('keydown', tecla);
      const i = pilha.lastIndexOf(id);
      if (i >= 0) pilha.splice(i, 1);
      if (--bloqueiosRolagem === 0) document.body.style.overflow = overflowOriginal;
      if (anterior && document.contains(anterior)) anterior.focus({ preventScroll: true });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- roda só ao abrir e fechar a janela
  }, []);

  return (
    <div
      ref={ref}
      role={papel}
      aria-modal="true"
      aria-label={resto['aria-labelledby'] ? undefined : rotulo}
      tabIndex={-1}
      className={`outline-none ${className ?? ''}`}
      {...resto}
    >
      {children}
    </div>
  );
}
