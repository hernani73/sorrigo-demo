'use client';

import type { PointerEvent } from 'react';

/** Faixa na borda de baixo do agendamento: arraste para mudar a duração. */
export function AlcaRedimensionar({
  onPointerDown,
  ativa,
  mostrarDica = true,
}: {
  onPointerDown: (e: PointerEvent) => void;
  ativa?: boolean;
  mostrarDica?: boolean;
}) {
  return (
    <div
      role="separator"
      aria-orientation="horizontal"
      aria-label="Arraste para mudar a duração"
      title={mostrarDica ? 'Arraste para aumentar ou diminuir o tempo' : undefined}
      onPointerDown={onPointerDown}
      onClick={(e) => e.stopPropagation()}
      className="absolute inset-x-0 -bottom-1 h-3 cursor-ns-resize touch-none flex items-center justify-center z-10"
    >
      <span
        className={`h-1 w-10 rounded-full bg-slate-700/50 transition-opacity ${
          ativa ? 'opacity-100' : 'opacity-0 group-hover/alca:opacity-100'
        }`}
      />
    </div>
  );
}
