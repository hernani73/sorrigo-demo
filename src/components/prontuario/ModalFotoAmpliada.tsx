'use client';

import { Camera, Image as ImageIcon, Trash2, X } from 'lucide-react';
import { ImgPrivada } from '@/components/ArquivoPrivado';
import { Modal } from '@/components/ui/Modal';

interface ModalFotoAmpliadaProps {
  nome: string;
  fotoUrl: string;
  onFechar: () => void;
  onRemover: () => void;
  onCamera: () => void;
  onGaleria: () => void;
}

/** Foto do paciente em tamanho grande, com atalhos para trocar ou remover. */
export function ModalFotoAmpliada({
  nome,
  fotoUrl,
  onFechar,
  onRemover,
  onCamera,
  onGaleria,
}: ModalFotoAmpliadaProps) {
  return (
    <Modal onFechar={onFechar} rotulo="Foto ampliada"
      onClick={onFechar}
      className="fixed inset-0 bg-black/80 flex items-center justify-center z-50 p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative max-w-lg w-full bg-white rounded-xl overflow-hidden shadow-2xl"
      >
        <div className="flex items-center justify-between px-4 py-2.5 border-b bg-slate-50">
          <span className="text-xs font-semibold text-slate-700">{nome}</span>
          <button
            type="button"
            onClick={onFechar}
            className="text-slate-400 hover:text-slate-600 p-1 rounded"
          >
            <X size={22} />
          </button>
        </div>

        <div className="bg-slate-900 flex items-center justify-center max-h-[70vh] overflow-hidden">
          { }
          <ImgPrivada
            src={fotoUrl}
            alt={`Foto de ${nome}`}
            className="w-full h-auto max-h-[70vh] object-contain"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 bg-slate-50 border-t text-xs">
          <button
            type="button"
            onClick={onRemover}
            className="px-3 py-1.5 font-medium text-red-600 hover:bg-red-50 rounded flex items-center gap-1.5"
          >
            <Trash2 size={18} />
            Remover foto
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onCamera}
              className="px-3 py-1.5 font-medium text-marca-700 hover:bg-marca-50 rounded flex items-center gap-1.5"
            >
              <Camera size={18} />
              Câmera
            </button>
            <button
              type="button"
              onClick={onGaleria}
              className="px-3 py-1.5 font-medium text-marca-600 hover:bg-marca-50 rounded flex items-center gap-1.5"
            >
              <ImageIcon size={18} />
              Galeria
            </button>
            <button
              type="button"
              onClick={onFechar}
              className="px-3.5 py-1.5 font-medium bg-slate-800 text-white hover:bg-slate-900 rounded"
            >
              Fechar
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
