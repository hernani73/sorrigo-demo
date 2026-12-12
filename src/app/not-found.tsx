import Link from 'next/link';
import { SearchX } from 'lucide-react';

export default function NaoEncontrado() {
  return (
    <div className="flex min-h-[60vh] items-center justify-center p-6">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-500">
          <SearchX className="h-6 w-6" aria-hidden="true" />
        </span>
        <h1 className="mt-4 text-lg font-semibold text-slate-900">Página não encontrada</h1>
        <p className="mt-2 text-sm text-slate-600">O endereço pode ter mudado ou o link está incompleto.</p>
        <Link
          href="/agenda"
          className="mt-6 inline-block rounded-lg bg-marca-600 px-4 py-2 text-sm font-medium text-white hover:bg-marca-700"
        >
          Ir para a agenda
        </Link>
      </div>
    </div>
  );
}
