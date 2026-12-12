'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useConvenios, type Convenio } from '@/lib/gestao';
import {
  COR_STATUS_AUTORIZACAO,
  ROTULO_STATUS_AUTORIZACAO,
  hojeIso,
  prazoLimite,
  resumoRegras,
  situacaoDoPrazo,
  STATUS_EM_ANALISE,
  type StatusAutorizacao,
} from '@/lib/autorizacoes';
import type { Paciente } from '@/types/database';
import { AlertTriangle, ExternalLink, FileCheck2, Pencil, Plus, Trash2, X } from 'lucide-react';
import { avisar, confirmar } from '@/lib/avisos';
import { Modal } from '@/components/ui/Modal';
import { Carregando } from '@/components/ui/Carregando';

interface Autorizacao {
  id: string;
  paciente_id: string;
  convenio_id: string | null;
  procedimentos: string;
  dentes: string | null;
  urgencia: boolean;
  alta_complexidade: boolean;
  status: StatusAutorizacao;
  senha: string | null;
  solicitada_em: string | null;
  prazo_limite: string | null;
  validade: string | null;
  observacoes: string | null;
}

type Form = Omit<Autorizacao, 'id' | 'paciente_id' | 'prazo_limite'> & { id?: string };

const inputCls =
  'w-full border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-marca-500';
const labelCls = 'block text-xs font-bold text-slate-700 mb-1';

function formatarData(iso: string | null): string {
  if (!iso) return '—';
  const [a, m, d] = iso.split('-');
  return `${d}/${m}/${a}`;
}

