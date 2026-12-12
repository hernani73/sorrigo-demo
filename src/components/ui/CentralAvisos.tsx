'use client';

import { useSyncExternalStore } from 'react';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import {
  assinarAvisos,
  estadoAvisos,
  estadoAvisosServidor,
  fecharAviso,
  type TipoAviso,
} from '@/lib/avisos';
import { Modal } from './Modal';

const ESTILO: Record<TipoAviso, { caixa: string; icone: typeof Info }> = {
  sucesso: { caixa: 'border-emerald-200 bg-emerald-50 text-emerald-900', icone: CheckCircle2 },
  erro: { caixa: 'border-red-200 bg-red-50 text-red-900', icone: XCircle },
  info: { caixa: 'border-slate-200 bg-white text-slate-800', icone: Info },
};

/** Desenha os avisos e a janela de confirmação de src/lib/avisos.ts. Monte uma vez no layout raiz. */
export function CentralAvisos() {
  const { avisos, confirmacao } = useSyncExternalStore(assinarAvisos, estadoAvisos, estadoAvisosServidor);

  return (
    <>
      <div
        className="pointer-events-none fixed inset-x-0 bottom-0 z-[10002] flex flex-col items-center gap-2 p-4 sm:items-end"
        aria-live="polite"
        aria-relevant="additions"
      >
        {avisos.map((a) => {
          const { caixa, icone: Icone } = ESTILO[a.tipo];
          return (
            <div
              key={a.id}
              role={a.tipo === 'erro' ? 'alert' : 'status'}
              className={`pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-xl border px-4 py-3 text-sm shadow-lg ${caixa}`}
            >
              <Icone className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
              <p className="flex-1 whitespace-pre-line break-words">{a.mensagem}</p>
              <button
                type="button"
                onClick={() => fecharAviso(a.id)}
                className="-mr-1 rounded p-1 opacity-60 hover:opacity-100"
                aria-label="Fechar aviso"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          );
        })}
      </div>

      {confirmacao && (
        <Modal
          key={confirmacao.id}
          papel="alertdialog"
          aria-labelledby={`confirmacao-${confirmacao.id}-titulo`}
          aria-describedby={`confirmacao-${confirmacao.id}-texto`}
          onFechar={() => confirmacao.responder(false)}
          onClick={(e) => e.target === e.currentTarget && confirmacao.responder(false)}
          className="fixed inset-0 z-[10001] flex items-center justify-center bg-slate-900/50 p-4"
        >
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-start gap-3">
              {confirmacao.perigo && (
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-red-100 text-red-600">
                  <AlertTriangle className="h-5 w-5" aria-hidden="true" />
                </span>
              )}
              <div className="min-w-0 flex-1">
                <h2 id={`confirmacao-${confirmacao.id}-titulo`} className="text-base font-semibold text-slate-900">
                  {confirmacao.titulo ?? (confirmacao.perigo ? 'Tem certeza?' : 'Confirmar')}
                </h2>
                <p
                  id={`confirmacao-${confirmacao.id}-texto`}
                  className="mt-2 whitespace-pre-line break-words text-sm text-slate-600"
                >
                  {confirmacao.mensagem}
                </p>
              </div>
            </div>
            <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                data-autofocus
                onClick={() => confirmacao.responder(false)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                {confirmacao.textoCancelar}
              </button>
              <button
                type="button"
                onClick={() => confirmacao.responder(true)}
                className={`rounded-lg px-4 py-2 text-sm font-medium text-white ${
                  confirmacao.perigo ? 'bg-red-600 hover:bg-red-700' : 'bg-marca-600 hover:bg-marca-700'
                }`}
              >
                {confirmacao.textoConfirmar}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
