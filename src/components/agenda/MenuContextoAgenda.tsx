'use client';

import { useEffect } from 'react';
import { Copy, Plus } from 'lucide-react';
import type { Agendamento } from '@/lib/agenda';
import type { AlvoAgenda } from '@/components/agenda/useMoverAgendamento';

export interface PosicaoMenu {
  x: number;
  y: number;
  /** Agendamento clicado, ou null quando o clique foi num horário vazio. */
  item: Agendamento | null;
  hora: string | null;
  data: string | null;
}

interface Props {
  menu: PosicaoMenu;
  copiado: Agendamento | null;
  onFechar: () => void;
  onCopiar: (item: Agendamento) => void;
  onClonar: (item: Agendamento) => void;
  onColar: (item: Agendamento, alvo: AlvoAgenda) => void;
  onNovo: (hora: string, data: Date) => void;
}

/** Menu do botão direito na agenda: copiar/clonar um agendamento ou colar/criar num horário. */
export function MenuContextoAgenda({ menu, copiado, onFechar, onCopiar, onClonar, onColar, onNovo }: Props) {
  useEffect(() => {
    const fechar = (e: KeyboardEvent) => e.key === 'Escape' && onFechar();
    window.addEventListener('keydown', fechar);
    return () => window.removeEventListener('keydown', fechar);
  }, [onFechar]);

  const { item, hora, data } = menu;

  return (
    <div
      className="fixed inset-0 z-[80]"
      onClick={onFechar}
      onContextMenu={(e) => {
        e.preventDefault();
        onFechar();
      }}
    >
      <div
        className="fixed bg-white border border-slate-200 rounded-lg shadow-lg py-1 w-60 text-sm"
        style={{
          left: Math.min(menu.x, (typeof window !== 'undefined' ? window.innerWidth : 1200) - 250),
          top: Math.min(menu.y, (typeof window !== 'undefined' ? window.innerHeight : 800) - 150),
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {item ? (
          <>
            <button
              type="button"
              onClick={() => {
                onFechar();
                onCopiar(item);
              }}
              className="w-full text-left px-3 py-2 hover:bg-slate-100 flex items-center gap-2"
            >
              <Copy size={15} /> Copiar
            </button>
            <button
              type="button"
              onClick={() => {
                onFechar();
                onClonar(item);
              }}
              className="w-full text-left px-3 py-2 hover:bg-slate-100 flex items-center gap-2"
            >
              <Copy size={15} /> Clonar em vários dias...
            </button>
          </>
        ) : (
          hora &&
          data && (
            <>
              <button
                type="button"
                disabled={!copiado}
                onClick={() => {
                  onFechar();
                  if (copiado) onColar(copiado, { data, hora });
                }}
                className="w-full text-left px-3 py-2 hover:bg-slate-100 disabled:text-slate-400 disabled:hover:bg-transparent flex items-center gap-2"
              >
                <Copy size={15} />
                {copiado ? `Colar "${copiado.paciente_nome}" às ${hora}` : 'Colar (nada copiado)'}
              </button>
              <button
                type="button"
                onClick={() => {
                  onFechar();
                  onNovo(hora, new Date(`${data}T12:00:00`));
                }}
                className="w-full text-left px-3 py-2 hover:bg-slate-100 flex items-center gap-2"
              >
                <Plus size={15} /> Novo agendamento às {hora}
              </button>
            </>
          )
        )}
      </div>
    </div>
  );
}
