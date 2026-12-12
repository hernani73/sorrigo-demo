'use client';

import type { ReactNode } from 'react';

/**
 * Bloco de um agendamento posicionado sobre a grade: o topo e a altura vêm do horário e da
 * duração (um único bloco, sem "continuação"), e os que se sobrepõem dividem a largura.
 * A camada pai deve ter `pointer-events-none`; o bloco volta a receber o ponteiro.
 */
export function BlocoPosicionado({
  topo,
  altura,
  coluna,
  colunas,
  alca,
  id,
  children,
}: {
  topo: number;
  altura: number;
  coluna: number;
  colunas: number;
  /** Alça de arrastar a borda de baixo (fica no bloco, fora do conteúdo cortado). */
  alca?: ReactNode;
  /** Id do agendamento, para o menu do botão direito achar o bloco. */
  id?: string;
  children: ReactNode;
}) {
  return (
    <div
      data-agendamento-id={id}
      className="absolute pointer-events-auto group/alca"
      style={{
        top: topo,
        height: altura,
        left: `calc(${(coluna * 100) / colunas}% + 2px)`,
        width: `calc(${100 / colunas}% - 4px)`,
      }}
    >
      {children}
      {alca}
    </div>
  );
}
