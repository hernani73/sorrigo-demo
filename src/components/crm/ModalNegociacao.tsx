'use client';

import { abrirWhatsApp as abrirLinkWhatsApp } from '@/lib/demo';
import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import {
  CalendarPlus,
  ExternalLink,
  History,
  Link2,
  MessageCircle,
  Trash2,
  Unlink,
  X,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { type Agendamento, type PacienteResumo, formatarDataISO, ocupaHorario } from '@/lib/agenda';
import { type Profissional, moeda, useNomesUnidades, usePrestadoresAgenda } from '@/lib/gestao';
import { useCatalogoProcedimentos } from '@/lib/useCatalogoProcedimentos';
import {
  ATIVIDADES_MANUAIS,
  MOTIVOS_PERDA,
  ORIGENS_LEAD,
  ROTULO_ATIVIDADE,
  type AtividadeCrm,
  type EtapaCrm,
  type NegociacaoCrm,
  type TipoAtividade,
  acharEtapaAberta,
  dataBR,
  hojeISO,
  linkWhatsApp,
  momentoBR,
} from '@/lib/crm';
import { ModalNovoAgendamento } from '@/components/agenda/ModalNovoAgendamento';
import { avisar, confirmar } from '@/lib/avisos';
import { Modal } from '@/components/ui/Modal';

const campo =
  'w-full border border-slate-300 rounded px-2.5 py-1.5 text-xs focus:outline-none focus:border-marca-600 bg-white';
const rotulo = 'block font-bold text-slate-700 mb-1';

type Form = {
  etapa_id: string;
  nome: string;
  telefone: string;
  email: string;
  origem: string;
  procedimento_interesse: string;
  valor_estimado: string;
  responsavel_id: string;
  proxima_acao: string;
  proxima_acao_em: string;
  motivo_perda: string;
  observacoes: string;
  paciente_id: string | null;
  paciente_nome: string;
};

function formDe(n: NegociacaoCrm | null, etapaInicial: string, pacienteNome: string): Form {
  return {
    etapa_id: n?.etapa_id ?? etapaInicial,
    nome: n?.nome ?? '',
    telefone: n?.telefone ?? '',
    email: n?.email ?? '',
    origem: n?.origem ?? '',
    procedimento_interesse: n?.procedimento_interesse ?? '',
    valor_estimado: n?.valor_estimado
      ? Number(n.valor_estimado).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
      : '',
    responsavel_id: n?.responsavel_id ?? '',
    proxima_acao: n?.proxima_acao ?? '',
    proxima_acao_em: n?.proxima_acao_em ?? '',
    motivo_perda: n?.motivo_perda ?? '',
    observacoes: n?.observacoes ?? '',
    paciente_id: n?.paciente_id ?? null,
    paciente_nome: pacienteNome,
  };
}

interface ModalNegociacaoProps {
  negociacao: NegociacaoCrm | null;
  etapas: EtapaCrm[];
  profissionais: Profissional[];
  /** Nome do paciente vinculado (para mostrar sem nova consulta). */
  pacienteNome?: string;
  /** Etapa sugerida para um lead novo. */
  etapaInicialId?: string;
  onFechar: () => void;
  onSalvo: () => void;
}

/** Cadastro e acompanhamento de uma negociação: dados, próxima ação e histórico. */
export function ModalNegociacao({
  negociacao,
  etapas,
  profissionais,
  pacienteNome = '',
  etapaInicialId,
  onFechar,
  onSalvo,
}: ModalNegociacaoProps) {
  const etapaPadrao = etapaInicialId ?? etapas.find((e) => e.tipo === 'ABERTA')?.id ?? etapas[0]?.id ?? '';
  const [form, setForm] = useState<Form>(() => formDe(negociacao, etapaPadrao, pacienteNome));
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [atividades, setAtividades] = useState<AtividadeCrm[]>([]);
  const [novaAtividade, setNovaAtividade] = useState<{ tipo: TipoAtividade; texto: string }>({
    tipo: 'NOTA',
    texto: '',
  });
  const [buscaPaciente, setBuscaPaciente] = useState('');
  const [sugestoes, setSugestoes] = useState<PacienteResumo[]>([]);
  const [dataAgendar, setDataAgendar] = useState(hojeISO());
  const [agendando, setAgendando] = useState<{ data: Date; doDia: Agendamento[] } | null>(null);
  // Houve mudança no banco (atividade, agendamento): recarregar o quadro ao fechar.
  const [alterou, setAlterou] = useState(false);

  const { catalogo } = useCatalogoProcedimentos();
  const prestadores = usePrestadoresAgenda();
  const unidades = useNomesUnidades();
  const etapa = etapas.find((e) => e.id === form.etapa_id);
  const id = negociacao?.id ?? null;

  const alterar = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }));

  useEffect(() => {
    if (!id) return;
    let ativo = true;
    supabase
      .from('crm_atividades')
      .select('*')
      .eq('negociacao_id', id)
      .order('em', { ascending: false })
      .then(({ data }) => {
        if (ativo) setAtividades((data as AtividadeCrm[]) ?? []);
      });
    return () => {
      ativo = false;
    };
  }, [id]);

  async function recarregarAtividades() {
    if (!id) return;
    const { data } = await supabase
      .from('crm_atividades')
      .select('*')
      .eq('negociacao_id', id)
      .order('em', { ascending: false });
    setAtividades((data as AtividadeCrm[]) ?? []);
  }

  // Busca de paciente para vincular.
  useEffect(() => {
    const termo = buscaPaciente.trim();
    if (termo.length < 2) return;
    let ativo = true;
    const t = setTimeout(async () => {
      const { data } = await supabase
        .from('pacientes')
        .select('id, nome, telefone, cpf')
        .ilike('nome', `%${termo}%`)
        .order('nome')
        .limit(8);
      if (ativo) setSugestoes((data as PacienteResumo[]) ?? []);
    }, 250);
    return () => {
      ativo = false;
      clearTimeout(t);
    };
  }, [buscaPaciente]);

  function vincularPaciente(p: PacienteResumo & { email?: string | null }) {
    setForm((f) => ({
      ...f,
      paciente_id: p.id,
      paciente_nome: p.nome,
      nome: f.nome || p.nome,
      telefone: f.telefone || p.telefone || '',
    }));
    setBuscaPaciente('');
    setSugestoes([]);
  }

  function fechar() {
    if (alterou) onSalvo();
    else onFechar();
  }

  async function salvar(e: FormEvent) {
    e.preventDefault();
    setErro(null);
    if (!form.nome.trim()) return setErro('Informe o nome do lead.');
    if (!form.etapa_id) return setErro('Escolha a etapa do funil.');
    const valor = form.valor_estimado
      ? Number(form.valor_estimado.replace(/\./g, '').replace(',', '.'))
      : 0;
    if (!Number.isFinite(valor) || valor < 0) return setErro('Valor estimado inválido.');
    if (etapa?.tipo === 'PERDIDO' && !form.motivo_perda) {
      return setErro('Informe o motivo da perda.');
    }

    const dados = {
      etapa_id: form.etapa_id,
      nome: form.nome.trim(),
      telefone: form.telefone.trim() || null,
      email: form.email.trim() || null,
      origem: form.origem.trim() || null,
      procedimento_interesse: form.procedimento_interesse.trim() || null,
      valor_estimado: valor,
      responsavel_id: form.responsavel_id || null,
      proxima_acao: form.proxima_acao.trim() || null,
      proxima_acao_em: form.proxima_acao_em || null,
      motivo_perda: etapa?.tipo === 'PERDIDO' ? form.motivo_perda : null,
      observacoes: form.observacoes.trim() || null,
      paciente_id: form.paciente_id,
    };

    setSalvando(true);
    const { error } = id
      ? await supabase.from('crm_negociacoes').update(dados).eq('id', id)
      : await supabase.from('crm_negociacoes').insert(dados);
    setSalvando(false);
    if (error) return setErro('Não foi possível salvar: ' + error.message);
    onSalvo();
  }

  async function registrarAtividade(tipo: TipoAtividade, descricao: string) {
    if (!id) return;
    const { error } = await supabase
      .from('crm_atividades')
      .insert({ negociacao_id: id, tipo, descricao });
    if (error) {
      setErro('Não foi possível registrar no histórico: ' + error.message);
      return;
    }
    setAlterou(true);
    recarregarAtividades();
  }

  async function adicionarAtividade() {
    const texto = novaAtividade.texto.trim();
    if (!texto) return;
    await registrarAtividade(novaAtividade.tipo, texto);
    setNovaAtividade((a) => ({ ...a, texto: '' }));
  }

  function abrirWhatsApp() {
    const primeiroNome = form.nome.trim().split(' ')[0];
    const link = linkWhatsApp(form.telefone, primeiroNome ? `Olá ${primeiroNome}, tudo bem?` : '');
    if (!link) return;
    abrirLinkWhatsApp(link);
    registrarAtividade('WHATSAPP', 'Conversa iniciada pelo WhatsApp');
  }

  async function excluir() {
    if (!id) return;
    if (!await confirmar(`Excluir a negociação de "${negociacao?.nome}" e todo o histórico dela?`, { perigo: true })) return;
    const { error } = await supabase.from('crm_negociacoes').delete().eq('id', id);
    if (error) return setErro('Não foi possível excluir: ' + error.message);
    onSalvo();
  }

  async function abrirAgendamento() {
    if (!dataAgendar) return;
    const { data } = await supabase
      .from('agendamentos')
      .select('*')
      .eq('data', dataAgendar);
    setAgendando({
      data: new Date(`${dataAgendar}T12:00:00`),
      doDia: ((data as Agendamento[]) ?? []).filter(ocupaHorario),
    });
  }

  // Depois de agendar: histórico, próxima ação e etapa "Avaliação agendada" (se ainda antes dela).
  async function aposAgendar() {
    if (!id || !agendando) return;
    const dataISO = formatarDataISO(agendando.data);
    setAgendando(null);
    const etapaAgendada = acharEtapaAberta(etapas, 'AVALIACAO', /agend/i);
    const avancar =
      etapaAgendada && etapa && etapa.tipo === 'ABERTA' && etapa.ordem < etapaAgendada.ordem;
    const alteracoes = {
      proxima_acao: 'Consulta de avaliação',
      proxima_acao_em: dataISO,
      ...(avancar ? { etapa_id: etapaAgendada.id } : {}),
    };
    const { error } = await supabase.from('crm_negociacoes').update(alteracoes).eq('id', id);
    if (error) return avisar.erro('Não foi possível atualizar a negociação: ' + error.message);
    setForm((f) => ({
      ...f,
      proxima_acao: alteracoes.proxima_acao,
      proxima_acao_em: dataISO,
      etapa_id: avancar ? etapaAgendada.id : f.etapa_id,
    }));
    await registrarAtividade('AGENDAMENTO', `Consulta agendada para ${dataBR(dataISO)}`);
  }

  const etapasOrdenadas = [...etapas].sort((a, b) => a.ordem - b.ordem);
  const temWhatsApp = Boolean(linkWhatsApp(form.telefone));

  return (
    <Modal onFechar={fechar} rotulo="Negociação" onClick={fechar} className="fixed inset-0 bg-black/40 flex items-center justify-center p-2 sm:p-4 z-50">
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-xl border border-slate-200 shadow-lg w-full max-w-4xl max-h-[95vh] flex flex-col text-xs"
      >
        <div className="bg-marca-600 text-white px-4 py-2.5 flex items-center justify-between rounded-t-xl">
          <span className="font-bold text-sm truncate">
            {id ? `Negociação — ${negociacao?.nome}` : 'Novo lead'}
          </span>
          <button type="button" onClick={fechar} className="p-1 hover:bg-white/15 rounded">
            <X size={20} />
          </button>
        </div>

        <div className="flex-1 overflow-auto grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_320px]">
          <form id="form-negociacao" onSubmit={salvar} className="p-4 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label htmlFor="modalnegociacao-nome-do-lead" className={rotulo}>Nome do lead *</label>
                <input id="modalnegociacao-nome-do-lead" value={form.nome} onChange={(e) => alterar('nome', e.target.value)} className={campo} autoFocus={!id} />
              </div>
              <div>
                <label htmlFor="modalnegociacao-telefone-whatsapp" className={rotulo}>Telefone / WhatsApp</label>
                <input id="modalnegociacao-telefone-whatsapp" value={form.telefone} onChange={(e) => alterar('telefone', e.target.value)} className={campo} inputMode="tel" />
              </div>
              <div>
                <label htmlFor="modalnegociacao-e-mail" className={rotulo}>E-mail</label>
                <input id="modalnegociacao-e-mail" value={form.email} onChange={(e) => alterar('email', e.target.value)} className={campo} type="email" />
              </div>
              <div>
                <label htmlFor="modalnegociacao-origem" className={rotulo}>Origem</label>
                <input id="modalnegociacao-origem" list="crm-origens" value={form.origem} onChange={(e) => alterar('origem', e.target.value)} placeholder="Selecione ou digite" className={campo} />
                <datalist id="crm-origens">
                  {ORIGENS_LEAD.map((o) => <option key={o} value={o} />)}
                </datalist>
              </div>
              <div>
                <label htmlFor="modalnegociacao-responsavel" className={rotulo}>Responsável</label>
                <select id="modalnegociacao-responsavel" value={form.responsavel_id} onChange={(e) => alterar('responsavel_id', e.target.value)} className={campo}>
                  <option value="">—</option>
                  {profissionais.filter((p) => p.ativo || p.id === form.responsavel_id).map((p) => (
                    <option key={p.id} value={p.id}>{p.nome}</option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="modalnegociacao-procedimento-de-interesse" className={rotulo}>Procedimento de interesse</label>
                <input id="modalnegociacao-procedimento-de-interesse" list="crm-procedimentos" value={form.procedimento_interesse} onChange={(e) => alterar('procedimento_interesse', e.target.value)} className={campo} />
                <datalist id="crm-procedimentos">
                  {catalogo.flatMap((c) => c.itens).map((i) => <option key={i} value={i} />)}
                </datalist>
              </div>
              <div>
                <label htmlFor="modalnegociacao-valor-estimado-r" className={rotulo}>Valor estimado (R$)</label>
                <input id="modalnegociacao-valor-estimado-r" value={form.valor_estimado} onChange={(e) => alterar('valor_estimado', e.target.value)} placeholder="0,00" inputMode="decimal" className={campo} />
              </div>
              <div>
                <label htmlFor="modalnegociacao-etapa-do-funil" className={rotulo}>Etapa do funil</label>
                <select id="modalnegociacao-etapa-do-funil" value={form.etapa_id} onChange={(e) => alterar('etapa_id', e.target.value)} className={campo}>
                  {etapasOrdenadas.map((e) => (
                    <option key={e.id} value={e.id}>{e.nome}</option>
                  ))}
                </select>
              </div>
              {etapa?.tipo === 'PERDIDO' ? (
                <div>
                  <label htmlFor="modalnegociacao-motivo-da-perda" className={rotulo}>Motivo da perda *</label>
                  <input id="modalnegociacao-motivo-da-perda" list="crm-motivos" value={form.motivo_perda} onChange={(e) => alterar('motivo_perda', e.target.value)} placeholder="Selecione ou digite" className={campo} />
                  <datalist id="crm-motivos">
                    {MOTIVOS_PERDA.map((m) => <option key={m} value={m} />)}
                  </datalist>
                </div>
              ) : (
                <div />
              )}
              <div>
                <label htmlFor="modalnegociacao-proxima-acao" className={rotulo}>Próxima ação</label>
                <input id="modalnegociacao-proxima-acao" value={form.proxima_acao} onChange={(e) => alterar('proxima_acao', e.target.value)} placeholder="Ex.: ligar para apresentar o orçamento" className={campo} />
              </div>
              <div>
                <label htmlFor="modalnegociacao-data-da-proxima-acao" className={rotulo}>Data da próxima ação</label>
                <input id="modalnegociacao-data-da-proxima-acao" type="date" value={form.proxima_acao_em} onChange={(e) => alterar('proxima_acao_em', e.target.value)} className={campo} />
              </div>
            </div>

            <div>
              <label className={rotulo}>Paciente vinculado</label>
              {form.paciente_id ? (
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-slate-800">{form.paciente_nome || 'Paciente'}</span>
                  <Link href={`/pacientes/${form.paciente_id}`} className="inline-flex items-center gap-0.5 text-[12px] font-bold bg-marca-700 text-white px-2 py-0.5 rounded hover:bg-marca-800">
                    Ficha <ExternalLink size={13} />
                  </Link>
                  <button type="button" onClick={() => setForm((f) => ({ ...f, paciente_id: null, paciente_nome: '' }))} title="Desvincular" className="text-slate-500 hover:text-red-600">
                    <Unlink size={16} />
                  </button>
                </div>
              ) : (
                <div className="relative">
                  <Link2 size={16} className="absolute left-2 top-2 text-slate-400" />
                  <input value={buscaPaciente} onChange={(e) => setBuscaPaciente(e.target.value)} placeholder="Buscar paciente cadastrado para vincular..." className={`${campo} pl-7`} />
                  {buscaPaciente.trim().length >= 2 && sugestoes.length > 0 && (
                    <div className="absolute z-10 left-0 right-0 mt-1 bg-white border border-slate-200 rounded shadow-lg max-h-48 overflow-auto">
                      {sugestoes.map((p) => (
                        <button key={p.id} type="button" onClick={() => vincularPaciente(p)} className="w-full text-left px-3 py-1.5 hover:bg-marca-50">
                          <span className="font-semibold">{p.nome}</span>
                          {p.telefone && <span className="text-slate-500"> · {p.telefone}</span>}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div>
              <label htmlFor="modalnegociacao-observacoes" className={rotulo}>Observações</label>
              <textarea id="modalnegociacao-observacoes" value={form.observacoes} onChange={(e) => alterar('observacoes', e.target.value)} className={`${campo} min-h-[60px]`} />
            </div>

            {erro && <p className="text-red-600 bg-red-50 border border-red-200 rounded px-3 py-2">{erro}</p>}
          </form>

          <div className="border-t lg:border-t-0 lg:border-l border-slate-200 bg-slate-50/60 p-4 space-y-4">
            <div className="flex flex-wrap gap-1.5">
              <button type="button" onClick={abrirWhatsApp} disabled={!temWhatsApp} title={temWhatsApp ? 'Abrir conversa no WhatsApp' : 'Informe um telefone válido'} className="inline-flex items-center gap-1 font-bold bg-emerald-600 text-white px-2.5 py-1.5 rounded hover:bg-emerald-700 disabled:opacity-40">
                <MessageCircle size={16} /> WhatsApp
              </button>
              {form.email.includes('@') && (
                <a href={`mailto:${form.email}`} onClick={() => registrarAtividade('EMAIL', 'E-mail aberto para envio')} className="inline-flex items-center gap-1 font-bold bg-sky-600 text-white px-2.5 py-1.5 rounded hover:bg-sky-700">
                  E-mail
                </a>
              )}
            </div>

            {id ? (
              <div className="bg-white border border-slate-200 rounded p-2.5 space-y-1.5">
                <div className="font-bold text-slate-700 flex items-center gap-1">
                  <CalendarPlus size={16} /> Agendar avaliação
                </div>
                <div className="flex gap-1.5">
                  <input type="date" value={dataAgendar} onChange={(e) => setDataAgendar(e.target.value)} className={campo} />
                  <button type="button" onClick={abrirAgendamento} className="bg-marca-600 hover:bg-marca-700 text-white font-bold px-2.5 rounded whitespace-nowrap">
                    Escolher horário
                  </button>
                </div>
              </div>
            ) : (
              <p className="text-slate-500">Salve o lead para registrar contatos e agendar a avaliação.</p>
            )}

            {id && (
              <div>
                <div className="font-bold text-slate-700 flex items-center gap-1 mb-1.5">
                  <History size={16} /> Histórico de contatos
                </div>
                <div className="flex gap-1.5 mb-1.5">
                  <select value={novaAtividade.tipo} onChange={(e) => setNovaAtividade((a) => ({ ...a, tipo: e.target.value as TipoAtividade }))} className={`${campo} w-32`}>
                    {ATIVIDADES_MANUAIS.map((t) => <option key={t} value={t}>{ROTULO_ATIVIDADE[t]}</option>)}
                  </select>
                  <button type="button" onClick={adicionarAtividade} disabled={!novaAtividade.texto.trim()} className="border border-slate-300 bg-white hover:bg-slate-100 font-semibold px-2.5 rounded disabled:opacity-40">
                    Registrar
                  </button>
                </div>
                <textarea value={novaAtividade.texto} onChange={(e) => setNovaAtividade((a) => ({ ...a, texto: e.target.value }))} placeholder="O que foi conversado, objeções, combinados..." className={`${campo} min-h-[52px]`} />
                <ul className="mt-2 space-y-1.5 max-h-72 overflow-auto">
                  {atividades.map((a) => (
                    <li key={a.id} className="bg-white border border-slate-200 rounded px-2 py-1.5">
                      <div className="flex justify-between gap-2 text-[12px] text-slate-500">
                        <span className="font-bold uppercase text-marca-700">{ROTULO_ATIVIDADE[a.tipo] ?? a.tipo}</span>
                        <span>{momentoBR(a.em)}</span>
                      </div>
                      <div className="text-slate-800 whitespace-pre-wrap">{a.descricao}</div>
                      {a.autor && <div className="text-[12px] text-slate-400">{a.autor}</div>}
                    </li>
                  ))}
                  {atividades.length === 0 && <li className="text-slate-400">Nenhuma atividade ainda.</li>}
                </ul>
              </div>
            )}
          </div>
        </div>

        <div className="border-t border-slate-200 px-4 py-2.5 flex items-center justify-between gap-2">
          <div className="text-slate-500">
            {negociacao && (
              <>
                Criado em {momentoBR(negociacao.criado_em)}
                {negociacao.valor_estimado > 0 && ` · ${moeda(negociacao.valor_estimado)}`}
              </>
            )}
          </div>
          <div className="flex gap-2">
            {id && (
              <button type="button" onClick={excluir} className="inline-flex items-center gap-1 px-3 py-2 font-bold text-red-600 hover:bg-red-50 rounded-lg">
                <Trash2 size={16} /> Excluir
              </button>
            )}
            <button type="button" onClick={fechar} className="px-4 py-2 font-bold text-slate-600 hover:bg-slate-100 rounded-lg">
              Cancelar
            </button>
            <button type="submit" form="form-negociacao" disabled={salvando} className="bg-marca-600 hover:bg-marca-700 text-white px-4 py-2 rounded-lg font-bold disabled:opacity-50">
              {salvando ? 'Salvando...' : 'Salvar'}
            </button>
          </div>
        </div>
      </div>

      {agendando && (
        <div onClick={(e) => e.stopPropagation()}>
          <ModalNovoAgendamento
            data={agendando.data}
            dataISO={formatarDataISO(agendando.data)}
            horaInicial="09:00"
            agendamentosDoDia={agendando.doDia}
            prestadores={prestadores}
            unidades={unidades}
            pacienteInicial={{ id: form.paciente_id, nome: form.paciente_nome || form.nome }}
            onFechar={() => setAgendando(null)}
            onSalvo={aposAgendar}
          />
        </div>
      )}
    </Modal>
  );
}
