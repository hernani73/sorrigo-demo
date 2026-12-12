"use client";

import { useState } from "react";
import { excluirPacienteNoServidor } from "@/lib/arquivarPaciente";
import { Modal } from '@/components/ui/Modal';

type Props = {
  pacienteId: string;
  pacienteNome: string;
  aberto: boolean;
  onFechar: () => void;
  onExcluido: () => void;
};

// Exclusão definitiva com confirmação dupla:
//   1ª etapa: aviso do que será apagado e do que fica guardado no histórico (guarda legal),
//   com a alternativa de arquivar;
//   2ª etapa: marcar que entendeu e digitar o nome do paciente.
// O servidor confere as duas coisas de novo antes de apagar.
export default function ExcluirPacienteModal({ pacienteId, pacienteNome, aberto, onFechar, onExcluido }: Props) {
  const [etapa, setEtapa] = useState<1 | 2>(1);
  const [entendi, setEntendi] = useState(false);
  const [confirmacao, setConfirmacao] = useState("");
  const [excluindo, setExcluindo] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const norm = (s: string) => s.normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase();
  const podeExcluir = entendi && norm(confirmacao) === norm(pacienteNome) && !excluindo;

  function fechar() {
    if (excluindo) return;
    setEtapa(1);
    setEntendi(false);
    setConfirmacao("");
    setErro(null);
    onFechar();
  }

  async function excluir() {
    setExcluindo(true);
    setErro(null);
    try {
      await excluirPacienteNoServidor(pacienteId, confirmacao);
      setExcluindo(false);
      setEtapa(1);
      setEntendi(false);
      setConfirmacao("");
      onExcluido();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Erro inesperado.");
      setExcluindo(false);
    }
  }

  if (!aberto) return null;

  return (
    <Modal onFechar={fechar} rotulo="Excluir paciente" className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={fechar}>
      <div className="w-full max-w-md rounded-lg bg-white p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <p className="text-xs font-semibold uppercase text-slate-400">Confirmação {etapa} de 2</p>
        <h2 className="text-lg font-semibold text-red-600">Excluir paciente definitivamente</h2>

        {etapa === 1 ? (
          <>
            <p className="mt-2 text-sm text-slate-700">
              Você vai tirar <strong>{pacienteNome}</strong> do sistema: a ficha, o odontograma, a anamnese, os
              exames, as fotos, o financeiro, os orçamentos e a agenda deixam de aparecer.{" "}
              <strong>Isso não pode ser desfeito.</strong>
            </p>
            <p className="mt-3 rounded-md bg-slate-100 p-3 text-xs text-slate-700">
              <strong>Uma cópia completa continua guardada no histórico do prontuário</strong>, com quem excluiu e
              quando, porque a lei obriga a guardar o prontuário (Lei 13.787/2018, mínimo de 20 anos). Essa cópia não
              aparece nas telas e não pode ser apagada pela clínica. Se o paciente pediu a eliminação dos dados,
              explique a ele que o prontuário fica guardado durante o prazo legal (LGPD, art. 16, I).
            </p>
            <p className="mt-3 rounded-md bg-amber-50 p-3 text-xs text-amber-800">
              Atenção: o Código de Ética Odontológica e a Lei 13.787/2018 exigem guardar o prontuário (mínimo de 20
              anos desde o último registro). Se você só quer tirar o paciente das listas e da agenda,{" "}
              <strong>arquive</strong> em vez de excluir: os dados continuam guardados.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={fechar} className="rounded-md border border-slate-300 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50">
                Cancelar
              </button>
              <button type="button" onClick={() => setEtapa(2)} className="rounded-md bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700">
                Quero excluir, continuar
              </button>
            </div>
          </>
        ) : (
          <>
            <label className="mt-3 flex items-start gap-2 text-sm text-slate-700">
              <input type="checkbox" className="mt-1" checked={entendi} onChange={(e) => setEntendi(e.target.checked)} />
              Entendi que o paciente sai do sistema sem volta, e que a cópia do histórico do prontuário continua
              guardada pelo prazo legal.
            </label>
            <label className="mt-4 block text-sm text-slate-700">
              Para confirmar, digite o nome do paciente exatamente como aparece abaixo:
              <span className="mt-1 block select-all rounded-md bg-slate-100 px-3 py-2 font-mono text-sm text-slate-900">{pacienteNome}</span>
              <input
                type="text"
                value={confirmacao}
                onChange={(e) => setConfirmacao(e.target.value)}
                placeholder={pacienteNome}
                autoFocus
                className="mt-2 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              />
            </label>
            {confirmacao.trim() !== "" && norm(confirmacao) !== norm(pacienteNome) && (
              <p className="mt-2 text-xs text-amber-700">O nome digitado ainda não confere com o do paciente (espaços e acentos contam).</p>
            )}
            {erro && <p className="mt-3 text-sm text-red-600">{erro}</p>}
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={fechar} disabled={excluindo} className="rounded-md border border-slate-300 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50">
                Cancelar
              </button>
              <button
                type="button"
                onClick={excluir}
                disabled={!podeExcluir}
                className="rounded-md bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {excluindo ? "Excluindo..." : "Excluir definitivamente"}
              </button>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
