'use client';

import { AlertCircle, RefreshCw } from 'lucide-react';

interface Props {
  mensagem: string;
  onTentar: () => void;
  carregando?: boolean;
  compacto?: boolean;
}

export function ErroConsulta({ mensagem, onTentar, carregando = false, compacto = false }: Props) {
  return (
    <div
      role="alert"
      className={`flex flex-col gap-3 rounded-xl border border-red-200 bg-red-50 text-red-900 sm:flex-row sm:items-center sm:justify-between ${
        compacto ? 'px-3 py-2 text-xs' : 'p-5 text-sm'
      }`}
    >
      <div className="flex min-w-0 items-start gap-2.5">
        <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
        <p className="min-w-0 break-words">{mensagem}</p>
      </div>
      <button
        type="button"
        onClick={onTentar}
        disabled={carregando}
        className="inline-flex shrink-0 items-center justify-center gap-1.5 self-start rounded-lg border border-red-300 bg-white px-3 py-1.5 font-semibold text-red-800 hover:bg-red-100 disabled:cursor-wait disabled:opacity-60 sm:self-auto"
      >
        <RefreshCw className={`h-4 w-4 ${carregando ? 'animate-spin' : ''}`} aria-hidden="true" />
        {carregando ? 'Tentando...' : 'Tentar novamente'}
      </button>
    </div>
  );
}
