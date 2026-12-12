'use client';

import { useState, type PointerEvent as ReactPointerEvent } from 'react';
import { type Agendamento, duracaoAteLinha } from '@/lib/agenda';

/**
 * Arrastar a borda de baixo de um agendamento para aumentar ou diminuir a duração,
 * como no Easy Dental. As linhas da grade marcam-se com `data-linha-hora` e
 * `data-linha-data`; a duração acompanha a linha sob o ponteiro e é salva ao soltar
 * (Esc cancela).
 */
export function useRedimensionarAgendamento(
  onSoltar: (item: Agendamento, novaDuracao: number) => void
) {
  const [arraste, setArraste] = useState<{ id: string; duracao: number } | null>(null);

  function iniciar(item: Agendamento, e: ReactPointerEvent) {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();

    const original = item.duracao_minutos || 30;
    let atual = original;
    setArraste({ id: item.id, duracao: original });

    const estiloAnterior = document.body.style.cursor;
    document.body.style.cursor = 'ns-resize';
    document.body.style.userSelect = 'none';

    // A grade é redesenhada durante o arraste, então os eventos ficam na janela.
    const mover = (ev: PointerEvent) => {
      // Os blocos ficam por cima das linhas: procura a linha em toda a pilha sob o ponteiro.
      const linha = document
        .elementsFromPoint(ev.clientX, ev.clientY)
        .map((el) => el.closest<HTMLElement>('[data-linha-hora]'))
        .find(Boolean);
      if (!linha?.dataset.linhaHora || linha.dataset.linhaData !== item.data) return;
      const nova = duracaoAteLinha(item.hora_inicio, linha.dataset.linhaHora);
      if (nova !== atual) {
        atual = nova;
        setArraste({ id: item.id, duracao: nova });
      }
    };

    const encerrar = (salvar: boolean) => {
      window.removeEventListener('pointermove', mover);
      window.removeEventListener('pointerup', aoSoltar);
      window.removeEventListener('pointercancel', aoCancelar);
      window.removeEventListener('keydown', aoTeclar);
      document.body.style.cursor = estiloAnterior;
      document.body.style.userSelect = '';
      setArraste(null);
      if (!salvar || atual === original) return;
      // O clique que vem depois do arraste não deve abrir "novo agendamento" na linha.
      const engolirClique = (ev: MouseEvent) => {
        ev.stopPropagation();
        ev.preventDefault();
      };
      window.addEventListener('click', engolirClique, { capture: true, once: true });
      setTimeout(() => window.removeEventListener('click', engolirClique, { capture: true }), 0);
      onSoltar(item, atual);
    };
    const aoSoltar = () => encerrar(true);
    const aoCancelar = () => encerrar(false);
    // Esc desiste do arraste e mantém a duração original.
    const aoTeclar = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') encerrar(false);
    };

    window.addEventListener('pointermove', mover);
    window.addEventListener('pointerup', aoSoltar);
    window.addEventListener('pointercancel', aoCancelar);
    window.addEventListener('keydown', aoTeclar);
  }

  /** Aplica a duração em arraste na lista, para a grade mostrar a prévia. */
  function comPrevia(lista: Agendamento[]): Agendamento[] {
    if (!arraste) return lista;
    return lista.map((ag) => (ag.id === arraste.id ? { ...ag, duracao_minutos: arraste.duracao } : ag));
  }

  return { arrastandoId: arraste?.id ?? null, iniciar, comPrevia };
}
