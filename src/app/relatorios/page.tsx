'use client';

import { useEffect, useRef, useState } from 'react';
import { FileBarChart, FileSpreadsheet, Loader2, Play, Printer, TriangleAlert } from 'lucide-react';
import { formatarDataISO, ROTULO_STATUS_AGENDAMENTO } from '@/lib/agenda';
import { limitesDoMes, useConvenios, usePrestadoresAgenda } from '@/lib/gestao';
import {
  GRUPOS,
  RELATORIOS,
  descreverPeriodo,
  type DefinicaoRelatorio,
  type Filtros,
  type Resultado,
} from '@/lib/relatorios';
import { avisar } from '@/lib/avisos';
import { exportarExcel, exportarPdf, formatarValor, type Cabecalho } from '@/lib/relatorios-exportar';
import { RecursoBloqueado } from '@/components/layout/RecursoBloqueado';
import { planoAtual, planoLibera, type Plano } from '@/lib/planos';

/** Linhas mostradas por seção na tela (a exportação leva todas). */
const LIMITE_TELA = 500;

const inputCls =
  'border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-teal-500';

const COR_TOM = {
  positivo: 'text-emerald-700',
  negativo: 'text-rose-700',
  alerta: 'text-amber-700',
} as const;

function filtrosPadrao(def: DefinicaoRelatorio, anterior?: Filtros): Filtros {
  const hoje = formatarDataISO(new Date());
  const mes = limitesDoMes(new Date());
  const periodo = def.periodoPadrao === 'hoje' ? { inicio: hoje, fim: hoje } : mes;
  return {
    ...periodo,
    usarPeriodo: false,
    prestador: anterior?.prestador ?? '',
    status: '',
    procedimento: '',
    convenio: anterior?.convenio ?? '',
  };
}

