'use client';

import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, ChevronLeft, ChevronRight, MessageCircle, Star, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { formatarDataISO, type Agendamento } from '@/lib/agenda';
import { filaDeAvaliacoes, filaDeLembretes, normalizarLinkGoogle, type FilaDoDia } from '@/lib/filaWhatsApp';
import { tokenSessao } from '@/lib/gestao';
import { invalidarConsulta } from '@/lib/cacheConsultas';
import { avisar } from '@/lib/avisos';
import { Modal } from '@/components/ui/Modal';
import { Carregando } from '@/components/ui/Carregando';

type Aba = 'lembretes' | 'avaliacoes';

function diaSeguinte(base: Date, passos: number): Date {
  const d = new Date(base);
  d.setDate(d.getDate() + passos);
  return d;
}

/**
 * Fila de WhatsApp do dia: lembretes para quem ainda não confirmou e pedidos de avaliação para
 * quem foi atendido. Cada clique abre a conversa com a mensagem pronta e marca como enviado.
 */
export function FilaWhatsApp({
  inicial,
  linkAvaliacao,
  onEnviarLembrete,
  onPedirAvaliacao,
  onFechar,
  onMudou,
}: {
  inicial: 'lembretes' | 'avaliacoes';
  linkAvaliacao: string;
  onEnviarLembrete: (item: Agendamento) => Promise<void>;
  onPedirAvaliacao?: (item: Agendamento) => Promise<void> | void;
  onFechar: () => void;
  onMudou: () => void;
}) {
  const [aba, setAba] = useState<Aba>(inicial);
  // Lembretes valem para amanhã; avaliações, para hoje.
  const [dia, setDia] = useState<Date>(() => diaSeguinte(new Date(), inicial === 'lembretes' ? 1 : 0));
  const [lista, setLista] = useState<Agendamento[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [link, setLink] = useState(linkAvaliacao);
  const [linkDigitado, setLinkDigitado] = useState('');
  const [salvandoLink, setSalvandoLink] = useState(false);
  const dataISO = formatarDataISO(dia);

  const carregar = useCallback(async () => {
    const { data, error } = await supabase
      .from('agendamentos')
      .select('*, pacientes ( telefone, foto_url, email )')
      .eq('data', dataISO)
      .order('hora_inicio', { ascending: true });
    if (error) {
      setErro(error.message);
      return;
    }
    setErro(null);
    setLista((data as Agendamento[]) ?? []);
  }, [dataISO]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLista(null);
    carregar();
  }, [carregar]);

  function trocarAba(nova: Aba) {
    setAba(nova);
    setDia(diaSeguinte(new Date(), nova === 'lembretes' ? 1 : 0));
  }

  const fila: FilaDoDia<Agendamento> | null = lista ? (aba === 'lembretes' ? filaDeLembretes(lista) : filaDeAvaliacoes(lista)) : null;
  const rotuloDia = dia.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit' });

  async function enviar(item: Agendamento) {
    if (aba === 'lembretes') await onEnviarLembrete(item);
    else await onPedirAvaliacao?.(item);
    await carregar();
    onMudou();
  }

  async function salvarLink() {
    const valido = normalizarLinkGoogle(linkDigitado);
    if (!valido) return avisar.erro('Cole o link de avaliação do seu perfil no Google (g.page/r/..., search.google.com/... ou maps.app.goo.gl/...).');
    setSalvandoLink(true);
    const token = await tokenSessao();
    const r = await fetch('/api/clinicas/avaliacao', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token ?? ''}` },
      body: JSON.stringify({ link: valido }),
    });
    const corpo = await r.json().catch(() => ({}));
    setSalvandoLink(false);
    if (!r.ok) return avisar.erro(corpo.erro ?? 'Não foi possível salvar o link.');
    invalidarConsulta('clinica-atual');
    setLink(valido);
    avisar.sucesso('Link salvo. Agora o botão de avaliação aparece nos pacientes atendidos.');
  }

  const precisaDeLink = aba === 'avaliacoes' && !link;

  return (
    <Modal onFechar={onFechar} rotulo="Mensagens de WhatsApp do dia" className="fixed inset-0 bg-black/40 z-50 flex items-end sm:items-center justify-center sm:p-4">
      <div className="bg-white w-full sm:max-w-xl rounded-t-2xl sm:rounded-2xl shadow-xl max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between px-5 py-3.5 border-b sticky top-0 bg-white z-10">
          <h2 className="font-bold text-slate-800 text-sm flex items-center gap-2">
            <MessageCircle size={18} className="text-emerald-600" /> Mensagens de WhatsApp
          </h2>
          <button type="button" onClick={onFechar} aria-label="Fechar" className="p-1 text-slate-400 hover:text-slate-700">
            <X size={22} aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-lg">
            {(['lembretes', 'avaliacoes'] as const).map((a) => (
              <button
                key={a}
                type="button"
                onClick={() => trocarAba(a)}
                className={`py-2 text-xs font-bold rounded-md transition ${aba === a ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-600 hover:text-slate-800'}`}
              >
                {a === 'lembretes' ? 'Lembretes de consulta' : 'Pedir avaliação no Google'}
              </button>
            ))}
          </div>

          <div className="flex items-center justify-between gap-2">
            <button type="button" onClick={() => setDia((d) => diaSeguinte(d, -1))} aria-label="Dia anterior" className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500">
              <ChevronLeft size={20} />
            </button>
            <div className="text-sm font-semibold text-slate-800 capitalize">{rotuloDia}</div>
            <button type="button" onClick={() => setDia((d) => diaSeguinte(d, 1))} aria-label="Próximo dia" className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500">
              <ChevronRight size={20} />
            </button>
          </div>

          {precisaDeLink ? (
            <div className="border border-amber-200 bg-amber-50 rounded-lg p-3 space-y-2">
              <p className="text-xs text-amber-900">
                Para pedir avaliação, cole o link de avaliação do seu perfil no Google. No perfil da empresa no Google, use
                “Pedir avaliações” e copie o link.
              </p>
              <div className="flex gap-2">
                <input
                  aria-label="Link de avaliação do Google"
                  className="flex-1 border border-slate-300 rounded-lg px-3 py-2 text-sm"
                  placeholder="https://g.page/r/..."
                  value={linkDigitado}
                  onChange={(e) => setLinkDigitado(e.target.value)}
                />
                <button type="button" disabled={salvandoLink || !linkDigitado.trim()} onClick={salvarLink} className="px-3 text-xs font-bold rounded-lg bg-marca-600 text-white disabled:opacity-50">
                  {salvandoLink ? 'Salvando…' : 'Salvar'}
                </button>
              </div>
              <p className="text-[12px] text-amber-800">Só o administrador da clínica consegue salvar.</p>
            </div>
          ) : erro ? (
            <p className="text-xs text-rose-700">Não foi possível carregar a agenda: {erro}</p>
          ) : !fila ? (
            <Carregando texto="Carregando..." className="text-xs text-slate-400" />
          ) : (
            <>
              <p className="text-xs text-slate-500">
                {aba === 'lembretes'
                  ? 'Quem ainda não confirmou. A mensagem leva o link para confirmar ou desmarcar.'
                  : 'Quem foi atendido neste dia. Só peça a quem saiu satisfeito.'}{' '}
                {fila.itens.length > 0 && (
                  <strong className="text-slate-700">
                    {fila.enviados} de {fila.itens.length} enviados.
                  </strong>
                )}
              </p>

              {fila.itens.length === 0 ? (
                <p className="text-sm text-slate-500 py-4 text-center">
                  {aba === 'lembretes' ? 'Nenhum agendamento pendente de lembrete neste dia.' : 'Nenhum paciente atendido neste dia.'}
                </p>
              ) : (
                <ul className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                  {fila.itens.map((ag) => {
                    const feito = aba === 'lembretes' ? !!ag.lembrete_enviado_em : !!ag.avaliacao_pedida_em;
                    return (
                      <li key={ag.id} className="flex items-center justify-between gap-3 px-3 py-2.5">
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-slate-800 truncate">{ag.paciente_nome}</div>
                          <div className="text-xs text-slate-500">
                            {ag.hora_inicio.slice(0, 5)} · {ag.procedimento || 'Consulta'}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => enviar(ag)}
                          className={`shrink-0 inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-lg ${
                            feito ? 'border border-slate-300 text-slate-600' : aba === 'lembretes' ? 'bg-emerald-600 text-white' : 'bg-amber-500 text-white'
                          }`}
                        >
                          {feito ? <CheckCircle2 size={15} /> : aba === 'lembretes' ? <MessageCircle size={15} /> : <Star size={15} />}
                          {feito ? 'Enviar de novo' : aba === 'lembretes' ? 'Enviar lembrete' : 'Pedir avaliação'}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}

              {fila.semTelefone.length > 0 && (
                <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                  Sem telefone cadastrado: {fila.semTelefone.map((a) => a.paciente_nome).join(', ')}.
                </p>
              )}
            </>
          )}
        </div>
      </div>
    </Modal>
  );
}
