import type { ReactNode } from 'react';
import { CONTATO_PRIVACIDADE, VERSAO_TERMOS, dataBRDaVersao } from '@/lib/legal';

export function PaginaLegal({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <main className="min-h-screen bg-slate-50 py-10 px-4">
      <article className="mx-auto max-w-3xl rounded-2xl bg-white p-6 sm:p-10 shadow-sm border border-slate-200 text-slate-700 leading-relaxed text-sm">
        <a href="/login" className="text-xs font-semibold text-marca-600 hover:underline">
          ← Voltar
        </a>
        <h1 className="mt-4 text-2xl font-bold text-slate-900">{titulo}</h1>
        <p className="mt-1 text-xs text-slate-500">Versão de {dataBRDaVersao(VERSAO_TERMOS)}</p>
        <div className="mt-6 space-y-6 [&_h2]:text-base [&_h2]:font-bold [&_h2]:text-slate-900 [&_h2]:mb-2 [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:space-y-1 [&_a]:text-marca-600 [&_a]:underline">
          {children}
        </div>
        <footer className="mt-10 border-t border-slate-200 pt-4 text-xs text-slate-500">
          <a href="/termos">Termos de Uso</a> · <a href="/privacidade">Política de Privacidade</a>
          {CONTATO_PRIVACIDADE && (
            <>
              {' '}
              · Privacidade: <a href={`mailto:${CONTATO_PRIVACIDADE}`}>{CONTATO_PRIVACIDADE}</a>
            </>
          )}
        </footer>
      </article>
    </main>
  );
}

export function ContatoPrivacidade() {
  return CONTATO_PRIVACIDADE ? (
    <a href={`mailto:${CONTATO_PRIVACIDADE}`}>{CONTATO_PRIVACIDADE}</a>
  ) : (
    <span>o canal de suporte informado no momento do cadastro</span>
  );
}
