'use client';

import { MODO_DEMO, abrirWhatsApp } from '@/lib/demo';
import { useCallback, useEffect, useMemo, useState, type DragEvent } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  CalendarClock,
  Download,
  ExternalLink,
  Filter,
  MessageCircle,
  Plus,
  Search,
  Settings2,
  Target,
  TrendingUp,
  Trophy,
} from 'lucide-react';
import { supabase, buscarTodos } from '@/lib/supabase';
import { moeda, useProfissionais } from '@/lib/gestao';
import {
  MIGRATION_CRM,
  type EtapaCrm,
  type NegociacaoCrm,
  acaoAtrasada,
  acaoHoje,
  dataBR,
  faltaMigrationCrm,
  linkWhatsApp,
} from '@/lib/crm';
import { AutomacaoFunil } from '@/components/crm/AutomacaoFunil';
import { ModalNegociacao } from '@/components/crm/ModalNegociacao';
import { ModalEtapas } from '@/components/crm/ModalEtapas';
import { ModalImportarLeads } from '@/components/crm/ModalImportarLeads';
import { AcaoPorParametro } from '@/components/layout/AcaoPorParametro';
import { RecursoBloqueado } from '@/components/layout/RecursoBloqueado';
import { planoAtual, planoLibera, type Plano } from '@/lib/planos';
import { avisar } from '@/lib/avisos';
import { Carregando } from '@/components/ui/Carregando';

/** Negociações fechadas há mais que isso saem do quadro (a menos que se peça para ver). */
const DIAS_FECHADOS_VISIVEIS = 30;

async function carregarCrm() {
  const [etapas, negociacoes] = await Promise.all([
    supabase.from('crm_etapas').select('*').order('ordem', { ascending: true }),
    buscarTodos<NegociacaoCrm>((de, ate) =>
      supabase.from('crm_negociacoes').select('*').order('criado_em', { ascending: false }).range(de, ate)
    ),
  ]);
  return {
    etapas: (etapas.data as EtapaCrm[]) ?? [],
    negociacoes: negociacoes.data,
    erro: etapas.error?.message ?? negociacoes.error?.message ?? null,
  };
}

function CartaoNegociacao({
  n,
  etapa,
  responsavel,
  onAbrir,
}: {
  n: NegociacaoCrm;
  etapa: EtapaCrm | undefined;
  responsavel?: string;
  onAbrir: () => void;
}) {
  const atrasada = acaoAtrasada(n, etapa);
  const hoje = acaoHoje(n, etapa);
  const whatsapp = linkWhatsApp(n.telefone, `Olá ${n.nome.split(' ')[0]}, tudo bem?`);
  return (
    <div
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData('text/plain', n.id);
        e.dataTransfer.effectAllowed = 'move';
      }}
      onClick={onAbrir}
      className={`bg-white rounded-md border shadow-2xs px-2.5 py-2 cursor-pointer hover:border-marca-600 text-[13px] ${
        atrasada ? 'border-red-300' : 'border-slate-200'
      }`}
    >
      <div className="flex items-start justify-between gap-1">
        <span className="font-bold text-slate-800 text-xs leading-tight">{n.nome}</span>
        <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
          {n.paciente_id && (
            <Link href={`/pacientes/${n.paciente_id}`} title="Abrir ficha do paciente" className="text-slate-400 hover:text-marca-700">
              <ExternalLink size={15} />
            </Link>
          )}
          {whatsapp && (
            <a href={whatsapp} target="_blank" rel="noopener noreferrer" title="WhatsApp" onClick={(e) => { if (MODO_DEMO) { e.preventDefault(); abrirWhatsApp(whatsapp); } }} className="text-emerald-600 hover:text-emerald-700">
              <MessageCircle size={16} />
            </a>
          )}
        </div>
      </div>
      {n.procedimento_interesse && <div className="text-slate-600 truncate mt-0.5">{n.procedimento_interesse}</div>}
      <div className="flex flex-wrap items-center gap-1 mt-1">
        {n.valor_estimado > 0 && <span className="font-bold text-slate-800">{moeda(n.valor_estimado)}</span>}
        {n.origem && <span className="bg-slate-100 text-slate-600 px-1.5 rounded">{n.origem}</span>}
        {responsavel && <span className="bg-marca-50 text-marca-800 px-1.5 rounded">{responsavel}</span>}
      </div>
      {etapa?.tipo === 'PERDIDO' && n.motivo_perda && (
        <div className="mt-1 text-slate-500">Motivo: {n.motivo_perda}</div>
      )}
      {etapa?.tipo === 'ABERTA' && (n.proxima_acao || n.proxima_acao_em) && (
        <div
          className={`mt-1 flex items-center gap-1 ${
            atrasada ? 'text-red-600 font-bold' : hoje ? 'text-amber-700 font-bold' : 'text-slate-500'
          }`}
        >
          <CalendarClock size={14} className="shrink-0" />
          <span className="truncate">
            {n.proxima_acao_em ? dataBR(n.proxima_acao_em) : ''}
            {n.proxima_acao ? ` · ${n.proxima_acao}` : ''}
          </span>
        </div>
      )}
    </div>
  );
}

