"use client";

import { useState } from "react";
import { arquivarPacienteNoServidor } from "@/lib/arquivarPaciente";
import { Modal } from '@/components/ui/Modal';

type Props = {
  pacienteId: string;
  pacienteNome: string;
  arquivado: boolean;
  onAlterado: () => void;
};

// Arquiva o paciente (sai das listas e da agenda) ou reativa um arquivado.
// O prontuário nunca é apagado: o dentista é obrigado a guardá-lo.
export default function ArquivarPacienteButton({ pacienteId, pacienteNome, arquivado, onAlterado }: Props) {
  const [aberto, setAberto] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  function fechar() {
    if (salvando) return;
    setAberto(false);
    setMotivo("");
    setErro(null);
  }

  async function confirmar() {
    setSalvando(true);
    setErro(null);
    try {
      await arquivarPacienteNoServidor(pacienteId, !arquivado, motivo);
      setSalvando(false);
      setAberto(false);
      setMotivo("");
      onAlterado();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Erro inesperado.");
      setSalvando(false);
    }
  }

  if (arquivado) {
    return (
      <div className="flex flex-col items-end gap-1">
        <button
          type="button"
          onClick={confirmar}
          disabled={salvando}
          className="rounded-md border border-marca-300 px-3 py-1.5 text-sm font-medium text-marca-700 hover:bg-marca-50 disabled:opacity-50"
        >
          {salvando ? "Reativando..." : "Reativar paciente"}
        </button>
        {erro && <p className="text-xs text-red-600">{erro}</p>}
      </div>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setAberto(true)}
        className="rounded-md border border-amber-300 px-3 py-1.5 text-sm font-medium text-amber-700 hover:bg-amber-50"
      >
        Arquivar paciente
      </button>

      {aberto && (
        <Modal onFechar={fechar} rotulo="Arquivar paciente"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={fechar}
        >
          <div
            className="w-full max-w-md rounded-lg bg-white p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-lg font-semibold text-slate-800">Arquivar paciente</h2>
            <p className="mt-2 text-sm text-slate-700">
              <strong>{pacienteNome}</strong> sai da lista de pacientes e da agenda. O prontuário,
              os exames e as fotos continuam guardados, como exige o Código de Ética
              Odontológica, e o paciente pode ser reativado a qualquer momento.
            </p>

            <label className="mt-4 block text-sm text-slate-700">
              Motivo (opcional)
              <input
                type="text"
                value={motivo}
                onChange={(e) => setMotivo(e.target.value)}
                maxLength={500}
                placeholder="Ex.: mudou de cidade, cadastro duplicado"
                autoFocus
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              />
            </label>

            {erro && <p className="mt-3 text-sm text-red-600">{erro}</p>}

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={fechar}
                disabled={salvando}
                className="rounded-md border border-slate-300 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={confirmar}
                disabled={salvando}
                className="rounded-md bg-amber-600 px-4 py-2 text-sm font-medium text-white hover:bg-amber-700 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {salvando ? "Arquivando..." : "Arquivar"}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
