'use client';

import { useState, type PointerEvent as ReactPointerEvent } from 'react';
import type { Agendamento } from '@/lib/agenda';

export interface AlvoAgenda {
  /** Data ISO (AAAA-MM-DD) da linha onde o agendamento foi solto. */
  data: string;
  /** Horário da linha (HH:MM). */
  hora: string;
}

export interface OpcoesSoltar {
  /** Ctrl ou Alt pressionado ao soltar (só no mouse): copiar em vez de mover. */
  copiar: boolean;
  /** Veio de toque/caneta: a tela pergunta se é para mover ou copiar. */
  toque: boolean;
}

// Elementos interativos dentro do cartão não iniciam o arraste.
const INTERATIVOS = 'button, a, select, input, textarea, [role="separator"]';
const CLASSES_ALVO = ['bg-marca-100', 'outline', 'outline-2', '-outline-offset-2', 'outline-marca-500'];
const ATRASO_TOQUE_MS = 350; // toque longo para não brigar com a rolagem
const TOLERANCIA_TOQUE_PX = 8;
const LIMITE_MOUSE_PX = 5;
const BORDA_ROLAGEM_PX = 56;
const PASSO_ROLAGEM_PX = 14;

function ancestralRolavel(el: HTMLElement | null): HTMLElement | null {
  for (let p = el?.parentElement ?? null; p; p = p.parentElement) {
    const s = getComputedStyle(p);
    if (/(auto|scroll)/.test(s.overflowY + s.overflowX) && (p.scrollHeight > p.clientHeight || p.scrollWidth > p.clientWidth)) {
      return p;
    }
  }
  return null;
}

/**
 * Arrastar um agendamento para outro horário ou dia (visões Dia e Semana).
 * - Mouse: arraste o cartão; segure Ctrl/Alt ao soltar para copiar.
 * - Celular/tablet: segure o dedo sobre o cartão (toque longo) e arraste; ao soltar a tela
 *   pergunta se é para mover ou copiar. A grade rola sozinha perto das bordas.
 * As linhas da grade se marcam com `data-linha-hora` e `data-linha-data`. Esc cancela.
 */
