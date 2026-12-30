'use client';

import { Carregando } from '@/components/ui/Carregando';
import { Identificacao } from '@/components/legal/Identificacao';
import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { estadoAcesso } from '@/lib/clinica';
import { DEMO_EMAIL, DEMO_SENHA, ENTRADA_AUTOMATICA, MODO_DEMO, rotaInicial } from '@/lib/demo';
import { estadoDoisFatores, ROTA_VERIFICACAO } from '@/lib/doisFatores';
import { marcarAtividade } from '@/lib/inatividade';
import { Lock, Mail, LogIn, Eye, EyeOff, CalendarHeart, Smile, ShieldCheck } from 'lucide-react';

const MSG_NEGADO =
  'Este acesso é exclusivo da equipe da clínica. Se você é paciente, use a área do paciente no site.';

const DESTAQUES = [
  { Icone: CalendarHeart, texto: 'Sua agenda do dia, organizada e à mão' },
  { Icone: Smile, texto: 'Mais tempo para cuidar de cada sorriso' },
  { Icone: ShieldCheck, texto: 'Acesso restrito à equipe autorizada' },
];

const CAMPO =
  'w-full rounded-xl border border-stone-200 bg-stone-50/70 py-3 pl-11 text-sm text-slate-700 transition placeholder:text-stone-400 focus:border-marca-400 focus:bg-white focus:outline-none focus:ring-4 focus:ring-marca-100';

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState(MODO_DEMO ? DEMO_EMAIL : '');
  const [senha, setSenha] = useState(MODO_DEMO ? DEMO_SENHA : '');
  const [verSenha, setVerSenha] = useState(false);
  const [loading, setLoading] = useState(false);
  const [mensagem, setMensagem] = useState<{ tipo: 'erro' | 'sucesso'; texto: string } | null>(null);

  // Vindo do protetor de acesso: a pessoa logou, mas não é da equipe.
  const parametros = useSearchParams();
  const acessoNegado = parametros.get('acesso') === 'negado';
  // Vindo da saída automática (horas sem uso).
  const porInatividade = parametros.get('motivo') === 'inatividade';
  const senhaAtualizada = parametros.get('senha') === 'atualizada';
  const aviso =
    mensagem ??
    (acessoNegado
      ? { tipo: 'erro' as const, texto: MSG_NEGADO }
      : porInatividade
        ? { tipo: 'sucesso' as const, texto: 'Sua sessão foi encerrada depois de horas sem uso. Entre de novo para continuar.' }
        : senhaAtualizada
          ? { tipo: 'sucesso' as const, texto: 'Senha atualizada. Entre com sua nova senha.' }
          : null);

  // Novas contas da equipe são criadas pelo administrador no Supabase
  // (Authentication → Users) e recebem o papel em public.user_roles.
  async function entrar(): Promise<boolean> {
    setLoading(true);
    setMensagem(null);

    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password: senha,
    });

    if (error || !data.user) {
      setLoading(false);
      setMensagem({ tipo: 'erro', texto: 'E-mail ou senha incorretos.' });
      return false;
    }

    const estado = await estadoAcesso();
    if (estado === 'nao_membro') {
      await supabase.auth.signOut();
      setLoading(false);
      setMensagem({ tipo: 'erro', texto: MSG_NEGADO });
      return false;
    }

    marcarAtividade();
    setLoading(false);
    if (estado === 'bloqueado') {
      // Equipe de clínica com trial vencido / assinatura suspensa.
      router.push('/assinatura');
      return true;
    }
    // Segundo fator: código do aplicativo autenticador (ou o cadastro dele, na primeira vez).
    if ((await estadoDoisFatores()) !== 'ok') {
      router.push(ROTA_VERIFICACAO);
      return true;
    }
    router.push(rotaInicial());
    router.refresh();
    return true;
  }

  function handleAutenticacao(e: React.FormEvent) {
    e.preventDefault();
    void entrar();
  }

  // Demonstração: entra sem pedir login. Se algo falhar, mostra o formulário já preenchido.
  const [abrindoDemo, setAbrindoDemo] = useState(ENTRADA_AUTOMATICA && !acessoNegado);
  const tentou = useRef(false);
  useEffect(() => {
    if (!abrindoDemo || tentou.current) return;
    tentou.current = true;
    entrar()
      .then((entrou) => {
        if (!entrou) setAbrindoDemo(false);
      })
      .catch((erro) => {
        console.error('Demonstração: entrada automática falhou', erro);
        setLoading(false);
        setMensagem({ tipo: 'erro', texto: 'Não foi possível abrir a demonstração. Toque em "Entrar" para tentar de novo.' });
        setAbrindoDemo(false);
      });
    // Uma única tentativa, ao abrir a página.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (abrindoDemo) {
    return (
      <div className="flex min-h-dvh w-full flex-col items-center justify-center gap-6 bg-white p-4">
        <Image src="/marca/logo.svg" alt="SorriGo — Gestão Odontológica" width={952} height={300} className="h-16 w-auto" priority />
        <Carregando texto="Abrindo a demonstração..." className="text-sm text-slate-500" />
      </div>
    );
  }

  return (
    <div className="relative flex min-h-dvh w-full items-center justify-center overflow-hidden bg-gradient-to-br from-orange-50 via-rose-50 to-marca-100 p-4">
      {/* Manchas de luz ao fundo */}
      <div aria-hidden className="pointer-events-none absolute -left-24 -top-24 h-80 w-80 rounded-full bg-amber-200/50 blur-3xl" />
      <div aria-hidden className="pointer-events-none absolute -bottom-28 -right-20 h-96 w-96 rounded-full bg-marca-200/60 blur-3xl" />

      <div className="relative grid w-full max-w-md overflow-hidden rounded-3xl bg-white shadow-2xl shadow-marca-900/10 lg:max-w-4xl lg:grid-cols-2">
        {/* Boas-vindas (computador) */}
        <aside className="relative hidden flex-col justify-between overflow-hidden bg-gradient-to-br from-marca-700 via-marca-600 to-marca-500 p-10 text-white lg:flex">
          <div aria-hidden className="absolute -right-16 -top-16 h-56 w-56 rounded-full bg-amber-300/30 blur-2xl" />
          <div aria-hidden className="absolute -bottom-20 -left-16 h-64 w-64 rounded-full bg-rose-300/25 blur-2xl" />

          <Image
            src="/marca/logo-fundo-escuro.svg"
            alt="SorriGo — Gestão Odontológica"
            width={952}
            height={300}
            className="relative h-16 w-auto self-start"
          />

          <div className="relative flex flex-1 flex-col justify-center py-8">
            <h2 className="text-3xl font-bold leading-tight">
              Que bom ter
              <br />
              você aqui.
            </h2>
            {/* Um sorriso desenhado à mão */}
            <svg aria-hidden viewBox="0 0 160 36" className="mt-3 h-8 w-36 text-amber-300">
              <path d="M8 8 C 46 36, 112 36, 152 6" fill="none" stroke="currentColor" strokeWidth="7" strokeLinecap="round" />
            </svg>
            <ul className="mt-8 space-y-4">
              {DESTAQUES.map(({ Icone, texto }) => (
                <li key={texto} className="flex items-center gap-3 text-sm text-marca-50">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/15">
                    <Icone size={18} />
                  </span>
                  {texto}
                </li>
              ))}
            </ul>
          </div>
        </aside>

        {/* Formulário */}
        <main className="flex flex-col justify-center px-7 py-10 sm:px-10">
          <div className="mb-7 text-center lg:text-left">
            <Image
              src="/marca/logo.svg"
              alt="SorriGo — Gestão Odontológica"
              width={952}
              height={300}
              className="mx-auto mb-5 h-16 w-auto lg:hidden"
            />
            <h1 className="text-2xl font-bold tracking-tight text-slate-800">Entre na sua conta</h1>
            <p className="mt-1 text-sm text-stone-500">Acesso para profissionais e equipe da clínica.</p>
          </div>

          <form onSubmit={handleAutenticacao} className="space-y-5">
            {MODO_DEMO && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
                <strong>Demonstração com dados fictícios.</strong> O acesso já vem preenchido: é só clicar em
                &quot;Entrar&quot;. Nenhum e-mail ou mensagem é enviado a pessoas reais.
              </div>
            )}

            {aviso && (
              <div
                role="alert"
                className={`rounded-xl border p-3 text-xs font-medium ${
                  aviso.tipo === 'erro'
                    ? 'border-red-200 bg-red-50 text-red-700'
                    : 'border-emerald-200 bg-emerald-50 text-emerald-700'
                }`}
              >
                {aviso.texto}
              </div>
            )}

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
                  autoComplete="username"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="doutor@clinica.com.br"
                  className={`${CAMPO} pr-4`}
                />
              </div>
            </div>

            <div>
              <label htmlFor="senha" className="mb-1.5 block text-sm font-semibold text-slate-600">
                Senha
              </label>
              <div className="relative">
                <Lock size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-stone-400" />
                <input
                  id="senha"
                  type={verSenha ? 'text' : 'password'}
                  required
                  minLength={6}
                  autoComplete="current-password"
                  value={senha}
                  onChange={(e) => setSenha(e.target.value)}
                  placeholder="Sua senha"
                  className={`${CAMPO} pr-12`}
                />
                <button
                  type="button"
                  onClick={() => setVerSenha((v) => !v)}
                  aria-label={verSenha ? 'Ocultar senha' : 'Mostrar senha'}
                  aria-pressed={verSenha}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-2 text-stone-400 hover:text-marca-600"
                >
                  {verSenha ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>

            <div className="-mt-2 text-right">
              <Link href="/recuperar-senha" className="text-sm font-semibold text-marca-600 hover:underline">
                Esqueci a senha
              </Link>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-marca-600 py-3 text-sm font-semibold text-white shadow-lg shadow-marca-600/25 transition hover:bg-marca-700 disabled:opacity-50"
            >
              <LogIn size={18} />
              {loading ? 'Verificando...' : 'Entrar'}
            </button>

            {!MODO_DEMO && (
              <p className="text-center text-sm text-stone-500">
                Novo por aqui?{' '}
                <a href="/cadastro" className="font-semibold text-marca-600 hover:underline">
                  Cadastre sua clínica
                </a>
              </p>
            )}

            <p className="text-center text-xs text-stone-400">
              <a href="/termos" target="_blank" rel="noopener noreferrer" className="hover:text-marca-600 hover:underline">
                Termos de Uso
              </a>
              {' · '}
              <a href="/privacidade" target="_blank" rel="noopener noreferrer" className="hover:text-marca-600 hover:underline">
                Privacidade (LGPD)
              </a>
              {' · '}
              <a href="/status" target="_blank" rel="noopener noreferrer" className="hover:text-marca-600 hover:underline">
                Status do sistema
              </a>
            </p>
            <Identificacao className="text-center text-stone-400" />
          </form>
        </main>
      </div>
    </div>
  );
}
