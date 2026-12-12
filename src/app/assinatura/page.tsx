'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { AlertTriangle, LogOut, MessageCircle, CreditCard } from 'lucide-react';

type Clinica = { nome: string; status: string; plano: string; trial_ends_at: string | null };

const PLANOS = [
  { id: 'essencial', nome: 'Essencial', preco: 69 },
  { id: 'consultorio', nome: 'Consultório', preco: 129 },
  { id: 'sistema_site', nome: 'Sistema + Site', preco: 249 },
] as const;

// Número de contato alternativo (dúvidas, ou se o pagamento online falhar).
const WHATSAPP = 'https://wa.me/5515991015380?text=' + encodeURIComponent('Olá! Quero regularizar a assinatura do SorriGo.');

export default function AssinaturaPage() {
  const router = useRouter();
  const [clinica, setClinica] = useState<Clinica | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [plano, setPlano] = useState<string>('consultorio');
  const [assinando, setAssinando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const { data: sess } = await supabase.auth.getSession();
      if (!sess.session) {
        router.replace('/login');
        return;
      }
      const { data } = await supabase
        .from('clinicas')
        .select('nome, status, plano, trial_ends_at')
        .order('criado_em')
        .limit(1)
        .maybeSingle();
      const c = (data as Clinica) ?? null;
      setClinica(c);
      if (c?.plano) setPlano(c.plano);
      setCarregando(false);
    })();
  }, [router]);

  async function assinar() {
    setErro(null);
    setAssinando(true);
    try {
      const { data: sess } = await supabase.auth.getSession();
      const token = sess.session?.access_token;
      if (!token) {
        router.replace('/login');
        return;
      }
      const resposta = await fetch('/api/assinatura/criar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ plano }),
      });
      const corpo = await resposta.json();
      if (!resposta.ok) {
        setErro(corpo.erro || 'não foi possível iniciar o pagamento');
        setAssinando(false);
        return;
      }
      window.location.href = corpo.initPoint;
    } catch {
      setErro('falha de conexão ao iniciar o pagamento');
      setAssinando(false);
    }
  }

  async function sair() {
    await supabase.auth.signOut();
    // Recarga completa de propósito: limpa da memória os dados da clínica de quem saiu.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.href = '/login';
  }

  const mensagem = (() => {
    const s = clinica?.status;
    if (s === 'trial') {
      const prazo = clinica?.trial_ends_at ? new Date(clinica.trial_ends_at) : null;
      const agora = new Date();
      if (prazo && prazo > agora) {
        const dias = Math.ceil((prazo.getTime() - agora.getTime()) / 86_400_000);
        return `Faltam ${dias} ${dias === 1 ? 'dia' : 'dias'} do seu período de teste gratuito.`;
      }
      return 'Seu período de teste de 14 dias terminou.';
    }
    if (s === 'atrasada') return 'Há um pagamento pendente na sua assinatura.';
    if (s === 'suspensa') return 'Sua assinatura está suspensa.';
    if (s === 'cancelada') return 'Sua assinatura foi cancelada.';
    return 'Sua clínica precisa de uma assinatura ativa para continuar.';
  })();

  return (
    <div className="min-h-screen w-full bg-slate-900 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-8 text-center">
        <div className="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-amber-100 text-amber-600 mb-4">
          <AlertTriangle size={28} />
        </div>
        <h1 className="text-xl font-bold text-slate-900">
          {carregando ? 'Carregando...' : clinica?.nome ?? 'Assinatura'}
        </h1>
        <p className="text-sm text-slate-600 mt-2">{carregando ? '' : mensagem}</p>
        <p className="text-sm text-slate-600 mt-1">
          {clinica?.status === 'trial' && clinica.trial_ends_at && new Date(clinica.trial_ends_at) > new Date()
            ? 'Assine agora para não perder o acesso quando o teste acabar.'
            : 'Para reativar o acesso ao gerenciador, escolha o plano e pague com o Mercado Pago.'}{' '}
          Seus dados continuam guardados e seguros.
        </p>

        {!carregando && (
          <div className="mt-6 grid grid-cols-3 gap-2 text-left">
            {PLANOS.map((p) => (
              <button
                key={p.id}
                onClick={() => setPlano(p.id)}
                className={`rounded-lg border p-2 text-xs transition ${
                  plano === p.id
                    ? 'border-marca-600 bg-marca-50 ring-1 ring-marca-600'
                    : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="font-semibold text-slate-900">{p.nome}</div>
                <div className="text-slate-600">R$ {p.preco}/mês</div>
              </button>
            ))}
          </div>
        )}

        {erro && <p className="mt-3 text-xs text-red-600">{erro}</p>}

        <button
          onClick={assinar}
          disabled={assinando || carregando}
          className="mt-4 inline-flex items-center justify-center gap-2 w-full bg-marca-600 hover:bg-marca-700 disabled:opacity-60 text-white py-2.5 rounded-lg text-sm font-semibold transition"
        >
          <CreditCard size={22} /> {assinando ? 'Abrindo pagamento...' : 'Assinar agora'}
        </button>

        <a
          href={WHATSAPP}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-3 inline-flex items-center justify-center gap-2 w-full text-slate-600 hover:text-slate-800 py-1 text-xs font-medium transition"
        >
          <MessageCircle size={18} /> Prefiro falar antes, pelo WhatsApp
        </a>

        <button
          onClick={sair}
          className="mt-3 inline-flex items-center justify-center gap-1 text-xs text-slate-500 hover:text-slate-700"
        >
          <LogOut size={18} /> Sair
        </button>
      </div>
    </div>
  );
}
