'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, RefreshCw, XCircle } from 'lucide-react';
import type { Situacao } from '@/lib/status';

// Página aberta (sem login) para o usuário saber se uma falha é do SorriGo ou do aparelho dele.
type Resultado = { situacao: Situacao } | { semResposta: true; semInternet: boolean } | null;

export default function PaginaStatus() {
  const [r, setR] = useState<Resultado>(null);
  const [conferindo, setConferindo] = useState(true);

  const conferir = useCallback(async () => {
    setConferindo(true);
    try {
      const resposta = await fetch('/api/publico/status', { cache: 'no-store', signal: AbortSignal.timeout(15_000) });
      if (!resposta.ok) throw new Error();
      setR({ situacao: (await resposta.json()) as Situacao });
    } catch {
      setR({ semResposta: true, semInternet: !navigator.onLine });
    } finally {
      setConferindo(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    conferir();
    const intervalo = setInterval(conferir, 60_000);
    return () => clearInterval(intervalo);
  }, [conferir]);

  const itens = r && 'situacao' in r ? r.situacao.itens : [];
  const tudoBem = itens.length > 0 && itens.every((i) => i.ok);

  return (
    <main className="min-h-screen bg-background text-slate-700 p-4 sm:p-6">
      <div className="max-w-md mx-auto space-y-4">
        <h1 className="text-lg font-bold text-slate-800">Status do SorriGo</h1>

        <div
          role="status"
          className={`rounded-xl border p-4 text-sm font-semibold ${
            !r ? 'border-slate-200 bg-white' : tudoBem ? 'border-emerald-300 bg-emerald-50 text-emerald-800' : 'border-amber-300 bg-amber-50 text-amber-800'
          }`}
        >
          {!r && 'Conferindo...'}
          {r && 'situacao' in r && (tudoBem ? 'Os serviços conferidos estão funcionando.' : 'Há uma falha no sistema agora. Tente de novo em alguns minutos.')}
          {r && 'semResposta' in r &&
            (r.semInternet ? 'Seu aparelho está sem internet.' : 'Não foi possível falar com o SorriGo. Confira sua internet; se outros sites abrem, a falha é nossa.')}
        </div>

        {itens.length > 0 && (
          <ul className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-100">
            {itens.map((i) => (
              <li key={i.nome} className="p-3 flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm text-slate-800">{i.nome}</p>
                  <p className="text-xs text-slate-400">{i.para}</p>
                </div>
                <span className={`flex items-center gap-1 text-xs font-semibold ${i.ok ? 'text-emerald-700' : 'text-red-600'}`}>
                  {i.ok ? <CheckCircle2 size={16} aria-hidden="true" /> : <XCircle size={16} aria-hidden="true" />}
                  {i.ok ? 'Funcionando' : 'Com falha'}
                </span>
              </li>
            ))}
          </ul>
        )}

        {r && 'situacao' in r && (
          <p className="text-xs text-slate-400">
            Conferido às {new Date(r.situacao.em).toLocaleTimeString('pt-BR')}. Atualiza sozinho a cada minuto.
          </p>
        )}

        <p className="text-xs text-slate-500">
          E-mails, pagamentos e prescrição dependem de outros serviços e não são conferidos aqui. Se algo não funciona e
          tudo aparece certo, recarregue a página e avise o suporte, dizendo o que você fazia e a que horas.
        </p>

        <div className="flex items-center gap-4 text-sm">
          <button type="button" onClick={conferir} disabled={conferindo} className="inline-flex items-center gap-1.5 text-marca-700 hover:underline disabled:opacity-50">
            <RefreshCw size={14} /> {conferindo ? 'Conferindo...' : 'Conferir de novo'}
          </button>
          <Link href="/login" className="text-marca-700 hover:underline">Entrar no sistema</Link>
        </div>
      </div>
    </main>
  );
}
