'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { AlertTriangle, RotateCcw } from 'lucide-react';

/** Mostrado quando uma tela quebra: o resto do sistema (menu, barra) continua de pé. */
export default function ErroTela({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  const codigo = error instanceof Error && 'digest' in error ? String(error.digest) : null;

  return (
    <div className="flex min-h-[60vh] items-center justify-center p-6">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-red-100 text-red-600">
          <AlertTriangle className="h-6 w-6" aria-hidden="true" />
        </span>
        <h1 className="mt-4 text-lg font-semibold text-slate-900">Algo deu errado nesta tela</h1>
        <p className="mt-2 text-sm text-slate-600">
          Seus dados estão salvos. Tente de novo; se o problema continuar, recarregue a página ou volte para a agenda.
        </p>
        {codigo && <p className="mt-2 text-xs text-slate-400">Código do erro: {codigo}</p>}
        <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-center">
          <button
            type="button"
            onClick={() => retry()}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-marca-600 px-4 py-2 text-sm font-medium text-white hover:bg-marca-700"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            Tentar de novo
          </button>
          <Link
            href="/agenda"
            className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Ir para a agenda
          </Link>
        </div>
        <a href="/status" target="_blank" rel="noopener noreferrer" className="mt-4 inline-block text-xs text-marca-700 hover:underline">
          Ver se há uma falha no sistema
        </a>
      </div>
    </div>
  );
}
