'use client';

import { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { Mail } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { urlBase } from '@/lib/publico';

const CAMPO =
  'w-full rounded-xl border border-stone-200 bg-stone-50/70 py-3 pl-11 text-sm text-slate-700 transition placeholder:text-stone-400 focus:border-marca-400 focus:bg-white focus:outline-none focus:ring-4 focus:ring-marca-100';

export default function RecuperarSenhaPage() {
  const [email, setEmail] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [enviado, setEnviado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function solicitarRedefinicao(e: React.FormEvent) {
    e.preventDefault();
    setEnviando(true);
    setErro(null);

    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: `${urlBase()}/redefinir-senha`,
      });
      if (error) {
        setErro('Não foi possível solicitar a redefinição agora. Tente novamente.');
        return;
      }
      setEnviado(true);
    } catch {
      setErro('Falha de conexão. Tente novamente.');
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="flex min-h-dvh items-center justify-center bg-gradient-to-br from-orange-50 via-rose-50 to-marca-100 p-4">
      <main className="w-full max-w-md rounded-3xl bg-white p-8 shadow-2xl shadow-marca-900/10">
        <Image
          src="/marca/logo.svg"
          alt="SorriGo — Gestão Odontológica"
          width={952}
          height={300}
          className="mx-auto mb-6 h-14 w-auto"
        />
        <h1 className="text-xl font-bold text-slate-800">Recuperar senha</h1>
        <p className="mt-1 text-sm text-stone-500">
          Informe seu e-mail para receber um link de redefinição de senha.
        </p>

        {enviado ? (
          <div role="status" className="mt-5 space-y-4">
            <p className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-700">
              Se este e-mail estiver cadastrado, enviaremos um link para redefinir sua senha.
            </p>
            <Link href="/login" className="block text-center text-sm font-semibold text-marca-600 hover:underline">
              Voltar ao login
            </Link>
          </div>
        ) : (
          <form onSubmit={solicitarRedefinicao} className="mt-5 space-y-4">
            <div>
              <label htmlFor="email" className="mb-1.5 block text-sm font-semibold text-slate-600">
                E-mail
              </label>
              <div className="relative">
                <Mail size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-stone-400" />
                <input
                  id="email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="doutor@clinica.com.br"
                  className={`${CAMPO} pr-4`}
                />
              </div>
            </div>
            {erro && (
              <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
                {erro}
              </div>
            )}
            <button
              type="submit"
              disabled={enviando}
              className="w-full rounded-xl bg-marca-600 py-3 text-sm font-semibold text-white shadow-lg shadow-marca-600/25 transition hover:bg-marca-700 disabled:opacity-50"
            >
              {enviando ? 'Enviando...' : 'Enviar link de recuperação'}
            </button>
            <Link href="/login" className="block text-center text-sm font-semibold text-stone-500 hover:text-marca-600">
              Voltar ao login
            </Link>
          </form>
        )}
      </main>
    </div>
  );
}