export default function RelatoriosPage() {
  const [plano, setPlano] = useState<Plano | null>(null);
  useEffect(() => {
    planoAtual().then(setPlano);
  }, []);
  const [def, setDef] = useState<DefinicaoRelatorio>(RELATORIOS[0]);
  const [filtros, setFiltros] = useState<Filtros>(() => filtrosPadrao(RELATORIOS[0]));
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const [cabecalho, setCabecalho] = useState<Cabecalho | null>(null);
  const [gerando, setGerando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const execucao = useRef(0);

  const prestadores = usePrestadoresAgenda();
  const { convenios } = useConvenios();

  function rotulosFiltros(d: DefinicaoRelatorio, f: Filtros): string[] {
    const r: string[] = [];
    if (d.campos?.includes('prestador') && f.prestador) r.push(`Profissional: ${f.prestador}`);
    if (d.campos?.includes('statusAgenda') && f.status)
      r.push(`Situação: ${ROTULO_STATUS_AGENDAMENTO[f.status as keyof typeof ROTULO_STATUS_AGENDAMENTO] ?? f.status}`);
    if (d.campos?.includes('procedimento') && f.procedimento.trim()) r.push(`Motivo contém: ${f.procedimento.trim()}`);
    if (d.campos?.includes('convenio') && f.convenio)
      r.push(`Convênio: ${convenios.find((c) => c.id === f.convenio)?.nome ?? f.convenio}`);
    return r;
  }

  async function gerar(d: DefinicaoRelatorio, f: Filtros) {
    if (d.periodo === 'obrigatorio' || (d.periodo === 'opcional' && f.usarPeriodo)) {
      if (!f.inicio || !f.fim || f.inicio > f.fim) {
        setErro('Informe um período válido (data inicial menor ou igual à final).');
        return;
      }
    }
    const id = ++execucao.current;
    setGerando(true);
    setErro(null);
    try {
      const r = await d.gerar(f);
      if (id !== execucao.current) return;
      setResultado(r);
      setCabecalho({ titulo: d.titulo, periodo: descreverPeriodo(d, f), filtros: rotulosFiltros(d, f) });
    } catch (e) {
      if (id !== execucao.current) return;
      setResultado(null);
      setErro(e instanceof Error ? e.message : String(e));
    } finally {
      if (id === execucao.current) setGerando(false);
    }
  }

  // Primeiro relatório ao abrir a tela.
  useEffect(() => {
    const id = ++execucao.current;
    const d = RELATORIOS[0];
    const f = filtrosPadrao(d);
    d.gerar(f)
      .then((r) => {
        if (id !== execucao.current) return;
        setResultado(r);
        setCabecalho({ titulo: d.titulo, periodo: descreverPeriodo(d, f), filtros: [] });
      })
      .catch((e) => {
        if (id === execucao.current) setErro(e instanceof Error ? e.message : String(e));
      })
      .finally(() => {
        if (id === execucao.current) setGerando(false);
      });
  }, []);

  function escolher(d: DefinicaoRelatorio) {
    const f = filtrosPadrao(d, filtros);
    setDef(d);
    setFiltros(f);
    setResultado(null);
    gerar(d, f);
  }

  const alterar = (parcial: Partial<Filtros>) => setFiltros((f) => ({ ...f, ...parcial }));

  function atalhoPeriodo(tipo: 'hoje' | 'mes' | 'mesAnterior' | 'ano') {
    const h = new Date();
    if (tipo === 'hoje') {
      const d = formatarDataISO(h);
      return alterar({ inicio: d, fim: d, usarPeriodo: true });
    }
    if (tipo === 'mes') return alterar({ ...limitesDoMes(h), usarPeriodo: true });
    if (tipo === 'mesAnterior')
      return alterar({ ...limitesDoMes(new Date(h.getFullYear(), h.getMonth() - 1, 1)), usarPeriodo: true });
    alterar({ inicio: `${h.getFullYear()}-01-01`, fim: `${h.getFullYear()}-12-31`, usarPeriodo: true });
  }

  function pdf() {
    if (!resultado || !cabecalho) return;
    exportarPdf(cabecalho, resultado);
  }

  const mostraPeriodo = def.periodo === 'obrigatorio' || def.periodo === 'opcional';
  const periodoAtivo = def.periodo === 'obrigatorio' || filtros.usarPeriodo;

  if (plano && !planoLibera(plano, 'relatorios')) {
    return <RecursoBloqueado titulo="Relatórios" />;
  }

  return (
    <div className="p-4 md:p-6 space-y-4 max-w-7xl">
      <div>
        <h1 className="text-xl font-bold text-slate-800 flex items-center gap-2">
          <FileBarChart size={24} className="text-teal-600" /> Relatórios
        </h1>
        <p className="text-xs text-slate-500">
          Financeiro, agendamentos, pacientes e clínica, com exportação em Excel e PDF.
        </p>
      </div>

      <div className="flex flex-col lg:flex-row gap-4 items-start">
        {/* Lista de relatórios */}
        <nav className="w-full lg:w-64 shrink-0 bg-white border border-slate-200 rounded-xl p-2 space-y-3">
          <select
            className={`${inputCls} w-full lg:hidden`}
            value={def.id}
            onChange={(e) => escolher(RELATORIOS.find((r) => r.id === e.target.value) ?? RELATORIOS[0])}
            aria-label="Relatório"
          >
            {GRUPOS.map((g) => (
              <optgroup key={g} label={g}>
                {RELATORIOS.filter((r) => r.grupo === g).map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.titulo}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
          {GRUPOS.map((g) => (
            <div key={g} className="hidden lg:block">
              <div className="px-2 pb-1 text-[12px] font-bold uppercase tracking-wide text-slate-400">{g}</div>
              {RELATORIOS.filter((r) => r.grupo === g).map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => escolher(r)}
                  className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs transition ${
                    r.id === def.id
                      ? 'bg-teal-600 text-white font-semibold'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {r.titulo}
                </button>
              ))}
            </div>
          ))}
        </nav>

        <div className="flex-1 min-w-0 space-y-4 w-full">
          {/* Filtros */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <div>
              <h2 className="text-sm font-bold text-slate-800">{def.titulo}</h2>
              <p className="text-xs text-slate-500">{def.descricao}</p>
            </div>

            <form
              className="flex flex-wrap items-end gap-3"
              onSubmit={(e) => {
                e.preventDefault();
                gerar(def, filtros);
              }}
            >
              {mostraPeriodo && (
                <div className="space-y-1">
                  {def.periodo === 'opcional' ? (
                    <label className="flex items-center gap-1.5 text-[13px] font-semibold text-slate-600">
                      <input
                        type="checkbox"
                        checked={filtros.usarPeriodo}
                        onChange={(e) => alterar({ usarPeriodo: e.target.checked })}
                      />
                      {def.rotuloPeriodo ?? 'Filtrar por período'}
                    </label>
                  ) : (
                    <div className="text-[13px] font-semibold text-slate-600">{def.rotuloPeriodo ?? 'Período'}</div>
                  )}
                  <div className="flex items-center gap-1.5">
                    <input
                      type="date"
                      className={inputCls}
                      value={filtros.inicio}
                      disabled={!periodoAtivo}
                      onChange={(e) => alterar({ inicio: e.target.value })}
                      aria-label="Data inicial"
                    />
                    <span className="text-xs text-slate-400">a</span>
                    <input
                      type="date"
                      className={inputCls}
                      value={filtros.fim}
                      disabled={!periodoAtivo}
                      onChange={(e) => alterar({ fim: e.target.value })}
                      aria-label="Data final"
                    />
                  </div>
                </div>
              )}

              {def.periodo === 'ate' && (
                <label className="space-y-1">
                  <div className="text-[13px] font-semibold text-slate-600">{def.rotuloPeriodo ?? 'Até'}</div>
                  <input
                    type="date"
                    className={inputCls}
                    value={filtros.fim}
                    onChange={(e) => alterar({ fim: e.target.value })}
                  />
                </label>
              )}

              {def.campos?.includes('prestador') && (
                <label className="space-y-1">
                  <div className="text-[13px] font-semibold text-slate-600">Profissional</div>
                  <select className={inputCls} value={filtros.prestador} onChange={(e) => alterar({ prestador: e.target.value })}>
                    <option value="">Todos</option>
                    {prestadores.map((p) => (
                      <option key={p.nome} value={p.nome}>
                        {p.nome}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              {def.campos?.includes('statusAgenda') && (
                <label className="space-y-1">
                  <div className="text-[13px] font-semibold text-slate-600">Situação</div>
                  <select className={inputCls} value={filtros.status} onChange={(e) => alterar({ status: e.target.value })}>
                    <option value="">Todas</option>
                    {Object.entries(ROTULO_STATUS_AGENDAMENTO).map(([v, r]) => (
                      <option key={v} value={v}>
                        {r}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              {def.campos?.includes('procedimento') && (
                <label className="space-y-1">
                  <div className="text-[13px] font-semibold text-slate-600">Motivo / procedimento</div>
                  <input
                    className={inputCls}
                    placeholder="Ex.: avaliação, limpeza"
                    value={filtros.procedimento}
                    onChange={(e) => alterar({ procedimento: e.target.value })}
                  />
                </label>
              )}

              {def.campos?.includes('convenio') && (
                <label className="space-y-1">
                  <div className="text-[13px] font-semibold text-slate-600">Convênio</div>
                  <select className={inputCls} value={filtros.convenio} onChange={(e) => alterar({ convenio: e.target.value })}>
                    <option value="">Todos</option>
                    {convenios.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.nome}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              <button
                type="submit"
                disabled={gerando}
                className="inline-flex items-center gap-1.5 bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white text-xs font-bold px-3.5 py-2 rounded-lg"
              >
                {gerando ? <Loader2 size={18} className="animate-spin" /> : <Play size={18} />}
                Gerar relatório
              </button>

              <div className="flex gap-2 ml-auto">
                <button
                  type="button"
                  disabled={!resultado || gerando}
                  onClick={() =>
                    resultado &&
                    cabecalho &&
                    exportarExcel(cabecalho, resultado).catch(() => avisar.erro('Não foi possível gerar a planilha. Tente de novo.'))
                  }
                  className="inline-flex items-center gap-1.5 border border-emerald-600 text-emerald-700 hover:bg-emerald-50 disabled:opacity-40 text-xs font-bold px-3 py-2 rounded-lg"
                >
                  <FileSpreadsheet size={18} /> Excel
                </button>
                <button
                  type="button"
                  disabled={!resultado || gerando}
                  onClick={pdf}
                  className="inline-flex items-center gap-1.5 border border-slate-400 text-slate-700 hover:bg-slate-50 disabled:opacity-40 text-xs font-bold px-3 py-2 rounded-lg"
                >
                  <Printer size={18} /> PDF / imprimir
                </button>
              </div>
            </form>

            {mostraPeriodo && periodoAtivo && (
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    ['hoje', 'Hoje'],
                    ['mes', 'Este mês'],
                    ['mesAnterior', 'Mês anterior'],
                    ['ano', 'Este ano'],
                  ] as const
                ).map(([k, r]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => atalhoPeriodo(k)}
                    className="text-[13px] px-2 py-0.5 rounded-full border border-slate-300 text-slate-600 hover:bg-slate-100"
                  >
                    {r}
                  </button>
                ))}
              </div>
            )}
          </div>

          {erro && (
            <div className="bg-rose-50 border border-rose-200 text-rose-800 text-xs rounded-lg p-3">
              Não foi possível gerar o relatório. {erro}
            </div>
          )}

          {gerando && !resultado && (
            <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-xs text-slate-500">
              <Loader2 size={22} className="animate-spin inline mr-2" /> Gerando relatório...
            </div>
          )}

          {resultado && cabecalho && (
            <div className={`space-y-4 ${gerando ? 'opacity-60' : ''}`}>
              <div className="text-xs text-slate-500">
                <strong className="text-slate-700">{cabecalho.periodo}</strong>
                {cabecalho.filtros.length > 0 && ` · ${cabecalho.filtros.join(' · ')}`}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3">
                {resultado.indicadores.map((i) => (
                  <div key={i.rotulo} className="bg-white border border-slate-200 rounded-xl p-3">
                    <div className="text-[13px] font-bold uppercase text-slate-400">{i.rotulo}</div>
                    <div className={`text-lg font-extrabold ${i.tom ? COR_TOM[i.tom] : 'text-slate-800'}`}>{i.valor}</div>
                  </div>
                ))}
              </div>

              {resultado.avisos.map((a) => (
                <div key={a} className="flex gap-2 bg-amber-50 border border-amber-200 text-amber-800 text-xs rounded-lg p-3">
                  <TriangleAlert size={18} className="shrink-0 mt-0.5" /> {a}
                </div>
              ))}

              {resultado.secoes.map((s) => (
                <section key={s.titulo} className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                  <h3 className="px-4 py-2.5 border-b bg-slate-50 text-xs font-bold text-slate-700">
                    {s.titulo} <span className="font-normal text-slate-400">({s.linhas.length})</span>
                  </h3>
                  {s.linhas.length === 0 ? (
                    <div className="p-6 text-center text-xs text-slate-400">Nenhum registro.</div>
                  ) : (
                    <div className="overflow-x-auto max-h-[70vh]">
                      <table className="w-full text-xs">
                        <thead className="bg-slate-50 text-slate-500 uppercase tracking-wide text-[12px] sticky top-0">
                          <tr>
                            {s.colunas.map((c) => (
                              <th
                                key={c.chave}
                                className={`px-3 py-2 whitespace-nowrap ${c.tipo === 'moeda' || c.tipo === 'numero' ? 'text-right' : 'text-left'}`}
                              >
                                {c.titulo}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {s.linhas.slice(0, LIMITE_TELA).map((l, i) => (
                            <tr key={i} className="hover:bg-slate-50">
                              {s.colunas.map((c) => (
                                <td
                                  key={c.chave}
                                  className={`px-3 py-1.5 ${c.tipo === 'moeda' || c.tipo === 'numero' ? 'text-right whitespace-nowrap' : ''} ${c.tipo === 'data' || c.tipo === 'datahora' ? 'whitespace-nowrap' : ''}`}
                                >
                                  {formatarValor(l[c.chave], c.tipo)}
                                </td>
                              ))}
                            </tr>
                          ))}
                          {s.totais && (
                            <tr className="bg-slate-50 font-bold text-slate-800">
                              {s.colunas.map((c) => (
                                <td
                                  key={c.chave}
                                  className={`px-3 py-2 ${c.tipo === 'moeda' || c.tipo === 'numero' ? 'text-right whitespace-nowrap' : ''}`}
                                >
                                  {formatarValor(s.totais?.[c.chave], c.tipo)}
                                </td>
                              ))}
                            </tr>
                          )}
                        </tbody>
                      </table>
                      {s.linhas.length > LIMITE_TELA && (
                        <div className="px-4 py-2 text-[13px] text-slate-500 border-t">
                          Mostrando {LIMITE_TELA} de {s.linhas.length} linhas. Exporte em Excel ou PDF para ver todas.
                        </div>
                      )}
                    </div>
                  )}
                </section>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
