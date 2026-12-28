'use client';

import { useEffect, useState } from 'react';
import { VERSAO_TERMOS } from '@/lib/legal';
import { supabase } from '@/lib/supabase';

async function cabecalho(): Promise<Record<string, string> | null> {
  const { data } = await supabase.auth.getSession();
  return data.session ? { Authorization: `Bearer ${data.session.access_token}` } : null;
}

/** Aviso para o administrador quando os Termos mudam. Não bloqueia o uso. */
export function FaixaTermos() {
  const [pendente, setPendente] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');

  useEffect(() => {
    let ativo = true;
    async function conferir() {
      const h = await cabecalho();
      if (!h) return;
      const r = await fetch('/api/clinicas/termos', { headers: h });
      if (r.ok && ativo) setPendente((await r.json()).pendente === true);
    }
    conferir().catch(() => {});
    return () => {
      ativo = false;
    };
  }, []);

  if (!pendente) return null;

  async function aceitar() {
    setSalvando(true);
    setErro('');
    try {
      const h = await cabecalho();
      if (!h) throw new Error('sessão expirada');
      const r = await fetch('/api/clinicas/termos', {
        method: 'POST',
        headers: { ...h, 'Content-Type': 'application/json' },
        body: JSON.stringify({ versao: VERSAO_TERMOS }),
      });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).erro || 'não foi possível gravar o aceite');
      setPendente(false);
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'não foi possível gravar o aceite');
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div role="region" aria-label="Termos atualizados" className="flex flex-wrap items-center gap-x-3 gap-y-2 bg-amber-50 border-b border-amber-200 px-4 py-2 text-xs text-amber-900">
      <span>
        Atualizamos os{' '}
        <a href="/termos" target="_blank" rel="noopener noreferrer" className="font-semibold underline">Termos de Uso</a>{' '}
        e a{' '}
        <a href="/privacidade" target="_blank" rel="noopener noreferrer" className="font-semibold underline">Política de Privacidade</a>.
      </span>
      <button type="button" onClick={aceitar} disabled={salvando} className="rounded-lg bg-marca-600 px-3 py-1.5 font-semibold text-white hover:bg-marca-700 disabled:opacity-60">
        {salvando ? 'Gravando...' : 'Li e aceito'}
      </button>
      {erro && <span className="text-red-700">{erro}</span>}
    </div>
  );
}
