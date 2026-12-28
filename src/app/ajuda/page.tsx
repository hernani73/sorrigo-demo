'use client';

import { useState } from 'react';
import { ContatoPrivacidade } from '@/components/legal/PaginaLegal';
import { MENSAGEM_MAX, PERGUNTAS, TIPOS_MENSAGEM, type TipoMensagem, validarMensagem } from '@/lib/ajuda';
import { supabase } from '@/lib/supabase';

export default function AjudaPage() {
  const [tipo, setTipo] = useState<TipoMensagem>('Dúvida');
  const [mensagem, setMensagem] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null);

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    const dados = validarMensagem(tipo, mensagem);
    if ('erro' in dados) return setAviso({ ok: false, texto: dados.erro });
    setEnviando(true);
    setAviso(null);
    try {
      const { data } = await supabase.auth.getSession();
      const r = await fetch('/api/ajuda', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session?.access_token ?? ''}` },
        body: JSON.stringify(dados),
      });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).erro || 'não foi possível enviar');
      setMensagem('');
      setAviso({ ok: true, texto: 'Mensagem enviada. A resposta vai para o seu e-mail de acesso.' });
    } catch (erro) {
      setAviso({ ok: false, texto: erro instanceof Error ? erro.message : 'não foi possível enviar' });
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl p-4 sm:p-6 space-y-8">
      <section>
        <h1 className="text-xl font-bold text-slate-900">Ajuda</h1>
        <h2 className="mt-4 mb-2 text-sm font-bold text-slate-700">Dúvidas mais comuns</h2>
        <div className="divide-y divide-slate-200 rounded-xl border border-slate-200">
          {PERGUNTAS.map(({ p, r }) => (
            <details key={p} className="px-4 py-3">
              <summary className="cursor-pointer text-sm font-semibold text-slate-800">{p}</summary>
              <p className="mt-2 text-sm text-slate-600">{r}</p>
            </details>
          ))}
        </div>
      </section>

      <form onSubmit={enviar} className="space-y-3">
        <h2 className="text-sm font-bold text-slate-700">Envie sua dúvida, comentário ou crítica</h2>
        <label className="block text-xs font-semibold text-slate-600">
          Tipo
          <select value={tipo} onChange={(e) => setTipo(e.target.value as TipoMensagem)} className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
            {TIPOS_MENSAGEM.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </label>
        <label className="block text-xs font-semibold text-slate-600">
          Mensagem
          <textarea required rows={5} maxLength={MENSAGEM_MAX} value={mensagem} onChange={(e) => setMensagem(e.target.value)} className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal" />
        </label>
        <p className="text-xs text-slate-500">Não escreva nomes nem dados de saúde de pacientes.</p>
        <button type="submit" disabled={enviando} className="rounded-lg bg-marca-600 px-4 py-2 text-sm font-semibold text-white hover:bg-marca-700 disabled:opacity-60">
          {enviando ? 'Enviando...' : 'Enviar'}
        </button>
        {aviso && (
          <p role="status" className={`text-sm ${aviso.ok ? 'text-emerald-700' : 'text-red-700'}`}>
            {aviso.texto}
          </p>
        )}
        <p className="text-xs text-slate-500">
          Se preferir, escreva para <ContatoPrivacidade />.
        </p>
      </form>
    </div>
  );
}
