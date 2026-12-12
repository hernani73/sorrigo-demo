'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { KeyRound } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { problemaNaSenha, SENHA_MINIMA } from '@/lib/seguranca';
import { Carregando } from '@/components/ui/Carregando';

const CAMPO =
  'w-full rounded-xl border border-stone-200 bg-stone-50/70 px-4 py-3 text-slate-700 focus:border-marca-400 focus:bg-white focus:outline-none focus:ring-4 focus:ring-marca-100';

type Etapa = 'carregando' | 'formulario' | 'invalido' | 'sucesso';

export default function RedefinirSenhaPage() {
  const [etapa, setEtapa] = useState<Etapa>('carregando');
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [repetir, setRepetir] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    let ativo = true;
    (async () => {
      const { data, error } = await supabase.auth.getSession();
      if (!ativo) return;
      if (error || !data.session) {
        setEtapa('invalido');
        return;
      }
      setEmail(data.session.user.email ?? '');
      setEtapa('formulario');
    })();
    return () => {
      ativo = false;
    };
  }, []);

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
    const problema = problemaNaSenha(senha, email);
    if (problema) {
      setErro(problema);
      return;
    }
    if (senha !== repetir) {
      setErro('As duas senhas não são iguais.');
      return;
    }

    setEnviando(true);
    let senhaAtualizada = false;
    try {
      const { error } = await supabase.auth.updateUser({ password: senha });
      if (error) {
        setErro('Não foi possível atualizar a senha. Solicite um novo link e tente novamente.');
        return;
      }
      senhaAtualizada = true;

      const { error: erroSaida } = await supabase.auth.signOut({ scope: 'local' });
      if (erroSaida) {
        setErro('Sua senha foi atualizada, mas não foi possível encerrar esta sessão. Saia e entre novamente.');
        setEtapa('sucesso');
        return;
      }
      window.location.replace('/login?senha=atualizada');
    } catch {
      setErro(
        senhaAtualizada
          ? 'Sua senha foi atualizada, mas não foi possível encerrar esta sessão. Saia e entre novamente.'
          : 'Falha de conexão. Não foi possível atualizar a senha.'
      );
      if (senhaAtualizada) setEtapa('sucesso');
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

        {etapa === 'carregando' && (
          <Carregando texto="Conferindo o link de redefinição..." className="text-sm text-slate-500" />
        )}

        {etapa === 'invalido' && (
          <div className="space-y-4">
            <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
              Este link expirou ou já foi usado. Solicite um novo link para redefinir sua senha.
            </div>
            <Link href="/recuperar-senha" className="block text-center text-sm font-semibold text-marca-600 hover:underline">
              Solicitar novo link
            </Link>
          </div>
        )}

        {etapa === 'formulario' && (
          <form onSubmit={salvar} className="space-y-4">
            <div className="flex items-start gap-3">
              <KeyRound className="mt-0.5 shrink-0 text-marca-600" size={22} />
              <div>
                <h1 className="text-lg font-bold text-slate-800">Crie uma nova senha</h1>
                <p className="text-sm text-stone-500">Escolha uma senha segura para acessar sua conta.</p>
              </div>
            </div>
            <div>
              <label htmlFor="nova-senha" className="mb-1 block text-xs font-bold text-slate-700">
                Nova senha
              </label>
              <input
                id="nova-senha"
                type="password"
                autoComplete="new-password"
                required
                minLength={SENHA_MINIMA}
                className={CAMPO}
                value={senha}
                onChange={(e) => setSenha(e.target.value)}
              />
              <p className="mt-1 text-xs text-stone-500">
                Pelo menos {SENHA_MINIMA} caracteres, com letras e números.
              </p>
            </div>
            <div>
              <label htmlFor="repetir-senha" className="mb-1 block text-xs font-bold text-slate-700">
                Repita a nova senha
              </label>
              <input
                id="repetir-senha"
                type="password"
                autoComplete="new-password"
                required
                minLength={SENHA_MINIMA}
                className={CAMPO}
                value={repetir}
                onChange={(e) => setRepetir(e.target.value)}
              />
            </div>
            {erro && (
              <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
                {erro}
              </div>
            )}
            <button
              type="submit"
              disabled={enviando}
              className="w-full rounded-xl bg-marca-600 py-3 text-sm font-semibold text-white hover:bg-marca-700 disabled:opacity-50"
            >
              {enviando ? 'Salvando...' : 'Salvar nova senha'}
            </button>
          </form>
        )}

        {etapa === 'sucesso' && (
          <div className="space-y-4">
            <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-700">
              Senha atualizada.
            </p>
            {erro && (
              <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
                {erro}
              </p>
            )}
            <Link href="/login" className="block text-center text-sm font-semibold text-marca-600 hover:underline">
              Ir para o login
            </Link>
          </div>
        )}
      </main>
    </div>
  );
}
