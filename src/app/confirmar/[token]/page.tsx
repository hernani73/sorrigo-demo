'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { CalendarCheck, CalendarX, Clock, MapPin, Stethoscope } from 'lucide-react';
import { avisar } from '@/lib/avisos';
import { Carregando } from '@/components/ui/Carregando';

interface Resumo {
  clinica: string;
  primeiroNome: string;
  data: string;
  hora: string;
  prestador: string;
  unidade: string;
  status: string;
  podeAlterar: boolean;
}

/** Página aberta ao paciente: confirmar ou desmarcar a consulta pelo link do lembrete. */
export default function ConfirmarConsultaPage() {
  const { token } = useParams<{ token: string }>();
  const [resumo, setResumo] = useState<Resumo | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [confirmandoDesmarcar, setConfirmandoDesmarcar] = useState(false);

  useEffect(() => {
    let ativo = true;
    fetch(`/api/publico/agendamento/${token}`)
      .then(async (r) => {
        const corpo = await r.json().catch(() => ({}));
        if (!ativo) return;
        if (r.ok) setResumo(corpo);
        else setErro(corpo.erro || 'Link inválido.');
      })
      .catch(() => ativo && setErro('Não foi possível carregar. Tente novamente.'));
    return () => {
      ativo = false;
    };
  }, [token]);

  async function responder(acao: 'confirmar' | 'desmarcar') {
    setEnviando(true);
    const r = await fetch(`/api/publico/agendamento/${token}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ acao }),
    });
    const corpo = await r.json().catch(() => ({}));
    setEnviando(false);
    setConfirmandoDesmarcar(false);
    if (r.ok) setResumo(corpo);
    else avisar.erro(corpo.erro || 'Não foi possível registrar.');
  }

  const dataExtenso = resumo
    ? new Date(`${resumo.data}T12:00:00`).toLocaleDateString('pt-BR', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      })
    : '';

  return (
    <main className="min-h-screen bg-slate-100 flex items-center justify-center p-4">
      <div className="bg-white w-full max-w-md rounded-2xl shadow-lg border border-slate-200 overflow-hidden">
        <div className="bg-marca-600 text-white px-6 py-4">
          <p className="text-lg font-bold">{resumo?.clinica}</p>
          <p className="text-xs opacity-90">Confirmação de consulta</p>
        </div>

        <div className="p-6 space-y-5">
          {erro && <p className="text-sm text-rose-700">{erro}</p>}
          {!erro && !resumo && <Carregando texto="Carregando..." className="text-sm text-slate-500" />}

          {resumo && (
            <>
              <p className="text-slate-700">
                Olá, <strong>{resumo.primeiroNome}</strong>! Estes são os dados da sua consulta:
              </p>
              <ul className="space-y-2 text-sm text-slate-700">
                <li className="flex items-center gap-2">
                  <CalendarCheck size={20} className="text-marca-600" />
                  <span className="capitalize">{dataExtenso}</span>
                </li>
                <li className="flex items-center gap-2">
                  <Clock size={20} className="text-marca-600" /> {resumo.hora}
                </li>
                <li className="flex items-center gap-2">
                  <Stethoscope size={20} className="text-marca-600" /> {resumo.prestador}
                </li>
                <li className="flex items-center gap-2">
                  <MapPin size={20} className="text-marca-600" /> {resumo.unidade}
                </li>
              </ul>

              {resumo.status === 'CONFIRMADO' && (
                <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-lg p-3 text-sm font-semibold">
                  ✓ Consulta confirmada. Obrigado! Até lá.
                </div>
              )}
              {resumo.status === 'DESMARCADO' && (
                <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-lg p-3 text-sm">
                  Consulta desmarcada. Para remarcar, entre em contato com a clínica.
                </div>
              )}

              {resumo.podeAlterar ? (
                <div className="space-y-2">
                  {resumo.status !== 'CONFIRMADO' && (
                    <button
                      type="button"
                      disabled={enviando}
                      onClick={() => responder('confirmar')}
                      className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-3 rounded-lg disabled:opacity-50 inline-flex items-center justify-center gap-2"
                    >
                      <CalendarCheck size={22} /> Confirmar presença
                    </button>
                  )}
                  {resumo.status !== 'DESMARCADO' &&
                    (confirmandoDesmarcar ? (
                      <div className="border border-rose-200 rounded-lg p-3 space-y-2">
                        <p className="text-sm text-slate-700">Tem certeza que deseja desmarcar?</p>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={enviando}
                            onClick={() => responder('desmarcar')}
                            className="flex-1 bg-rose-600 hover:bg-rose-700 text-white font-bold py-2 rounded-lg text-sm disabled:opacity-50"
                          >
                            Sim, desmarcar
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmandoDesmarcar(false)}
                            className="flex-1 border border-slate-300 text-slate-700 font-bold py-2 rounded-lg text-sm"
                          >
                            Voltar
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmandoDesmarcar(true)}
                        className="w-full border border-rose-300 text-rose-700 hover:bg-rose-50 font-bold py-3 rounded-lg inline-flex items-center justify-center gap-2"
                      >
                        <CalendarX size={22} /> Não poderei ir (desmarcar)
                      </button>
                    ))}
                </div>
              ) : (
                <p className="text-xs text-slate-500">
                  Este link não permite mais alterações. Em caso de dúvida, fale com a clínica.
                </p>
              )}
            </>
          )}
        </div>
      </div>
    </main>
  );
}