export function useMoverAgendamento(
  onSoltar: (item: Agendamento, alvo: AlvoAgenda, opcoes: OpcoesSoltar) => void
) {
  const [arrasto, setArrasto] = useState<{ item: Agendamento; x: number; y: number; copiar: boolean } | null>(null);

  function iniciar(item: Agendamento, e: ReactPointerEvent<HTMLElement>) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const clicado = (e.target as HTMLElement).closest(INTERATIVOS);
    if (clicado && clicado !== e.currentTarget) return;

    const toque = e.pointerType !== 'mouse';
    const cartao = e.currentTarget;
    const x0 = e.clientX;
    const y0 = e.clientY;
    let x = x0;
    let y = y0;
    let copiar = e.ctrlKey || e.altKey;
    let ativo = false;
    let linha: HTMLElement | null = null;
    let alvo: AlvoAgenda | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let raf = 0;
    const rolavel = ancestralRolavel(cartao);

    const estiloAnterior = document.body.style.cursor;
    if (toque) document.body.style.userSelect = 'none';

    const marcar = (nova: HTMLElement | null) => {
      if (nova === linha) return;
      linha?.classList.remove(...CLASSES_ALVO);
      linha = nova;
      linha?.classList.add(...CLASSES_ALVO);
      alvo =
        nova?.dataset.linhaHora && nova.dataset.linhaData
          ? { data: nova.dataset.linhaData, hora: nova.dataset.linhaHora }
          : null;
    };
    const atualizarAlvo = () =>
      marcar(
        document
          .elementsFromPoint(x, y)
          .map((el) => el.closest<HTMLElement>('[data-linha-hora]'))
          .find(Boolean) ?? null
      );

    const rolar = () => {
      if (!ativo) return;
      const r = rolavel
        ? rolavel.getBoundingClientRect()
        : { top: 0, bottom: window.innerHeight, left: 0, right: window.innerWidth };
      const dy = y < r.top + BORDA_ROLAGEM_PX ? -PASSO_ROLAGEM_PX : y > r.bottom - BORDA_ROLAGEM_PX ? PASSO_ROLAGEM_PX : 0;
      const dx = x < r.left + BORDA_ROLAGEM_PX ? -PASSO_ROLAGEM_PX : x > r.right - BORDA_ROLAGEM_PX ? PASSO_ROLAGEM_PX : 0;
      if (dx || dy) {
        if (rolavel) rolavel.scrollBy(dx, dy);
        else window.scrollBy(dx, dy);
        atualizarAlvo();
      }
      raf = requestAnimationFrame(rolar);
    };

    const ativar = () => {
      if (ativo) return;
      ativo = true;
      try {
        cartao.releasePointerCapture?.(e.pointerId);
      } catch {
        /* sem captura ativa */
      }
      document.body.style.cursor = 'grabbing';
      document.body.style.userSelect = 'none';
      navigator.vibrate?.(15);
      setArrasto({ item, x, y, copiar });
      atualizarAlvo();
      raf = requestAnimationFrame(rolar);
    };

    const mover = (ev: PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return;
      x = ev.clientX;
      y = ev.clientY;
      copiar = ev.ctrlKey || ev.altKey;
      if (!ativo) {
        const dist = Math.hypot(x - x0, y - y0);
        if (toque) {
          // Moveu antes do toque longo: é uma rolagem, não um arraste.
          if (dist > TOLERANCIA_TOQUE_PX) encerrar(false);
        } else if (dist > LIMITE_MOUSE_PX) {
          ativar();
        }
        return;
      }
      setArrasto({ item, x, y, copiar });
      atualizarAlvo();
    };

    // Depois do toque longo a página não pode rolar junto com o dedo.
    const bloquearRolagem = (ev: TouchEvent) => {
      if (ativo && ev.cancelable) ev.preventDefault();
    };
    const semMenu = (ev: Event) => ev.preventDefault();

    function encerrar(salvar: boolean) {
      clearTimeout(timer);
      cancelAnimationFrame(raf);
      window.removeEventListener('pointermove', mover);
      window.removeEventListener('pointerup', aoSoltar);
      window.removeEventListener('pointercancel', aoCancelar);
      window.removeEventListener('keydown', aoTeclar);
      window.removeEventListener('touchmove', bloquearRolagem);
      window.removeEventListener('contextmenu', semMenu);
      document.body.style.cursor = estiloAnterior;
      document.body.style.userSelect = '';
      const alvoFinal = alvo;
      marcar(null);
      setArrasto(null);
      if (!ativo) return;
      // O clique que vem depois do arraste não deve abrir o dia nem um novo agendamento.
      const engolirClique = (ev: MouseEvent) => {
        ev.stopPropagation();
        ev.preventDefault();
      };
      window.addEventListener('click', engolirClique, { capture: true, once: true });
      setTimeout(() => window.removeEventListener('click', engolirClique, { capture: true }), 0);
      if (salvar && alvoFinal) onSoltar(item, alvoFinal, { copiar, toque });
    }
    const aoSoltar = (ev: PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return;
      copiar = ev.ctrlKey || ev.altKey;
      encerrar(true);
    };
    const aoCancelar = () => encerrar(false);
    const aoTeclar = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') encerrar(false);
    };

    window.addEventListener('pointermove', mover);
    window.addEventListener('pointerup', aoSoltar);
    window.addEventListener('pointercancel', aoCancelar);
    window.addEventListener('keydown', aoTeclar);
    window.addEventListener('touchmove', bloquearRolagem, { passive: false });
    if (toque) {
      window.addEventListener('contextmenu', semMenu);
      timer = setTimeout(ativar, ATRASO_TOQUE_MS);
    }
  }

  return { arrasto, arrastandoId: arrasto?.item.id ?? null, iniciar };
}
