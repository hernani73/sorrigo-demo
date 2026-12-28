'use client';

import { Identificacao } from '@/components/legal/Identificacao';
import { useEffect, useState } from 'react';
import { Building2, Mail, Lock, User, Check, ArrowLeft } from 'lucide-react';
import { problemaNaSenha, SENHA_MINIMA } from '@/lib/seguranca';

const PLANOS = [
  { id: 'essencial', nome: 'Essencial', preco: 'R$ 69/mês', desc: 'Agenda com confirmação, lembretes por e-mail, prontuário e orçamentos.' },
  { id: 'consultorio', nome: 'Consultório', preco: 'R$ 129/mês', desc: 'Tudo do Essencial + WhatsApp, financeiro, relatórios, CRM e estoque.' },
  { id: 'sistema_site', nome: 'Sistema + site', preco: 'R$ 249/mês', desc: 'Tudo do Consultório + site profissional e agendamento online.' },
];

const ENTRADA =
  'w-full pl-10 pr-4 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-marca-500';

export default function CadastroPage() {
  const [form, setForm] = useState({
    nome: '',
    responsavel: '',
    email: '',
    senha: '',
    plano: 'consultorio',
  });
  const [aceite, setAceite] = useState(false);
  const [loading, setLoading] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [sucesso, setSucesso] = useState(false);

  // A página de vendas abre /cadastro?plano=<id> com o plano escolhido já marcado.
  useEffect(() => {
    const pedido = new URLSearchParams(window.location.search).get('plano');
    if (pedido && PLANOS.some((p) => p.id === pedido)) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setForm((f) => ({ ...f, plano: pedido }));
    }
  }, []);

  function set(campo: keyof typeof form, valor: string) {
    setForm((f) => ({ ...f, [campo]: valor }));
  }

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    const senhaFraca = problemaNaSenha(form.senha, form.email);
    if (senhaFraca) {
      setErro(senhaFraca);
      return;
    }
    setLoading(true);
    setErro(null);
    try {
      const r = await fetch('/api/clinicas/cadastrar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, aceiteTermos: aceite }),
      });
      const j = await r.json();
      if (!r.ok) {
        setErro(j?.erro ?? 'Não foi possível concluir o cadastro.');
        setLoading(false);
        return;
      }
      setSucesso(true);
      setLoading(false);
    } catch {
      setErro('Falha de conexão. Tente de novo.');
      setLoading(false);
    }
  }

  if (sucesso) {
    return (
      <div className="min-h-screen w-full bg-slate-900 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-8 text-center">
          <div className="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-emerald-100 text-emerald-600 mb-4">
            <Check size={28} />
          </div>
          <h1 className="text-xl font-bold text-slate-900">Clínica criada! 🎉</h1>
          <p className="text-sm text-slate-600 mt-2">
            Sua conta está pronta com <strong>14 dias grátis</strong>. Entre com o e-mail e a senha
            que você cadastrou.
          </p>
          <a
            href="/login"
            className="mt-6 inline-block w-full bg-marca-600 hover:bg-marca-700 text-white py-2.5 rounded-lg text-sm font-semibold transition"
          >
            Ir para o login
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen w-full bg-slate-900 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden">
        <div className="bg-slate-950 p-8 text-center border-b border-slate-800">
          <div className="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-marca-500/10 text-marca-400 mb-3">
            <Building2 size={28} />
          </div>
          <h1 className="text-2xl font-bold text-white tracking-tight">Cadastre sua clínica</h1>
          <p className="text-xs text-slate-400 mt-1">14 dias grátis · sem fidelidade · sem cartão agora</p>
        </div>

        <form onSubmit={enviar} className="p-8 space-y-5">
          {erro && (
            <div className="p-3 rounded-lg text-xs font-medium border bg-red-50 text-red-700 border-red-200">
              {erro}
            </div>
          )}

          <Campo icone={Building2} label="Nome da clínica">
            <input type="text" required value={form.nome} onChange={(e) => set('nome', e.target.value)}
              placeholder="Ex.: Clínica Sorriso" className={ENTRADA} />
          </Campo>

          <Campo icone={User} label="Seu nome">
            <input type="text" value={form.responsavel} onChange={(e) => set('responsavel', e.target.value)}
              placeholder="Dr(a). responsável" className={ENTRADA} />
          </Campo>

          <Campo icone={Mail} label="E-mail">
            <input type="email" required value={form.email} onChange={(e) => set('email', e.target.value)}
              placeholder="voce@clinica.com.br" className={ENTRADA} />
          </Campo>

          <Campo icone={Lock} label="Senha">
            <input type="password" required minLength={SENHA_MINIMA} autoComplete="new-password" value={form.senha} onChange={(e) => set('senha', e.target.value)}
              placeholder={`Mínimo ${SENHA_MINIMA} caracteres, com letras e números`} className={ENTRADA} />
          </Campo>

          <div>
            <label className="block text-xs font-bold uppercase text-slate-600 mb-2">Plano</label>
            <div className="space-y-2">
              {PLANOS.map((p) => (
                <label key={p.id}
                  className={`flex items-start gap-3 p-3 rounded-lg border cursor-pointer transition ${
                    form.plano === p.id ? 'border-marca-500 bg-marca-50' : 'border-slate-200 hover:border-slate-300'
                  }`}>
                  <input type="radio" name="plano" value={p.id} checked={form.plano === p.id}
                    onChange={(e) => set('plano', e.target.value)} className="mt-1 accent-marca-600" />
                  <span>
                    <span className="flex items-center gap-2">
                      <strong className="text-sm text-slate-900">{p.nome}</strong>
                      <span className="text-xs font-semibold text-marca-700">{p.preco}</span>
                    </span>
                    <span className="block text-xs text-slate-500 mt-0.5">{p.desc}</span>
                  </span>
                </label>
              ))}
            </div>
          </div>

          <label className="flex items-start gap-2 text-xs text-slate-600 cursor-pointer">
            <input type="checkbox" required checked={aceite} onChange={(e) => setAceite(e.target.checked)}
              className="mt-0.5 accent-marca-600" />
            <span>
              Li e aceito os{' '}
              <a href="/termos" target="_blank" rel="noopener" className="font-semibold text-marca-600 underline">Termos de Uso</a>{' '}
              e a{' '}
              <a href="/privacidade" target="_blank" rel="noopener" className="font-semibold text-marca-600 underline">Política de Privacidade</a>
              , inclusive que a clínica é a controladora dos dados dos seus pacientes e o SorriGo, o operador.
            </span>
          </label>

          <button type="submit" disabled={loading || !aceite}
            className="w-full flex items-center justify-center gap-2 bg-marca-600 hover:bg-marca-700 text-white py-2.5 rounded-lg text-sm font-semibold shadow-sm transition disabled:opacity-50">
            {loading ? 'Criando sua clínica...' : 'Começar os 14 dias grátis'}
          </button>

          <a href="/login" className="flex items-center justify-center gap-1 text-xs text-slate-500 hover:text-slate-700">
            <ArrowLeft size={18} /> Já tenho conta
          </a>
          <Identificacao className="text-center text-slate-400" />
        </form>
      </div>
    </div>
  );
}

function Campo({ icone: Icone, label, children }: { icone: typeof Building2; label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="block text-xs font-bold uppercase text-slate-600 mb-1.5">{label}</span>
      <span className="relative block">
        <Icone size={22} className="absolute left-3 top-2.5 text-slate-400 z-10" aria-hidden="true" />
        {children}
      </span>
    </label>
  );
}