export function AbaAutorizacoes({ paciente }: { paciente: Paciente }) {
  const { convenios } = useConvenios();
  const [itens, setItens] = useState<Autorizacao[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [hoje] = useState(() => hojeIso());

  const buscar = useCallback(
    () =>
      supabase
        .from('autorizacoes_convenio')
        .select('*')
        .eq('paciente_id', paciente.id)
        .order('criado_em', { ascending: false }),
    [paciente.id]
  );

  useEffect(() => {
    let ativo = true;
    buscar().then(({ data, error }) => {
      if (!ativo) return;
      setItens((data as Autorizacao[]) ?? []);
      setErro(error?.message ?? null);
      setCarregando(false);
    });
    return () => {
      ativo = false;
    };
  }, [buscar]);

  const recarregar = useCallback(async () => {
    const { data, error } = await buscar();
    setItens((data as Autorizacao[]) ?? []);
    setErro(error?.message ?? null);
  }, [buscar]);

  const convenioPorId = useMemo(() => new Map(convenios.map((c) => [c.id, c])), [convenios]);
  const convenioDoPaciente = paciente.convenio_id ? convenioPorId.get(paciente.convenio_id) : undefined;

  function novo() {
    setForm({
      convenio_id: paciente.convenio_id ?? null,
      procedimentos: '',
      dentes: '',
      urgencia: false,
      alta_complexidade: false,
      status: 'A_SOLICITAR',
      senha: '',
      solicitada_em: null,
      validade: null,
      observacoes: '',
    });
  }

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (!form) return;
    setSalvando(true);
    const { id, ...dados } = form;
    const convenio = dados.convenio_id ? convenioPorId.get(dados.convenio_id) : undefined;
    // A solicitação nasce com a data de hoje assim que sai de "A solicitar".
    const solicitadaEm = dados.solicitada_em || (dados.status === 'A_SOLICITAR' ? null : hoje);
    const prazo =
      solicitadaEm && convenio
        ? prazoLimite(
            {
              autorizacao_canal: convenio.autorizacao_canal ?? null,
              autorizacao_prazo_dias_uteis: convenio.autorizacao_prazo_dias_uteis ?? null,
              autorizacao_prazo_complexo_dias_uteis: convenio.autorizacao_prazo_complexo_dias_uteis ?? null,
              autorizacao_urgencia_dispensa: convenio.autorizacao_urgencia_dispensa ?? true,
              autorizacao_urgencia_prazo_dias_uteis: convenio.autorizacao_urgencia_prazo_dias_uteis ?? null,
            },
            dados,
            solicitadaEm
          )
        : null;
    const payload = {
      ...dados,
      paciente_id: paciente.id,
      procedimentos: dados.procedimentos.trim(),
      dentes: dados.dentes?.trim() || null,
      senha: dados.senha?.trim() || null,
      observacoes: dados.observacoes?.trim() || null,
      solicitada_em: solicitadaEm,
      prazo_limite: prazo,
      validade: dados.validade || null,
    };
    const { error } = id
      ? await supabase.from('autorizacoes_convenio').update(payload).eq('id', id)
      : await supabase.from('autorizacoes_convenio').insert(payload);
    setSalvando(false);
    if (error) {
      avisar.erro('Erro ao salvar autorização: ' + error.message);
      return;
    }
    setForm(null);
    recarregar();
  }

  async function excluir(a: Autorizacao) {
    if (!await confirmar('Excluir esta solicitação de autorização?', { perigo: true })) return;
    const { error } = await supabase.from('autorizacoes_convenio').delete().eq('id', a.id);
    if (error) {
      avisar.erro('Erro ao excluir: ' + error.message);
      return;
    }
    recarregar();
  }

  const atrasadas = itens.filter(
    (a) => a.prazo_limite && STATUS_EM_ANALISE.includes(a.status) && situacaoDoPrazo(a.prazo_limite, hoje) === 'ATRASADA'
  );

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
          <FileCheck2 size={22} className="text-marca-600" /> Autorizações do convênio
        </h2>
        <button
          type="button"
          onClick={novo}
          className="inline-flex items-center gap-1.5 px-3 py-2 bg-marca-600 hover:bg-marca-700 text-white rounded-lg text-sm font-semibold"
        >
          <Plus size={18} /> Nova solicitação
        </button>
      </div>

      <RegrasDoConvenio convenio={convenioDoPaciente} semConvenio={!paciente.convenio_id} />

      {atrasadas.length > 0 && (
        <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          <AlertTriangle size={20} className="shrink-0 mt-0.5" />
          <span>
            {atrasadas.length === 1
              ? '1 solicitação passou do prazo de resposta da operadora.'
              : `${atrasadas.length} solicitações passaram do prazo de resposta da operadora.`}{' '}
            Cobre a operadora pelo canal do convênio.
          </span>
        </div>
      )}

      {erro && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
          Não foi possível carregar as autorizações ({erro}). Se for a primeira vez, rode a migração
          20261208_autorizacao_convenios.sql no Supabase.
        </div>
      )}

      {carregando ? (
        <Carregando texto="Carregando..." className="text-sm text-slate-500" />
      ) : itens.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">
          Nenhuma solicitação de autorização para este paciente.
        </div>
      ) : (
        <ul className="space-y-2">
          {itens.map((a) => {
            const conv = a.convenio_id ? convenioPorId.get(a.convenio_id) : undefined;
            const situacao =
              a.prazo_limite && STATUS_EM_ANALISE.includes(a.status) ? situacaoDoPrazo(a.prazo_limite, hoje) : null;
            const vencida = a.status === 'AUTORIZADA' && a.validade && a.validade < hoje;
            return (
              <li key={a.id} className="rounded-xl border border-slate-200 bg-white p-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900">{a.procedimentos}</div>
                    <div className="text-[13px] text-slate-500">
                      {conv?.nome ?? 'Convênio não informado'}
                      {a.dentes ? ` · Dente(s) ${a.dentes}` : ''}
                      {a.urgencia ? ' · Urgência' : ''}
                      {a.alta_complexidade ? ' · Alta complexidade' : ''}
                    </div>
                  </div>
                  <span className={`px-2.5 py-1 rounded-full text-xs font-bold ${COR_STATUS_AUTORIZACAO[a.status]}`}>
                    {ROTULO_STATUS_AUTORIZACAO[a.status]}
                  </span>
                </div>
                <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-[13px] text-slate-600">
                  <span>Solicitada: {formatarData(a.solicitada_em)}</span>
                  {a.prazo_limite && (
                    <span
                      className={
                        situacao === 'ATRASADA'
                          ? 'font-bold text-red-700'
                          : situacao === 'VENCE_HOJE'
                            ? 'font-bold text-amber-700'
                            : ''
                      }
                    >
                      {a.urgencia ? 'Enviar pedido até' : 'Resposta até'}: {formatarData(a.prazo_limite)}
                      {situacao === 'ATRASADA' ? ' (atrasada)' : situacao === 'VENCE_HOJE' ? ' (vence hoje)' : ''}
                    </span>
                  )}
                  {a.senha && <span>Senha: <b className="text-slate-900">{a.senha}</b></span>}
                  {a.validade && (
                    <span className={vencida ? 'font-bold text-red-700' : ''}>
                      Validade: {formatarData(a.validade)}
                      {vencida ? ' (vencida)' : ''}
                    </span>
                  )}
                </div>
                {a.observacoes && <p className="mt-1 text-[13px] text-slate-600">{a.observacoes}</p>}
                <div className="mt-2 flex gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setForm({
                        id: a.id,
                        convenio_id: a.convenio_id,
                        procedimentos: a.procedimentos,
                        dentes: a.dentes ?? '',
                        urgencia: a.urgencia,
                        alta_complexidade: a.alta_complexidade,
                        status: a.status,
                        senha: a.senha ?? '',
                        solicitada_em: a.solicitada_em,
                        validade: a.validade,
                        observacoes: a.observacoes ?? '',
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold"
                  >
                    <Pencil size={16} /> Atualizar
                  </button>
                  <button
                    type="button"
                    onClick={() => excluir(a)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-red-700 hover:bg-red-50 rounded-lg text-xs font-semibold"
                  >
                    <Trash2 size={16} /> Excluir
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {form && (
        <Modal onFechar={() => setForm(null)} rotulo="Solicitação de autorização" className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={salvar}
            className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-xl bg-white p-5 space-y-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-slate-900">{form.id ? 'Atualizar solicitação' : 'Nova solicitação'}</h3>
              <button type="button" onClick={() => setForm(null)} className="p-1 rounded hover:bg-slate-100">
                <X size={22} />
              </button>
            </div>
            <div>
              <label htmlFor="abaautorizacoes-convenio" className={labelCls}>Convênio</label>
              <select id="abaautorizacoes-convenio"
                className={inputCls}
                value={form.convenio_id ?? ''}
                onChange={(e) => setForm({ ...form, convenio_id: e.target.value || null })}
              >
                <option value="">Selecione</option>
                {convenios
                  .filter((c) => c.ativo || c.id === form.convenio_id)
                  .map((c) => (
                    <option key={c.id} value={c.id}>{c.nome}</option>
                  ))}
              </select>
            </div>
            <div>
              <label htmlFor="abaautorizacoes-procedimentos" className={labelCls}>Procedimentos *</label>
              <textarea id="abaautorizacoes-procedimentos"
                required
                rows={2}
                className={inputCls}
                placeholder="Ex.: Endodontia dente 36; Restauração 2 faces dente 14"
                value={form.procedimentos}
                onChange={(e) => setForm({ ...form, procedimentos: e.target.value })}
              />
            </div>
            <div>
              <label htmlFor="abaautorizacoes-dentes-regioes" className={labelCls}>Dentes / regiões</label>
              <input id="abaautorizacoes-dentes-regioes" className={inputCls} value={form.dentes ?? ''} onChange={(e) => setForm({ ...form, dentes: e.target.value })} />
            </div>
            <div className="flex flex-wrap gap-x-5 gap-y-2">
              <label className="inline-flex items-center gap-2 text-xs text-slate-700">
                <input type="checkbox" checked={form.urgencia} onChange={(e) => setForm({ ...form, urgencia: e.target.checked })} />
                Urgência
              </label>
              <label className="inline-flex items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={form.alta_complexidade}
                  onChange={(e) => setForm({ ...form, alta_complexidade: e.target.checked })}
                />
                Alta complexidade (cirurgia, implante, prótese, ortodontia)
              </label>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2">
                <label htmlFor="abaautorizacoes-situacao" className={labelCls}>Situação</label>
                <select id="abaautorizacoes-situacao"
                  className={inputCls}
                  value={form.status}
                  onChange={(e) => setForm({ ...form, status: e.target.value as StatusAutorizacao })}
                >
                  {(Object.keys(ROTULO_STATUS_AUTORIZACAO) as StatusAutorizacao[]).map((s) => (
                    <option key={s} value={s}>{ROTULO_STATUS_AUTORIZACAO[s]}</option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="abaautorizacoes-data-da-solicitacao" className={labelCls}>Data da solicitação</label>
                <input id="abaautorizacoes-data-da-solicitacao"
                  type="date"
                  className={inputCls}
                  value={form.solicitada_em ?? ''}
                  onChange={(e) => setForm({ ...form, solicitada_em: e.target.value || null })}
                />
              </div>
              <div>
                <label htmlFor="abaautorizacoes-senha-protocolo" className={labelCls}>Senha / protocolo</label>
                <input id="abaautorizacoes-senha-protocolo" className={inputCls} value={form.senha ?? ''} onChange={(e) => setForm({ ...form, senha: e.target.value })} />
              </div>
              <div className="col-span-2">
                <label htmlFor="abaautorizacoes-validade-da-autorizacao" className={labelCls}>Validade da autorização</label>
                <input id="abaautorizacoes-validade-da-autorizacao"
                  type="date"
                  className={inputCls}
                  value={form.validade ?? ''}
                  onChange={(e) => setForm({ ...form, validade: e.target.value || null })}
                />
              </div>
            </div>
            <div>
              <label htmlFor="abaautorizacoes-observacoes-motivo-de-negativa-procedime" className={labelCls}>Observações (motivo de negativa, procedimentos liberados em parte...)</label>
              <textarea id="abaautorizacoes-observacoes-motivo-de-negativa-procedime"
                rows={2}
                className={inputCls}
                value={form.observacoes ?? ''}
                onChange={(e) => setForm({ ...form, observacoes: e.target.value })}
              />
            </div>
            <button
              type="submit"
              disabled={salvando}
              className="w-full bg-marca-600 hover:bg-marca-700 text-white py-2.5 rounded-lg text-sm font-bold disabled:opacity-50"
            >
              {salvando ? 'Salvando...' : 'Salvar'}
            </button>
          </form>
        </Modal>
      )}
    </div>
  );
}

function RegrasDoConvenio({ convenio, semConvenio }: { convenio?: Convenio; semConvenio: boolean }) {
  if (semConvenio) {
    return (
      <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-600">
        Este paciente não tem convênio nos dados cadastrais. Escolha o convênio ao criar a solicitação.
      </div>
    );
  }
  if (!convenio) return null;
  const linhas = resumoRegras(convenio);
  if (linhas.length === 0) {
    return (
      <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-600">
        As regras de autorização de <b>{convenio.nome}</b> ainda não foram preenchidas. Cadastre em Cadastros →
        Convênios.
      </div>
    );
  }
  return (
    <div className="rounded-lg border border-marca-200 bg-marca-50 p-3 text-sm text-slate-800 space-y-1">
      <div className="font-bold">Regras de {convenio.nome}</div>
      <ul className="list-disc pl-5">
        {linhas.map((l) => (
          <li key={l}>{l}</li>
        ))}
      </ul>
      {convenio.autorizacao_documentos && (
        <p><b>Documentos:</b> {convenio.autorizacao_documentos}</p>
      )}
      {convenio.autorizacao_instrucoes && <p><b>Passo a passo:</b> {convenio.autorizacao_instrucoes}</p>}
      {convenio.autorizacao_url && (
        <a
          href={convenio.autorizacao_url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 font-semibold text-marca-700 hover:underline"
        >
          <ExternalLink size={16} /> Abrir portal da operadora
        </a>
      )}
    </div>
  );
}