export default function CrmPage() {
  const [etapas, setEtapas] = useState<EtapaCrm[]>([]);
  const [negociacoes, setNegociacoes] = useState<NegociacaoCrm[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const { profissionais } = useProfissionais();
  const [plano, setPlano] = useState<Plano | null>(null);
  useEffect(() => {
    planoAtual().then(setPlano);
  }, []);

  const [busca, setBusca] = useState('');
  const [filtroResponsavel, setFiltroResponsavel] = useState('');
  const [filtroOrigem, setFiltroOrigem] = useState('');
  const [soAtrasadas, setSoAtrasadas] = useState(false);
  const [soHoje, setSoHoje] = useState(false);
  const [verFechadosAntigos, setVerFechadosAntigos] = useState(false);
  // Momento em que a tela abriu (referência para esconder os fechados antigos).
  const [abertoEm] = useState(() => Date.now());

  // undefined = fechado; null = lead novo.
  const [aberta, setAberta] = useState<NegociacaoCrm | null | undefined>(undefined);
  const [etapaNovoLead, setEtapaNovoLead] = useState<string | undefined>(undefined);
  const [editandoEtapas, setEditandoEtapas] = useState(false);
  const [importando, setImportando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [colunaAlvo, setColunaAlvo] = useState<string | null>(null);

  const aplicar = useCallback((r: Awaited<ReturnType<typeof carregarCrm>>) => {
    setEtapas(r.etapas);
    setNegociacoes(r.negociacoes);
    setErro(r.erro);
    setCarregando(false);
  }, []);

  const recarregar = useCallback(async () => aplicar(await carregarCrm()), [aplicar]);

  useEffect(() => {
    let ativo = true;
    carregarCrm().then((r) => {
      if (ativo) aplicar(r);
    });
    return () => {
      ativo = false;
    };
  }, [aplicar]);

  const etapaPorId = useMemo(() => new Map(etapas.map((e) => [e.id, e])), [etapas]);
  const nomeProfissional = useMemo(() => new Map(profissionais.map((p) => [p.id, p.nome])), [profissionais]);
  const origens = useMemo(
    () => [...new Set(negociacoes.map((n) => n.origem).filter((o): o is string => Boolean(o)))].sort(),
    [negociacoes]
  );

  // ---------------------------------------------------------------- indicadores
  const indicadores = useMemo(() => {
    const tipo = (n: NegociacaoCrm) => etapaPorId.get(n.etapa_id)?.tipo;
    const abertas = negociacoes.filter((n) => tipo(n) === 'ABERTA');
    const ganhas = negociacoes.filter((n) => tipo(n) === 'GANHO');
    const perdidas = negociacoes.filter((n) => tipo(n) === 'PERDIDO');
    const inicioMes = new Date();
    inicioMes.setDate(1);
    inicioMes.setHours(0, 0, 0, 0);
    const ganhasMes = ganhas.filter((n) => n.fechado_em && new Date(n.fechado_em) >= inicioMes);
    const soma = (l: NegociacaoCrm[]) => l.reduce((s, n) => s + Number(n.valor_estimado || 0), 0);
    const fechadas = ganhas.length + perdidas.length;
    return {
      abertas: abertas.length,
      valorAberto: soma(abertas),
      ganhasMes: ganhasMes.length,
      valorGanhoMes: soma(ganhasMes),
      conversao: fechadas ? Math.round((ganhas.length / fechadas) * 100) : null,
      ganhas: ganhas.length,
      perdidas: perdidas.length,
      atrasadas: abertas.filter((n) => acaoAtrasada(n, etapaPorId.get(n.etapa_id))).length,
      hoje: abertas.filter((n) => acaoHoje(n, etapaPorId.get(n.etapa_id))).length,
    };
  }, [negociacoes, etapaPorId]);

  // ---------------------------------------------------------------- filtros
  const visiveis = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    const limite = abertoEm - DIAS_FECHADOS_VISIVEIS * 86400000;
    return negociacoes.filter((n) => {
      const etapa = etapaPorId.get(n.etapa_id);
      if (!verFechadosAntigos && etapa?.tipo !== 'ABERTA' && n.fechado_em && new Date(n.fechado_em).getTime() < limite) {
        return false;
      }
      if (filtroResponsavel && n.responsavel_id !== filtroResponsavel) return false;
      if (filtroOrigem && n.origem !== filtroOrigem) return false;
      if (soAtrasadas && !acaoAtrasada(n, etapa)) return false;
      if (soHoje && !acaoHoje(n, etapa)) return false;
      if (!termo) return true;
      return [n.nome, n.telefone, n.email, n.procedimento_interesse, n.campanha].some((c) =>
        c?.toLowerCase().includes(termo)
      );
    });
  }, [negociacoes, etapaPorId, busca, filtroResponsavel, filtroOrigem, soAtrasadas, soHoje, verFechadosAntigos, abertoEm]);

  const porEtapa = useMemo(() => {
    const mapa = new Map<string, NegociacaoCrm[]>();
    for (const n of visiveis) {
      const l = mapa.get(n.etapa_id) ?? [];
      l.push(n);
      mapa.set(n.etapa_id, l);
    }
    // Abertas: próxima ação mais urgente primeiro; fechadas: mais recentes primeiro.
    for (const [id, l] of mapa) {
      const tipo = etapaPorId.get(id)?.tipo;
      l.sort((a, b) =>
        tipo === 'ABERTA'
          ? (a.proxima_acao_em ?? '9999').localeCompare(b.proxima_acao_em ?? '9999')
          : (b.fechado_em ?? b.atualizado_em).localeCompare(a.fechado_em ?? a.atualizado_em)
      );
    }
    return mapa;
  }, [visiveis, etapaPorId]);

  const contagemPorEtapa = useMemo(() => {
    const c: Record<string, number> = {};
    for (const n of negociacoes) c[n.etapa_id] = (c[n.etapa_id] ?? 0) + 1;
    return c;
  }, [negociacoes]);

  // ---------------------------------------------------------------- arrastar
  async function soltar(e: DragEvent, etapa: EtapaCrm) {
    e.preventDefault();
    setColunaAlvo(null);
    const id = e.dataTransfer.getData('text/plain');
    const n = negociacoes.find((x) => x.id === id);
    if (!n || n.etapa_id === etapa.id) return;
    // Perdido exige motivo: abre o cartão já na etapa nova.
    if (etapa.tipo === 'PERDIDO') {
      setAberta({ ...n, etapa_id: etapa.id });
      return;
    }
    const anterior = negociacoes;
    setNegociacoes((l) => l.map((x) => (x.id === id ? { ...x, etapa_id: etapa.id } : x)));
    const { error } = await supabase.from('crm_negociacoes').update({ etapa_id: etapa.id }).eq('id', id);
    if (error) {
      setNegociacoes(anterior);
      avisar.erro('Não foi possível mover: ' + error.message);
      return;
    }
    recarregar();
  }

  const semMigration = faltaMigrationCrm(erro);
  const etapasOrdenadas = [...etapas].sort((a, b) => a.ordem - b.ordem);

  function fecharModal() {
    setAberta(undefined);
    setEtapaNovoLead(undefined);
  }

  if (plano && !planoLibera(plano, 'crm')) {
    return <RecursoBloqueado titulo="CRM de vendas" />;
  }

  return (
    <div className="p-4 md:p-6 space-y-3 text-xs">
      <AcaoPorParametro pronto={!carregando && etapas.length > 0} onAcao={() => setAberta(null)} />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-bold text-slate-800 flex items-center gap-2">
            <Target size={24} className="text-marca-600" /> CRM de vendas
          </h1>
          <p className="text-slate-500">Funil de leads: do primeiro contato ao tratamento fechado.</p>
        </div>
        {!semMigration && (
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setEditandoEtapas(true)} className="inline-flex items-center gap-1 border border-slate-300 bg-white hover:bg-slate-50 font-bold text-slate-700 px-3 py-2 rounded-lg">
              <Settings2 size={18} /> Etapas
            </button>
            <button type="button" onClick={() => setImportando(true)} className="inline-flex items-center gap-1 border border-slate-300 bg-white hover:bg-slate-50 font-bold text-slate-700 px-3 py-2 rounded-lg">
              <Download size={18} /> Importar leads
            </button>
            <button type="button" onClick={() => setAberta(null)} className="inline-flex items-center gap-1 bg-marca-600 hover:bg-marca-700 text-white font-bold px-3 py-2 rounded-lg">
              <Plus size={18} /> Novo lead
            </button>
          </div>
        )}
      </div>

      {semMigration ? (
        <div className="bg-amber-50 border border-amber-300 text-amber-900 rounded-lg p-4 flex gap-2">
          <AlertTriangle size={22} className="shrink-0" />
          <div>
            <p className="font-bold">O CRM ainda não está ativado no banco de dados.</p>
            <p className="mt-1">
              Rode a migration <code className="bg-white/70 px-1 rounded">{MIGRATION_CRM}</code> no SQL Editor do
              Supabase e recarregue esta página. O restante do sistema funciona normalmente.
            </p>
          </div>
        </div>
      ) : erro ? (
        <p className="text-red-600 bg-red-50 border border-red-200 rounded px-3 py-2">Erro ao carregar o CRM: {erro}</p>
      ) : null}

      {aviso && (
        <p className="bg-emerald-50 border border-emerald-200 text-emerald-800 rounded px-3 py-2 flex justify-between">
          {aviso}
          <button type="button" onClick={() => setAviso(null)} className="font-bold">×</button>
        </p>
      )}

      {!semMigration && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-2">
            <div className="bg-white border border-slate-200 rounded-lg p-3">
              <div className="text-slate-500 font-semibold">Em negociação</div>
              <div className="text-lg font-bold text-slate-800">{indicadores.abertas}</div>
              <div className="text-slate-500">{moeda(indicadores.valorAberto)} no funil</div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-3">
              <div className="text-slate-500 font-semibold flex items-center gap-1"><Trophy size={15} /> Ganhos no mês</div>
              <div className="text-lg font-bold text-emerald-700">{indicadores.ganhasMes}</div>
              <div className="text-slate-500">{moeda(indicadores.valorGanhoMes)}</div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-3">
              <div className="text-slate-500 font-semibold flex items-center gap-1"><TrendingUp size={15} /> Taxa de conversão</div>
              <div className="text-lg font-bold text-slate-800">{indicadores.conversao === null ? '—' : `${indicadores.conversao}%`}</div>
              <div className="text-slate-500">{indicadores.ganhas} ganho(s) · {indicadores.perdidas} perdido(s)</div>
            </div>
            <button type="button" onClick={() => { setSoAtrasadas((v) => !v); setSoHoje(false); }} className={`text-left border rounded-lg p-3 ${soAtrasadas ? 'bg-red-50 border-red-300' : 'bg-white border-slate-200 hover:border-red-300'}`}>
              <div className="text-slate-500 font-semibold flex items-center gap-1"><AlertTriangle size={15} /> Ações atrasadas</div>
              <div className={`text-lg font-bold ${indicadores.atrasadas ? 'text-red-600' : 'text-slate-800'}`}>{indicadores.atrasadas}</div>
              <div className="text-slate-500">{soAtrasadas ? 'Mostrando só as atrasadas' : 'Clique para filtrar'}</div>
            </button>
            <button type="button" aria-pressed={soHoje} onClick={() => { setSoHoje((v) => !v); setSoAtrasadas(false); }} className={`text-left border rounded-lg p-3 ${soHoje ? 'bg-amber-50 border-amber-300' : 'bg-white border-slate-200 hover:border-amber-300'}`}>
              <div className="text-slate-500 font-semibold flex items-center gap-1"><CalendarClock size={15} /> Para hoje</div>
              <div className={`text-lg font-bold ${indicadores.hoje ? 'text-amber-700' : 'text-slate-800'}`}>{indicadores.hoje}</div>
              <div className="text-slate-500">{soHoje ? 'Mostrando só os de hoje' : 'Clique para filtrar'}</div>
            </button>
          </div>

          {etapas.some((e) => e.chave) && <AutomacaoFunil />}

          <div className="bg-white border border-slate-200 rounded-lg p-2 flex flex-wrap items-center gap-2">
            <Filter size={18} className="text-slate-400" />
            <div className="relative">
              <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar nome, telefone, procedimento..." className="border border-slate-300 rounded px-2.5 py-1.5 pr-7 w-60 focus:outline-none focus:border-marca-600" />
              <Search size={16} className="absolute right-2 top-2 text-slate-400" />
            </div>
            <select value={filtroResponsavel} onChange={(e) => setFiltroResponsavel(e.target.value)} className="border border-slate-300 rounded px-2 py-1.5">
              <option value="">Todos os responsáveis</option>
              {profissionais.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
            </select>
            <select value={filtroOrigem} onChange={(e) => setFiltroOrigem(e.target.value)} className="border border-slate-300 rounded px-2 py-1.5">
              <option value="">Todas as origens</option>
              {origens.map((o) => <option key={o} value={o}>{o}</option>)}
            </select>
            <label className="inline-flex items-center gap-1 text-slate-600">
              <input type="checkbox" checked={verFechadosAntigos} onChange={(e) => setVerFechadosAntigos(e.target.checked)} />
              Mostrar fechados há mais de {DIAS_FECHADOS_VISIVEIS} dias
            </label>
          </div>

          {carregando ? (
            <Carregando texto="Carregando funil..." className="p-8 text-center text-slate-400" />
          ) : (
            <div className="flex gap-2.5 overflow-x-auto pb-3 items-start">
              {etapasOrdenadas.map((etapa) => {
                const lista = porEtapa.get(etapa.id) ?? [];
                const valor = lista.reduce((s, n) => s + Number(n.valor_estimado || 0), 0);
                return (
                  <div
                    key={etapa.id}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setColunaAlvo(etapa.id);
                    }}
                    onDragLeave={() => setColunaAlvo((c) => (c === etapa.id ? null : c))}
                    onDrop={(e) => soltar(e, etapa)}
                    className={`w-64 shrink-0 rounded-lg border flex flex-col max-h-[70vh] ${
                      colunaAlvo === etapa.id ? 'bg-marca-50 border-marca-400' : 'bg-slate-100/80 border-slate-200'
                    }`}
                  >
                    <div className="px-2.5 pt-2 pb-1.5 border-t-4 rounded-t-lg" style={{ borderTopColor: etapa.cor }}>
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-bold text-slate-800 truncate">{etapa.nome}</span>
                        <span className="bg-white text-slate-600 font-bold px-1.5 rounded">{lista.length}</span>
                      </div>
                      <div className="text-slate-500 text-[13px]">{moeda(valor)}</div>
                    </div>
                    <div className="flex-1 overflow-y-auto px-1.5 pb-1.5 space-y-1.5 min-h-[60px]">
                      {lista.map((n) => (
                        <CartaoNegociacao
                          key={n.id}
                          n={n}
                          etapa={etapa}
                          responsavel={n.responsavel_id ? nomeProfissional.get(n.responsavel_id) : undefined}
                          onAbrir={() => setAberta(n)}
                        />
                      ))}
                    </div>
                    {etapa.tipo === 'ABERTA' && (
                      <button
                        type="button"
                        onClick={() => {
                          setEtapaNovoLead(etapa.id);
                          setAberta(null);
                        }}
                        className="text-left px-2.5 py-1.5 text-marca-600 font-bold hover:bg-white/70 rounded-b-lg"
                      >
                        + Adicionar lead
                      </button>
                    )}
                  </div>
                );
              })}
              {etapasOrdenadas.length === 0 && (
                <p className="text-slate-500 p-6">Nenhuma etapa no funil. Use “Etapas” para criar.</p>
              )}
            </div>
          )}
        </>
      )}

      {aberta !== undefined && (
        <ModalNegociacao
          key={aberta?.id ?? 'novo'}
          negociacao={aberta}
          etapas={etapas}
          profissionais={profissionais}
          pacienteNome={aberta?.paciente_id ? aberta.nome : ''}
          etapaInicialId={etapaNovoLead}
          onFechar={fecharModal}
          onSalvo={() => {
            fecharModal();
            recarregar();
          }}
        />
      )}
      {editandoEtapas && (
        <ModalEtapas
          etapas={etapas}
          contagem={contagemPorEtapa}
          onFechar={() => setEditandoEtapas(false)}
          onSalvo={() => {
            setEditandoEtapas(false);
            recarregar();
          }}
        />
      )}
      {importando && (
        <ModalImportarLeads
          etapas={etapas}
          negociacoes={negociacoes}
          onFechar={() => setImportando(false)}
          onImportado={(qtd) => {
            setImportando(false);
            setAviso(`${qtd} lead(s) importado(s) para o funil.`);
            recarregar();
          }}
        />
      )}
    </div>
  );
}
