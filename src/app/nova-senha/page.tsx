'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { KeyRound, LogOut } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { problemaNaSenha, SENHA_MINIMA } from '@/lib/seguranca';
import { estadoDoisFatores, ROTA_VERIFICACAO } from '@/lib/doisFatores';
import { Carregando } from '@/components/ui/Carregando';

const CAMPO =
  'w-full rounded-xl border border-stone-200 bg-stone-50/70 py-3 px-4 text-slate-700 focus:border-marca-400 focus:bg-white focus:outline-none focus:ring-4 focus:ring-marca-100';

// Primeiro acesso de quem foi cadastrado pelo admin da clínica (aba Equipe): troca a
// senha provisória por uma que só a pessoa conhece.
export default function NovaSenhaPage() {
  const router = useRouter();
  const [email, setEmail] = useState<string | null>(null);
  const [senha, setSenha] = useState('');
  const [repetir, setRepetir] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    let ativo = true;
    (async () => {
      const { data } = await supabase.auth.getSession();
      if (!ativo) return;
      if (!data.session) {
        router.replace('/login');
        return;
      }
      // O segundo fator vem antes: a troca de senha acontece já com a sessão confirmada.
      if ((await estadoDoisFatores()) !== 'ok') {
        router.replace(ROTA_VERIFICACAO);
        return;
      }
      if (ativo) setEmail(data.session.user.email ?? '');
    })();
    return () => {
      ativo = false;
    };
  }, [router]);

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
    const problema = problemaNaSenha(senha, email ?? '');
    if (problema) return setErro(problema);
    if (senha !== repetir) return setErro('As duas senhas não são iguais.');
    setEnviando(true);
    const { error } = await supabase.auth.updateUser({ password: senha, data: { trocar_senha: false } });
    if (error) {
      setErro(
        /different|same/i.test(error.message)
          ? 'A nova senha precisa ser diferente da provisória.'
          : 'Não foi possível trocar a senha: ' + error.message
      );
      setEnviando(false);
      return;
    }
    router.replace('/agenda');
    router.refresh();
  }

  async function sair() {
    await supabase.auth.signOut();
    router.replace('/login');
  }

  return (
    <div className="flex min-h-dvh items-center justify-center bg-gradient-to-br from-orange-50 via-rose-50 to-marca-100 p-4">
      <main className="w-full max-w-md rounded-3xl bg-white p-8 shadow-2xl shadow-marca-900/10">
        <Image src="/marca/logo.svg" alt="SorriGo — Gestão Odontológica" width={952} height={300} className="mx-auto mb-6 h-14 w-auto" />
        {email === null ? (
          <Carregando texto="Carregando..." className="text-sm text-slate-500" />
        ) : (
          <form onSubmit={salvar} className="space-y-4">
            <div className="flex items-start gap-3">
              <KeyRound className="mt-0.5 shrink-0 text-marca-600" size={22} />
              <div>
                <h1 className="text-lg font-bold text-slate-800">Crie a sua senha</h1>
                <p className="text-sm text-stone-500">
                  Você entrou com a senha provisória que a clínica passou. Escolha agora uma senha só sua.
                </p>
              </div>
            </div>
            <div>
              <label htmlFor="nova-senha" className="mb-1 block text-xs font-bold text-slate-700">Nova senha</label>
              <input id="nova-senha" type="password" autoComplete="new-password" required minLength={SENHA_MINIMA}
                className={CAMPO} value={senha} onChange={(e) => setSenha(e.target.value)} />
              <p className="mt-1 text-xs text-stone-500">Pelo menos {SENHA_MINIMA} caracteres, com letras e números.</p>
            </div>
            <div>
              <label htmlFor="repetir-senha" className="mb-1 block text-xs font-bold text-slate-700">Repita a nova senha</label>
              <input id="repetir-senha" type="password" autoComplete="new-password" required minLength={SENHA_MINIMA}
                className={CAMPO} value={repetir} onChange={(e) => setRepetir(e.target.value)} />
            </div>
            {erro && (
              <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{erro}</div>
            )}
            <button type="submit" disabled={enviando}
              className="w-full rounded-xl bg-marca-600 py-3 text-sm font-bold text-white hover:bg-marca-700 disabled:opacity-50">
              {enviando ? 'Salvando...' : 'Salvar e entrar'}
            </button>
          </form>
        )}
        <button type="button" onClick={sair}
          className="mx-auto mt-6 flex items-center gap-1.5 text-xs text-stone-500 hover:text-slate-700">
          <LogOut size={16} /> Sair
        </button>
      </main>
    </div>
  );
}
