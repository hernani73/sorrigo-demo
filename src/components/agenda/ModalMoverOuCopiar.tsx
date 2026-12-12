'use client';

import type { Agendamento } from '@/lib/agenda';
import type { AlvoAgenda } from '@/components/agenda/useMoverAgendamento';
import { Modal } from '@/components/ui/Modal';

interface Props {
  item: Agendamento;
  alvo: AlvoAgenda;
  onFechar: () => void;
  onEscolher: (copiar: boolean) => void;
}

/** Ao soltar com o dedo, pergunta se o agendamento vai para o novo horário ou ganha uma cópia lá. */
export function ModalMoverOuCopiar({ item, alvo, onFechar, onEscolher }: Props) {
  return (
    <Modal
      onFechar={onFechar}
      rotulo="Mover ou copiar agendamento"
      className="fixed inset-0 z-[60] bg-black/40 flex items-end sm:items-center justify-center p-4"
      onClick={onFechar}
    >
      <div className="bg-white rounded-xl w-full max-w-sm p-4 space-y-3 shadow-lg" onClick={(e) => e.stopPropagation()}>
        <p className="text-sm text-slate-800">
          <strong>{item.paciente_nome}</strong> para {new Date(`${alvo.data}T12:00:00`).toLocaleDateString('pt-BR')} às{' '}
          {alvo.hora}
        </p>
        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={() => onEscolher(false)}
            className="bg-marca-600 hover:bg-marca-700 text-white text-sm font-bold py-2.5 rounded-lg"
          >
            Mover para cá
          </button>
          <button
            type="button"
            onClick={() => onEscolher(true)}
            className="bg-white border border-marca-600 text-marca-700 text-sm font-bold py-2.5 rounded-lg"
          >
            Copiar (manter o original)
          </button>
          <button type="button" onClick={onFechar} className="text-slate-600 text-sm font-semibold py-2">
            Cancelar
          </button>
        </div>
      </div>
    </Modal>
  );
}
