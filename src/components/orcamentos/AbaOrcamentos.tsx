'use client';

import { abrirWhatsApp, urlWhatsApp } from '@/lib/demo';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { formatarTelefoneWhatsApp } from '@/lib/agenda';
import {
  type ItemOrcamento,
  type Orcamento,
  type StatusOrcamento,
  COR_STATUS_ORCAMENTO,
  ROTULO_STATUS_ORCAMENTO,
  moeda,
  tokenSessao,
  useConvenios,
  useProfissionais,
  valorParcela,
} from '@/lib/gestao';
import { linkOrcamento } from '@/lib/publico';
import { extrairDadosProcedimento, rotuloRegiaoRegistro } from '@/lib/prontuario';
import { useClinicaAtual } from '@/lib/useClinicaAtual';
import type { OdontogramaRegistro, Paciente } from '@/types/database';
import {
  Check,
  ExternalLink,
  FileText,
  Mail,
  MessageCircle,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { avisar, confirmar } from '@/lib/avisos';
import { Modal } from '@/components/ui/Modal';
import { Carregando } from '@/components/ui/Carregando';

interface AbaOrcamentosProps {
  paciente: Paciente;
  registros: OdontogramaRegistro[];
}

const FORMAS = ['PIX', 'Cartão de Crédito', 'Cartão de Débito', 'Dinheiro', 'Boleto / Carnê', 'Transferência'];

function emDias(dias: number): string {
  const d = new Date();
  d.setDate(d.getDate() + dias);
  return d.toLocaleDateString('en-CA');
}

/** Texto curto de um item: procedimento, dente/região e face. */
function descreverItem(i: ItemOrcamento): string {
  const partes = [i.procedimento];
  if (i.dente) partes.push(`Dente ${i.dente}`);
  if (i.face && i.face !== 'Dente Inteiro') partes.push(i.face);
  return partes.join(' • ');
}

export function AbaOrcamentos({ paciente, registros }: AbaOrcamentosProps) {
  const clinica = useClinicaAtual();
  const [orcamentos, setOrcamentos] = useState<Orcamento[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [editando, setEditando] = useState<Orcamento | 'novo' | null>(null);

  const buscar = useCallback(
    () =>
      supabase
        .from('orcamentos')
        .select('*')
        .eq('paciente_id', paciente.id)
        .order('criado_em', { ascending: false }),
    [paciente.id]
  );

  const recarregar = useCallback(async () => {
    const { data, error } = await buscar();
    setOrcamentos((data as Orcamento[]) ?? []);
    setErro(error?.message ?? null);
  }, [buscar]);

  useEffect(() => {
    let ativo = true;
    buscar().then(({ data, error }) => {
      if (!ativo) return;
      setOrcamentos((data as Orcamento[]) ?? []);
      setErro(error?.message ?? null);
      setCarregando(false);
    });
    return () => {
      ativo = false;
    };
  }, [buscar]);

  async function alterarStatus(o: Orcamento, status: StatusOrcamento) {
    const alteracoes: Partial<Orcamento> = { status };
    if (status === 'APROVADO') alteracoes.aprovado_em = new Date().toISOString();
    if (status === 'ENVIADO' && !o.enviado_em) alteracoes.enviado_em = new Date().toISOString();
    const { error } = await supabase.from('orcamentos').update(alteracoes).eq('id', o.id);
    if (error) avisar.erro('Erro ao atualizar orçamento: ' + error.message);
    recarregar();
  }

  async function enviarWhatsApp(o: Orcamento) {
    const tel = paciente.telefone ? formatarTelefoneWhatsApp(paciente.telefone) : '';
    if (!tel) {
      avisar.info('Paciente sem telefone cadastrado.');
      return;
    }
    if (!clinica) {
      avisar.info('Ainda carregando os dados da clínica. Tente de novo.');
      return;
    }
    const primeiroNome = paciente.nome.split(' ')[0];
    const parcelas =
      o.parcelas > 1
        ? ` (${o.entrada > 0 ? `entrada de ${moeda(o.entrada)} + ` : ''}${o.parcelas}x de ${moeda(valorParcela(o))})`
        : '';
    const texto =
      `Olá ${primeiroNome}! Segue o orçamento nº ${o.numero} do seu tratamento na ${clinica.nome}: ` +
      `total de ${moeda(o.total)}${parcelas}. ` +
      `Veja os detalhes e aprove pelo link: ${linkOrcamento(o.token)}`;
    abrirWhatsApp(urlWhatsApp(tel, texto));
    // Abrir o WhatsApp não garante o envio: só a equipe sabe se a mensagem saiu.
    if (o.status !== 'RASCUNHO') return;
    const enviou = await confirmar(`A mensagem do orçamento nº ${o.numero} foi enviada pelo WhatsApp?`, {
      textoConfirmar: 'Sim, foi enviada',
      textoCancelar: 'Não',
    });
    if (enviou) await alterarStatus(o, 'ENVIADO');
  }

  async function enviarEmail(o: Orcamento) {
    if (!paciente.email) {
      avisar.info('Paciente sem e-mail cadastrado.');
      return;
    }
    const token = await tokenSessao();
    if (!token) return;
    const r = await fetch('/api/orcamentos/enviar', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ orcamentoId: o.id }),
    });
    const corpo = await r.json().catch(() => ({}));
    if (!r.ok) {
      avisar.erro('Não foi possível enviar: ' + (corpo.erro || r.statusText));
      return;
    }
    avisar.sucesso(`Orçamento enviado para ${paciente.email}.`);
    recarregar();
  }

  async function excluir(o: Orcamento) {
    if (!await confirmar(`Excluir o orçamento nº ${o.numero}? O link enviado ao paciente deixará de funcionar.`, { perigo: true })) return;
    const { error } = await supabase.from('orcamentos').delete().eq('id', o.id);
    if (error) avisar.erro('Erro ao excluir: ' + error.message);
    recarregar();
  }

  if (erro) {
    return (
      <div className="bg-amber-50 border border-amber-200 text-amber-800 text-xs rounded-lg p-3">
        Não foi possível carregar os orçamentos ({erro}). Confira se a migration
        <code className="mx-1 font-mono">20261122_gestao_clinica.sql</code> foi rodada.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-bold text-slate-800 flex items-center gap-2">
            <FileText size={22} className="text-marca-600" /> Orçamentos
          </h2>
          <p className="text-xs text-slate-500">
            Monte a partir dos procedimentos planejados no odontograma, envie por WhatsApp ou e-mail e
            acompanhe a aprovação.
          </p>
        </div>
        <button type="button" onClick={() => setEditando('novo')}
          className="inline-flex items-center gap-1.5 bg-marca-600 hover:bg-marca-700 text-white text-xs font-bold px-3.5 py-2 rounded-lg">
          <Plus size={19} /> Novo orçamento
        </button>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
        {carregando ? (
          <Carregando texto="Carregando..." className="p-6 text-center text-xs text-slate-400" />
        ) : orcamentos.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-400">Nenhum orçamento para este paciente.</div>
        ) : (
          orcamentos.map((o) => (
            <div key={o.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-slate-800 text-sm">Nº {o.numero}</span>
                  <span className={`text-[12px] font-bold border px-1.5 py-0.5 rounded ${COR_STATUS_ORCAMENTO[o.status]}`}>
                    {ROTULO_STATUS_ORCAMENTO[o.status]}
                    {o.status === 'APROVADO' && o.aprovado_pelo_paciente ? ' pelo paciente' : ''}
                  </span>
                  <span className="text-[12px] font-semibold bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded">
                    {o.tipo === 'CONVENIO' ? 'Convênio' : 'Particular'}
                  </span>
                </div>
                <div className="text-xs text-slate-500">
                  {new Date(o.criado_em).toLocaleDateString('pt-BR')} • {o.itens.length} item(ns)
                  {o.validade ? ` • válido até ${new Date(o.validade + 'T12:00:00').toLocaleDateString('pt-BR')}` : ''}
                  {o.enviado_em ? ` • enviado em ${new Date(o.enviado_em).toLocaleDateString('pt-BR')}` : ''}
                </div>
              </div>
              <div className="text-right">
                <div className="text-base font-extrabold text-slate-800">{moeda(o.total)}</div>
                {o.parcelas > 1 && (
                  <div className="text-[13px] text-slate-500">
                    {o.entrada > 0 ? `${moeda(o.entrada)} + ` : ''}
                    {o.parcelas}x {moeda(valorParcela(o))}
                  </div>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-1 w-full sm:w-auto justify-end">
                <a href={linkOrcamento(o.token)} target="_blank" rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[13px] font-bold border border-slate-300 text-slate-700 px-2 py-1 rounded hover:bg-slate-50"
                  title="Abrir para ver ou imprimir">
                  <ExternalLink size={15} /> Ver / imprimir
                </a>
                <button type="button" onClick={() => enviarWhatsApp(o)}
                  className="inline-flex items-center gap-1 text-[13px] font-bold bg-emerald-600 text-white px-2 py-1 rounded hover:bg-emerald-700">
                  <MessageCircle size={15} /> WhatsApp
                </button>
                <button type="button" onClick={() => enviarEmail(o)} disabled={!paciente.email}
                  title={paciente.email ? `Enviar para ${paciente.email}` : 'Paciente sem e-mail'}
                  className="inline-flex items-center gap-1 text-[13px] font-bold bg-sky-600 text-white px-2 py-1 rounded hover:bg-sky-700 disabled:opacity-40">
                  <Mail size={15} /> E-mail
                </button>
                {o.status !== 'APROVADO' && (
                  <>
                    <button type="button" onClick={() => alterarStatus(o, 'APROVADO')} title="Marcar como aprovado"
                      className="p-1.5 text-emerald-700 hover:bg-emerald-50 rounded"><Check size={18} /></button>
                    <button type="button" onClick={() => setEditando(o)} title="Editar"
                      className="p-1.5 text-slate-500 hover:text-marca-700 rounded"><Pencil size={18} /></button>
                  </>
                )}
                {o.status !== 'RECUSADO' && o.status !== 'APROVADO' && (
                  <button type="button" onClick={() => alterarStatus(o, 'RECUSADO')} title="Marcar como recusado"
                    className="p-1.5 text-rose-600 hover:bg-rose-50 rounded"><X size={18} /></button>
                )}
                <button type="button" onClick={() => excluir(o)} title="Excluir"
                  className="p-1.5 text-slate-400 hover:text-red-600 rounded"><Trash2 size={18} /></button>
              </div>
            </div>
          ))
        )}
      </div>

      {editando && (
        <EditorOrcamento
          paciente={paciente}
          registros={registros}
          orcamento={editando === 'novo' ? null : editando}
          onFechar={() => setEditando(null)}
          onSalvo={() => {
            setEditando(null);
            recarregar();
          }}
        />
      )}
    </div>
  );
}

interface EditorProps {
  paciente: Paciente;
  registros: OdontogramaRegistro[];
  orcamento: Orcamento | null;
  onFechar: () => void;
  onSalvo: () => void;
}

function EditorOrcamento({ paciente, registros, orcamento, onFechar, onSalvo }: EditorProps) {
  const { convenios } = useConvenios();
  const { profissionais } = useProfissionais();

  // Itens disponíveis: procedimentos planejados com valor (ou os itens do orçamento em edição).
  const itensIniciais = useMemo<(ItemOrcamento & { incluir: boolean })[]>(() => {
    if (orcamento) return orcamento.itens.map((i) => ({ ...i, incluir: true }));
    return registros
      .filter((r) => r.status === 'PLANEJADO')
      .map((r) => ({
        registro_id: r.id,
        // Sem o sufixo "(dd/mm/aaaa hh:mm - Profissional)" dos registros importados.
        procedimento: extrairDadosProcedimento(r).titulo,
        dente: rotuloRegiaoRegistro(r.procedimento) ? null : r.numero_dente,
        face: r.face,
        valor: Number(r.valor || 0),
        incluir: true,
      }));
  }, [orcamento, registros]);

  const [itens, setItens] = useState(itensIniciais);
  const [tipo, setTipo] = useState<Orcamento['tipo']>(
    orcamento?.tipo ?? (paciente.convenio_id ? 'CONVENIO' : 'PARTICULAR')
  );
  const [convenioId, setConvenioId] = useState(orcamento?.convenio_id ?? paciente.convenio_id ?? '');
  const [profissionalId, setProfissionalId] = useState(orcamento?.profissional_id ?? '');
  const [descontoModo, setDescontoModo] = useState<'PCT' | 'VALOR'>(orcamento ? 'VALOR' : 'PCT');
  const [descontoEntrada, setDescontoEntrada] = useState(orcamento ? String(orcamento.desconto) : '0');
  const [entrada, setEntrada] = useState(orcamento ? String(orcamento.entrada) : '0');
  const [parcelas, setParcelas] = useState(orcamento?.parcelas ?? 1);
  const [forma, setForma] = useState(orcamento?.forma_pagamento ?? 'PIX');
  const [validade, setValidade] = useState(orcamento?.validade ?? emDias(30));
  const [observacoes, setObservacoes] = useState(orcamento?.observacoes ?? '');
  const [novoItem, setNovoItem] = useState({ procedimento: '', valor: '' });
  const [salvando, setSalvando] = useState(false);

  const profissionalEscolhido =
    profissionalId || profissionais.find((p) => p.padrao && p.ativo)?.id || '';

  function escolherConvenio(id: string) {
    setConvenioId(id);
    const c = convenios.find((x) => x.id === id);
    if (c && !orcamento) {
      setDescontoModo('PCT');
      setDescontoEntrada(String(c.desconto_percentual || 0));
    }
  }

  const subtotal = itens.filter((i) => i.incluir).reduce((s, i) => s + Number(i.valor || 0), 0);
  const descontoNumero = Number(String(descontoEntrada).replace(',', '.')) || 0;
  const desconto = Math.min(
    subtotal,
    descontoModo === 'PCT' ? (subtotal * descontoNumero) / 100 : descontoNumero
  );
  const total = Math.max(0, subtotal - desconto);
  const entradaNumero = Math.min(total, Number(String(entrada).replace(',', '.')) || 0);
  const parcela = valorParcela({ total, entrada: entradaNumero, parcelas });

  function adicionarItemAvulso() {
    const valor = Number(novoItem.valor.replace(',', '.')) || 0;
    if (!novoItem.procedimento.trim()) return;
    setItens((l) => [...l, { procedimento: novoItem.procedimento.trim(), valor, incluir: true, registro_id: null }]);
    setNovoItem({ procedimento: '', valor: '' });
  }

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    const selecionados = itens.filter((i) => i.incluir).map((i) => ({
      registro_id: i.registro_id ?? null,
      procedimento: i.procedimento,
      dente: i.dente ?? null,
      face: i.face ?? null,
      valor: Number(Number(i.valor || 0).toFixed(2)),
    }));
    if (selecionados.length === 0) {
      avisar.info('Inclua ao menos um item no orçamento.');
      return;
    }
    if (tipo === 'CONVENIO' && !convenioId) {
      avisar.info('Escolha o convênio.');
      return;
    }
    setSalvando(true);
    const payload = {
      paciente_id: paciente.id,
      profissional_id: profissionalEscolhido || null,
      tipo,
      convenio_id: tipo === 'CONVENIO' ? convenioId : null,
      itens: selecionados,
      subtotal: Number(subtotal.toFixed(2)),
      desconto: Number(desconto.toFixed(2)),
      total: Number(total.toFixed(2)),
      entrada: Number(entradaNumero.toFixed(2)),
      parcelas,
      forma_pagamento: forma,
      validade: validade || null,
      observacoes: observacoes.trim() || null,
    };
    const { error } = orcamento
      ? await supabase.from('orcamentos').update(payload).eq('id', orcamento.id)
      : await supabase.from('orcamentos').insert(payload);
    setSalvando(false);
    if (error) {
      avisar.erro('Erro ao salvar orçamento: ' + error.message);
      return;
    }
    onSalvo();
  }

  const inputCls = 'w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-marca-500';
  const labelCls = 'block text-xs font-bold text-slate-700 mb-1';

  return (
    <Modal onFechar={onFechar} rotulo="Orçamento" className="fixed inset-0 bg-black/40 z-50 flex items-end sm:items-center justify-center sm:p-4">
      <form onSubmit={salvar} className="bg-white w-full sm:max-w-3xl rounded-t-2xl sm:rounded-2xl shadow-xl max-h-[94vh] flex flex-col">
        <div className="flex items-center justify-between px-5 py-3.5 border-b">
          <h2 className="font-bold text-slate-800 text-sm">
            {orcamento ? `Editar orçamento nº ${orcamento.numero}` : 'Novo orçamento'} — {paciente.nome}
          </h2>
          <button type="button" onClick={onFechar} className="p-1 text-slate-400 hover:text-slate-700"><X size={22} /></button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4">
          <div>
            <div className="text-xs font-bold text-slate-700 mb-1.5">Itens</div>
            {itens.length === 0 && (
              <p className="text-xs text-slate-500 mb-2">
                Nenhum procedimento planejado no odontograma. Lance os procedimentos como &quot;A realizar&quot;
                ou adicione itens avulsos abaixo.
              </p>
            )}
            <div className="border border-slate-200 rounded-lg divide-y divide-slate-100 max-h-64 overflow-y-auto">
              {itens.map((i, idx) => (
                <label key={idx} className="flex items-center gap-3 px-3 py-2 text-xs">
                  <input type="checkbox" checked={i.incluir}
                    onChange={(e) => setItens((l) => l.map((x, k) => (k === idx ? { ...x, incluir: e.target.checked } : x)))} />
                  <span className="flex-1 text-slate-700">{descreverItem(i)}</span>
                  <input type="number" step="0.01" min="0" value={i.valor}
                    onChange={(e) => setItens((l) => l.map((x, k) => (k === idx ? { ...x, valor: Number(e.target.value) } : x)))}
                    className="w-28 border border-slate-300 rounded px-2 py-1 text-right" />
                </label>
              ))}
            </div>
            <div className="flex gap-2 mt-2">
              <input className={inputCls} placeholder="Item avulso (ex.: Clareamento caseiro)" value={novoItem.procedimento}
                onChange={(e) => setNovoItem({ ...novoItem, procedimento: e.target.value })} />
              <input className="w-32 border border-slate-300 rounded-lg px-3 py-2 text-sm" placeholder="Valor" type="number" step="0.01" min="0"
                value={novoItem.valor} onChange={(e) => setNovoItem({ ...novoItem, valor: e.target.value })} />
              <button type="button" onClick={adicionarItemAvulso}
                className="px-3 border border-marca-600 text-marca-700 rounded-lg text-xs font-bold hover:bg-marca-50">Adicionar</button>
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
            <div>
              <label htmlFor="abaorcamentos-tipo" className={labelCls}>Tipo</label>
              <select id="abaorcamentos-tipo" className={inputCls} value={tipo} onChange={(e) => setTipo(e.target.value as Orcamento['tipo'])}>
                <option value="PARTICULAR">Particular</option>
                <option value="CONVENIO">Convênio</option>
              </select>
            </div>
            {tipo === 'CONVENIO' && (
              <div>
                <label htmlFor="abaorcamentos-convenio" className={labelCls}>Convênio</label>
                <select id="abaorcamentos-convenio" className={inputCls} value={convenioId} onChange={(e) => escolherConvenio(e.target.value)}>
                  <option value="">Escolha...</option>
                  {convenios.filter((c) => c.ativo || c.id === convenioId).map((c) => (
                    <option key={c.id} value={c.id}>{c.nome}</option>
                  ))}
                </select>
              </div>
            )}
            <div>
              <label htmlFor="abaorcamentos-profissional" className={labelCls}>Profissional</label>
              <select id="abaorcamentos-profissional" className={inputCls} value={profissionalEscolhido} onChange={(e) => setProfissionalId(e.target.value)}>
                <option value="">—</option>
                {profissionais.filter((p) => p.ativo || p.id === profissionalEscolhido).map((p) => (
                  <option key={p.id} value={p.id}>{p.nome}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="orcamento-desconto" className={labelCls}>Desconto</label>
              <div className="flex">
                <input id="orcamento-desconto" className="w-full border border-slate-300 rounded-l-lg px-3 py-2 text-sm" type="number" step="0.01" min="0"
                  value={descontoEntrada} onChange={(e) => setDescontoEntrada(e.target.value)} />
                <select id="orcamento-desconto-modo" aria-label="Tipo de desconto" className="border border-l-0 border-slate-300 rounded-r-lg px-2 text-sm bg-slate-50" value={descontoModo}
                  onChange={(e) => setDescontoModo(e.target.value as 'PCT' | 'VALOR')}>
                  <option value="PCT">%</option>
                  <option value="VALOR">R$</option>
                </select>
              </div>
            </div>
            <div>
              <label htmlFor="abaorcamentos-forma-de-pagamento" className={labelCls}>Forma de pagamento</label>
              <select id="abaorcamentos-forma-de-pagamento" className={inputCls} value={forma} onChange={(e) => setForma(e.target.value)}>
                {FORMAS.map((f) => <option key={f}>{f}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="abaorcamentos-entrada-r" className={labelCls}>Entrada (R$)</label>
              <input id="abaorcamentos-entrada-r" className={inputCls} type="number" step="0.01" min="0" value={entrada} onChange={(e) => setEntrada(e.target.value)} />
            </div>
            <div>
              <label htmlFor="abaorcamentos-parcelas" className={labelCls}>Parcelas</label>
              <select id="abaorcamentos-parcelas" className={inputCls} value={parcelas} onChange={(e) => setParcelas(Number(e.target.value))}>
                {Array.from({ length: 24 }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n}x</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="abaorcamentos-validade" className={labelCls}>Validade</label>
              <input id="abaorcamentos-validade" className={inputCls} type="date" value={validade} onChange={(e) => setValidade(e.target.value)} />
            </div>
          </div>

          <div>
            <label htmlFor="abaorcamentos-observacoes-aparecem-para-o-paciente" className={labelCls}>Observações (aparecem para o paciente)</label>
            <textarea id="abaorcamentos-observacoes-aparecem-para-o-paciente" rows={2} className={inputCls} value={observacoes} onChange={(e) => setObservacoes(e.target.value)} />
          </div>
        </div>

        <div className="border-t px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 bg-slate-50 rounded-b-2xl">
          <div className="text-xs text-slate-600 space-y-0.5">
            <div>Subtotal {moeda(subtotal)} {desconto > 0 && <>• Desconto −{moeda(desconto)}</>}</div>
            <div className="text-base font-extrabold text-slate-800">Total {moeda(total)}</div>
            {parcelas > 1 && (
              <div>{entradaNumero > 0 ? `Entrada ${moeda(entradaNumero)} + ` : ''}{parcelas}x de {moeda(parcela)}</div>
            )}
          </div>
          <button type="submit" disabled={salvando}
            className="bg-marca-600 hover:bg-marca-700 text-white px-5 py-2.5 rounded-lg text-xs font-bold disabled:opacity-50">
            {salvando ? 'Salvando...' : 'Salvar orçamento'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
