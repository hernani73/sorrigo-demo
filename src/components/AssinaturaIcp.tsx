'use client';

import { useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { supabase } from '@/lib/supabase';

interface Props {
  titulo: string;
  cabecalho?: string;
  texto: string;
}

export const CHAVE_RASCUNHO = 'sorrigo.icp_rascunho';

/**
 * Assina o documento com certificado ICP-Brasil (e-CPF / e-CNPJ) e baixa o PDF assinado.
 *  - A1: arquivo .pfx e senha, usados só nesta assinatura, sem ficar gravados.
 *  - Nuvem: BirdID ou outro certificado em nuvem; o titular confirma no provedor.
 */
export function AssinaturaIcp({ titulo, cabecalho, texto }: Props) {
  const [modo, setModo] = useState<'A1' | 'NUVEM'>('A1');
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [senha, setSenha] = useState('');
  const [otp, setOtp] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [msg, setMsg] = useState<{ tipo: 'erro' | 'ok'; texto: string } | null>(null);

  const pronto = titulo.trim() !== '' && texto.trim() !== '';

  async function token() {
    const { data } = await supabase.auth.getSession();
    if (!data.session) throw new Error('Sessão expirada. Entre novamente.');
    return data.session.access_token;
  }

  async function baixar(res: Response) {
    if (!res.ok) {
      const corpo = await res.json().catch(() => ({}));
      throw new Error(corpo.error ?? 'Não foi possível assinar.');
    }
    const url = URL.createObjectURL(await res.blob());
    const a = document.createElement('a');
    a.href = url;
    a.download = `${titulo.replace(/[^\w-]+/g, '_')}-assinado.pdf`;
    a.click();
    URL.revokeObjectURL(url);
    setMsg({ tipo: 'ok', texto: 'Documento assinado. O PDF foi baixado.' });
  }

  async function assinar() {
    setOcupado(true);
    setMsg(null);
    try {
      const auth = { Authorization: `Bearer ${await token()}` };
      if (modo === 'A1') {
        if (!arquivo || !senha) throw new Error('Escolha o certificado (.pfx) e digite a senha.');
        const form = new FormData();
        form.set('certificado', arquivo);
        form.set('senha', senha);
        form.set('titulo', titulo);
        form.set('texto', texto);
        if (cabecalho) form.set('cabecalho', cabecalho);
        await baixar(await fetch('/api/assinatura-icp/a1', { method: 'POST', headers: auth, body: form }));
        setSenha('');
      } else {
        await baixar(
          await fetch('/api/assinatura-icp/nuvem/assinar', {
            method: 'POST',
            headers: { ...auth, 'Content-Type': 'application/json' },
            body: JSON.stringify({ titulo, texto, cabecalho, otp: otp || undefined }),
          })
        );
      }
    } catch (e) {
      setMsg({ tipo: 'erro', texto: e instanceof Error ? e.message : 'Erro inesperado.' });
    }
    setOcupado(false);
  }

  async function autorizarNuvem() {
    setOcupado(true);
    setMsg(null);
    try {
      const res = await fetch('/api/assinatura-icp/nuvem/autorizar', {
        method: 'POST',
        headers: { Authorization: `Bearer ${await token()}` },
      });
      const corpo = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(res.status === 501 ? 'A assinatura em nuvem ainda não foi configurada.' : corpo.error);
      // O provedor leva o titular para fora do sistema: guarda o texto para continuar na volta.
      sessionStorage.setItem(CHAVE_RASCUNHO, JSON.stringify({ titulo, cabecalho, texto }));
      window.location.href = corpo.url;
    } catch (e) {
      setMsg({ tipo: 'erro', texto: e instanceof Error ? e.message : 'Erro inesperado.' });
      setOcupado(false);
    }
  }

  return (
    <div className="space-y-3 rounded-lg border border-slate-200 bg-white p-4">
      <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-800">
        <ShieldCheck size={20} className="text-marca-600" /> Assinatura com certificado ICP-Brasil (e-CPF / e-CNPJ)
      </h3>

      <div className="grid grid-cols-2 gap-2 rounded-lg bg-slate-100 p-1 text-xs font-bold">
        {(['A1', 'NUVEM'] as const).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => setModo(m)}
            className={`rounded-md py-2 ${modo === m ? 'bg-marca-600 text-white' : 'text-slate-600'}`}
          >
            {m === 'A1' ? 'Certificado A1 (arquivo)' : 'Nuvem (BirdID)'}
          </button>
        ))}
      </div>

      {modo === 'A1' ? (
        <div className="space-y-2">
          <input type="file" accept=".pfx,.p12" onChange={(e) => setArquivo(e.target.files?.[0] ?? null)} className="block w-full text-xs" />
          <input
            type="password"
            value={senha}
            onChange={(e) => setSenha(e.target.value)}
            placeholder="Senha do certificado"
            autoComplete="off"
            className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm"
          />
          <p className="text-xs text-slate-500">O arquivo e a senha são usados só agora, na memória do servidor, e não ficam guardados.</p>
        </div>
      ) : (
        <div className="space-y-2">
          <p className="text-xs text-slate-600">
            1) Autorize o acesso ao seu certificado no provedor. 2) Volte e clique em Assinar; confirme no aplicativo se pedir.
          </p>
          <button type="button" onClick={autorizarNuvem} disabled={ocupado || !pronto} className="rounded-md border border-marca-300 px-3 py-1.5 text-sm font-medium text-marca-700 hover:bg-marca-50 disabled:opacity-40">
            Autorizar certificado em nuvem
          </button>
          <input
            type="text"
            value={otp}
            onChange={(e) => setOtp(e.target.value)}
            placeholder="Código OTP (se o provedor pedir)"
            inputMode="numeric"
            maxLength={20}
            className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm"
          />
        </div>
      )}

      <button
        type="button"
        onClick={assinar}
        disabled={ocupado || !pronto}
        className="w-full rounded-lg bg-slate-900 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-40"
      >
        {ocupado ? 'Assinando...' : 'Assinar e baixar PDF'}
      </button>
      {msg && <p className={`text-sm ${msg.tipo === 'erro' ? 'text-red-600' : 'text-emerald-700'}`}>{msg.texto}</p>}
    </div>
  );
}
