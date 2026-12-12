'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { KeyRound, LogOut, ShieldCheck, Smartphone } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import {
  confirmarCodigo,
  estadoDoisFatores,
  fatorVerificado,
  iniciarCadastro,
} from '@/lib/doisFatores';
import { Carregando } from '@/components/ui/Carregando';
import { marcarAtividade } from '@/lib/inatividade';

type Etapa =
  | { tipo: 'carregando' }
  | { tipo: 'verificar'; fatorId: string }
  | { tipo: 'cadastrar'; fatorId: string; qrCode: string; segredo: string }
  | { tipo: 'erro'; texto: string };

const CAMPO =
  'w-full rounded-xl border border-stone-200 bg-stone-50/70 py-3 px-4 text-center font-mono text-lg tracking-[0.4em] text-slate-700 focus:border-marca-400 focus:bg-white focus:outline-none focus:ring-4 focus:ring-marca-100';

// Segundo fator: quem ainda não tem o aplicativo autenticador cadastra aqui (QR code);
// quem já tem digita o código de 6 dígitos. Sem isso, o banco não devolve dados.
export default function VerificacaoPage() {
  const router = useRouter();
  const [etapa, setEtapa] = useState<Etapa>({ tipo: 'carregando' });
  const [codigo, setCodigo] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    let ativo = true;
    (async () => {
      const { data } = await supabase.auth.getSession();
      if (!data.session) {
        router.replace('/login');
        return;
      }
      const estado = await estadoDoisFatores();
      if (!ativo) return;
      if (estado === 'ok') {
        router.replace('/agenda');
        return;
      }
      try {
        if (estado === 'verificar') {
          const fatorId = await fatorVerificado();
          if (fatorId) {
            if (ativo) setEtapa({ tipo: 'verificar', fatorId });
            return;
          }
        }
        const novo = await iniciarCadastro();
        if (ativo) setEtapa({ tipo: 'cadastrar', ...novo });
      } catch (e) {
        if (ativo) setEtapa({ tipo: 'erro', texto: e instanceof Error ? e.message : 'Erro inesperado.' });
      }
    })();
    return () => {
      ativo = false;
    };
  }, [router]);

  async function confirmar(e: React.FormEvent) {
    e.preventDefault();
    if (etapa.tipo !== 'verificar' && etapa.tipo !== 'cadastrar') return;
    setEnviando(true);
    setErro(null);
    try {
      await confirmarCodigo(etapa.fatorId, codigo);
      marcarAtividade();
      router.replace('/agenda');
      router.refresh();
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Erro inesperado.');
      setEnviando(false);
    }
  }

  async function sair() {
    await supabase.auth.signOut();
    router.replace('/login');
  }

  return (
    <div className="flex min-h-dvh items-center justify-center bg-gradient-to-br from-orange-50 via-rose-50 to-marca-100 p-4">
      <main className="w-full max-w-md rounded-3xl bg-white p-8 shadow-2xl shadow-marca-900/10">
        <Image src="/marca/logo.svg" alt="SorriGo — Gestão Odontológica" width={952} height={300} className="mx-auto mb-6 h-14 w-auto" />

        {etapa.tipo === 'carregando' && <Carregando texto="Conferindo a segurança da conta..." className="text-sm text-slate-500" />}

        {etapa.tipo === 'erro' && (
          <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            Não foi possível abrir a verificação: {etapa.texto}
          </div>
        )}

        {etapa.tipo === 'cadastrar' && (
          <div className="space-y-4">
            <div className="flex items-start gap-3">
              <ShieldCheck className="mt-0.5 shrink-0 text-marca-600" size={22} />
              <div>
                <h1 className="text-lg font-bold text-slate-800">Proteja a sua conta</h1>
                <p className="text-sm text-stone-500">
                  Os prontuários são dados de saúde. Além da senha, o acesso passa a pedir um código do seu celular.
                </p>
              </div>
            </div>
            <ol className="space-y-2 text-sm text-slate-700">
              <li className="flex gap-2">
                <Smartphone size={18} className="mt-0.5 shrink-0 text-stone-400" />
                <span>
                  1. Instale um aplicativo autenticador no celular (Google Authenticator, Microsoft Authenticator ou
                  1Password).
                </span>
              </li>
              <li className="flex gap-2">
                <KeyRound size={18} className="mt-0.5 shrink-0 text-stone-400" />
                <span>2. No aplicativo, leia o QR code abaixo e digite o código de 6 dígitos que aparecer.</span>
              </li>
            </ol>
            {/* O Supabase devolve o QR code como imagem SVG em data URL. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={etapa.qrCode} alt="QR code para o aplicativo autenticador" className="mx-auto h-48 w-48" />
            <details className="text-xs text-stone-500">
              <summary className="cursor-pointer">Não consegue ler o QR code?</summary>
              <p className="mt-1">Digite esta chave no aplicativo:</p>
              <code className="mt-1 block select-all break-all rounded bg-stone-100 p-2 text-slate-700">{etapa.segredo}</code>
            </details>
          </div>
        )}

        {etapa.tipo === 'verificar' && (
          <div className="flex items-start gap-3">
            <ShieldCheck className="mt-0.5 shrink-0 text-marca-600" size={22} />
            <div>
              <h1 className="text-lg font-bold text-slate-800">Código de verificação</h1>
              <p className="text-sm text-stone-500">Abra o aplicativo autenticador no celular e digite o código do SorriGo.</p>
            </div>
          </div>
        )}

        {(etapa.tipo === 'verificar' || etapa.tipo === 'cadastrar') && (
          <form onSubmit={confirmar} className="mt-5 space-y-4">
            {erro && (
              <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-700">
                {erro}
              </div>
            )}
            <label htmlFor="codigo" className="sr-only">
              Código de 6 dígitos
            </label>
            <input
              id="codigo"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9 ]{6,7}"
              maxLength={7}
              required
              autoFocus
              value={codigo}
              onChange={(e) => setCodigo(e.target.value)}
              placeholder="000000"
              className={CAMPO}
            />
            <button
              type="submit"
              disabled={enviando}
              className="w-full rounded-xl bg-marca-600 py-3 text-sm font-semibold text-white shadow-lg shadow-marca-600/25 transition hover:bg-marca-700 disabled:opacity-50"
            >
              {enviando ? 'Conferindo...' : 'Confirmar'}
            </button>
            {etapa.tipo === 'verificar' && (
              <p className="text-center text-xs text-stone-500">
                Perdeu o celular? Peça ao administrador do SorriGo para remover o aplicativo antigo da sua conta.
              </p>
            )}
          </form>
        )}

        <button
          type="button"
          onClick={sair}
          className="mx-auto mt-6 flex items-center gap-1.5 text-xs font-semibold text-stone-500 hover:text-marca-600"
        >
          <LogOut size={14} /> Sair
        </button>
      </main>
    </div>
  );
}
