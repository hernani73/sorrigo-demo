import type { KeyboardEvent } from 'react';

/**
 * Props para um elemento clicável que não é <button> (div, linha de tabela) também
 * funcionar pelo teclado: recebe foco com Tab e aciona com Enter ou Espaço.
 * Uso: <div onClick={abrir} {...acionavelPorTeclado(abrir)}>
 */
export function acionavelPorTeclado(acao: () => void, papel: 'button' | null = 'button') {
  return {
    ...(papel ? { role: papel } : {}),
    tabIndex: 0,
    onKeyDown: (e: KeyboardEvent<HTMLElement>) => {
      if (e.target !== e.currentTarget) return;
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        acao();
      }
    },
  };
}
