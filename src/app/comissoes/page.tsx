'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { supabase, buscarTodos } from '@/lib/supabase';
import { ehBocaToda, extrairDadosProcedimento } from '@/lib/prontuario';
import { diaSeguinte } from '@/lib/formatar';
import { limitesDoMes, moeda, useProfissionais, type Profissional } from '@/lib/gestao';
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Percent, Wallet } from 'lucide-react';
import { RecursoBloqueado } from '@/components/layout/RecursoBloqueado';
import { planoAtual, planoLibera, type Plano } from '@/lib/planos';
import { avisar, confirmar } from '@/lib/avisos';

interface LinhaRealizada {
  id: string;
  valor: number;
  procedimento: string;
  numero_dente: number;
  profissional_id: string | null;
  realizado_em: string;
  paciente_id: string;
}

interface PagamentoComissao {
  id: string;
  profissional_id: string;
  periodo_inicio: string;
  valor: number;
  pago_em: string;
}

const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

/** Dia seguinte (AAAA-MM-DD), para filtrar realizado_em < fim + 1 dia. */
/**
 * Comissões: percentual de cada profissional sobre o valor dos procedimentos que
 * passaram a REALIZADO no mês. Procedimentos sem profissional contam para o padrão.
 */
export default function ComissoesPage() {
  const [plano, setPlano] = useState<Plano | null>(null);
  useEffect(() => {
    planoAtual().then(setPlano);
  }, []);
  const [mes, setMes] = useState(() => {
    const h = new Date();
    return new Date(h.getFullYear(), h.getMonth(), 1);
  });
  const { inicio, fim } = limitesDoMes(mes);
  const { profissionais, erro: erroProf } = useProfissionais();
  const [linhas, setLinhas] = useState<LinhaRealizada[]>([]);
  const [pagamentos, setPagamentos] = useState<PagamentoComissao[]>([]);
  const [nomesPacientes, setNomesPacientes] = useState<Record<string, string>>({});
  const [carregado, setCarregado] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [aberto, setAberto] = useState<string | null>(null);
  const [pagando, setPagando] = useState<string | null>(null);

  async function buscar(ini: string, f: string) {
    const [realizados, pagos] = await Promise.all([
      buscarTodos<LinhaRealizada>((de, ate) =>
        supabase
          .from('odontograma_registros')
          .select('id, valor, procedimento, numero_dente, profissional_id, realizado_em, paciente_id')
          .eq('status', 'REALIZADO')
          .gte('realizado_em', `${ini}T00:00:00-03:00`)
          .lt('realizado_em', `${diaSeguinte(f)}T00:00:00-03:00`)
          .order('id')
          .range(de, ate)
      ),
      supabase.from('comissoes_pagamentos').select('id, profissional_id, periodo_inicio, valor, pago_em').eq('periodo_inicio', ini),
    ]);
    // odontograma_registros não tem chave estrangeira para pacientes, então os
    // nomes vêm numa segunda consulta.
    const ids = [...new Set(realizados.data.map((l) => l.paciente_id))];
    const nomes: Record<string, string> = {};
    for (let i = 0; i < ids.length; i += 200) {
      const { data } = await supabase.from('pacientes').select('id, nome').in('id', ids.slice(i, i + 200));
      for (const p of (data as { id: string; nome: string }[] | null) ?? []) nomes[p.id] = p.nome;
    }
    return { realizados, pagos, nomes };
  }

  async function recarregar() {
    const { realizados, pagos, nomes } = await buscar(inicio, fim);
    setLinhas(realizados.data);
    setNomesPacientes(nomes);
    setPagamentos((pagos.data as PagamentoComissao[]) ?? []);
    setErro(realizados.error?.message ?? pagos.error?.message ?? null);
  }

  useEffect(() => {
    let ativo = true;
    buscar(inicio, fim).then(({ realizados, pagos, nomes }) => {
      if (!ativo) return;
      setLinhas(realizados.data);
      setNomesPacientes(nomes);
      setPagamentos((pagos.data as PagamentoComissao[]) ?? []);
      setErro(realizados.error?.message ?? pagos.error?.message ?? null);
      setCarregado(inicio);
    });
    return () => {
      ativo = false;
    };
  }, [inicio, fim]);

  const carregando = carregado !== inicio;
  const padrao = profissionais.find((p) => p.padrao) ?? null;

  const resumo = useMemo(() => {
    const porProf = new Map<string, { prof: Profissional | null; itens: LinhaRealizada[]; base: number }>();
    for (const l of linhas) {
      const prof = profissionais.find((p) => p.id === l.profissional_id) ?? padrao;
      const chave = prof?.id ?? 'sem';
      const atual = porProf.get(chave) ?? { prof, itens: [], base: 0 };
      atual.itens.push(l);
      atual.base += Number(l.valor || 0);
      porProf.set(chave, atual);
    }
    // Profissionais ativos aparecem mesmo sem produção no mês.
    for (const p of profissionais.filter((x) => x.ativo)) {
      if (!porProf.has(p.id)) porProf.set(p.id, { prof: p, itens: [], base: 0 });
    }
    return [...porProf.entries()]
      .map(([chave, v]) => {
        const pct = Number(v.prof?.percentual_comissao ?? 0);
        const pago = pagamentos.filter((p) => p.profissional_id === v.prof?.id).reduce((s, p) => s + Number(p.valor), 0);
        return { chave, ...v, pct, comissao: (v.base * pct) / 100, pago };
      })
      .sort((a, b) => b.base - a.base);
  }, [linhas, profissionais, padrao, pagamentos]);

  const totais = resumo.reduce(
    (t, r) => ({ base: t.base + r.base, comissao: t.comissao + r.comissao, pago: t.pago + r.pago }),
    { base: 0, comissao: 0, pago: 0 }
  );

  async function registrarPagamento(r: (typeof resumo)[number]) {
    if (!r.prof) return;
    const valor = Number((r.comissao - r.pago).toFixed(2));
    if (valor <= 0) return;
    const rotuloMes = `${MESES[mes.getMonth()]}/${mes.getFullYear()}`;
    if (!await confirmar(`Registrar o pagamento de ${moeda(valor)} a ${r.prof.nome} (comissão de ${rotuloMes})?\n\nSerá lançada uma despesa paga no Financeiro.`)) return;
    setPagando(r.chave);
    const hoje = new Date().toLocaleDateString('en-CA');
    const { data: lanc, error: erroLanc } = await supabase
      .from('financeiro_lancamentos')
      .insert({
        tipo: 'DESPESA',
        categoria: 'Comissões',
        descricao: `Comissão ${r.prof.nome} - ${rotuloMes} (${r.pct}% sobre ${moeda(r.base)})`,
        valor,
        forma_pagamento: 'PIX',
        status: 'PAGO',
        data_vencimento: hoje,
      })
      .select('id')
      .single();
    if (erroLanc) {
      setPagando(null);
      avisar.erro('Erro ao lançar no Financeiro: ' + erroLanc.message);
      return;
    }
    const { error } = await supabase.from('comissoes_pagamentos').insert({
      profissional_id: r.prof.id,
      periodo_inicio: inicio,
      periodo_fim: fim,
      valor_base: Number(r.base.toFixed(2)),
      percentual: r.pct,
      valor,
      pago_em: hoje,
      financeiro_lancamento_id: lanc?.id ?? null,
    });
    setPagando(null);
    if (error) avisar.erro('Despesa lançada, mas houve erro ao registrar a comissão: ' + error.message);
    recarregar();
  }

  function mudarMes(delta: number) {
    setMes((m) => new Date(m.getFullYear(), m.getMonth() + delta, 1));
    setAberto(null);
  }

  if (plano && !planoLibera(plano, 'comissoes')) {
    return <RecursoBloqueado titulo="Comissões" />;
  }

  return (
    <div className="p-4 md:p-6 space-y-4 max-w-6xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-800 flex items-center gap-2">
            <Percent size={24} className="text-marca-600" /> Comissões
          </h1>
          <p className="text-xs text-slate-500">
            Percentual de cada profissional sobre os procedimentos realizados no mês. Ajuste os percentuais em{' '}
            <Link href="/cadastros" className="text-marca-700 underline">Cadastros</Link>.
          </p>
        </div>
        <div className="flex items-center gap-1 bg-white border border-slate-300 rounded-lg">
          <button type="button" onClick={() => mudarMes(-1)} className="p-2 hover:bg-slate-100 rounded-l-lg"><ChevronLeft size={20} /></button>
          <span className="text-sm font-bold text-slate-700 w-36 text-center">{MESES[mes.getMonth()]} {mes.getFullYear()}</span>
          <button type="button" onClick={() => mudarMes(1)} className="p-2 hover:bg-slate-100 rounded-r-lg"><ChevronRight size={20} /></button>
        </div>
      </div>

      {(erro || erroProf) && (
        <div className="bg-amber-50 border border-amber-200 text-amber-800 text-xs rounded-lg p-3">
          Não foi possível calcular ({erro || erroProf}). Confira se a migration
          <code className="mx-1 font-mono">20261122_gestao_clinica.sql</code> foi rodada.
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[13px] font-bold uppercase text-slate-400">Produção realizada</div>
          <div className="text-xl font-extrabold text-slate-800">{moeda(totais.base)}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[13px] font-bold uppercase text-slate-400">Comissões do mês</div>
          <div className="text-xl font-extrabold text-marca-700">{moeda(totais.comissao)}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[13px] font-bold uppercase text-slate-400">A pagar</div>
          <div className="text-xl font-extrabold text-amber-700">{moeda(Math.max(0, totais.comissao - totais.pago))}</div>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
        {carregando ? (
          <div className="p-6 text-center text-xs text-slate-400">Calculando...</div>
        ) : resumo.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-400">Nenhum procedimento realizado neste mês.</div>
        ) : (
          resumo.map((r) => {
            const aPagar = Math.max(0, r.comissao - r.pago);
            return (
              <div key={r.chave}>
                <div className="p-4 flex flex-wrap items-center gap-3">
                  <button type="button" onClick={() => setAberto(aberto === r.chave ? null : r.chave)}
                    className="flex items-center gap-2 flex-1 min-w-[180px] text-left">
                    {aberto === r.chave ? <ChevronUp size={20} className="text-slate-400" /> : <ChevronDown size={20} className="text-slate-400" />}
                    <span className="w-3 h-3 rounded-sm border border-black/20" style={{ backgroundColor: r.prof?.cor ?? '#e2e8f0' }} />
                    <span className="font-bold text-slate-800 text-sm">{r.prof?.nome ?? 'Sem profissional (cadastre um padrão)'}</span>
                    <span className="text-xs text-slate-500">{r.itens.length} proc. • {r.pct}%</span>
                  </button>
                  <div className="text-right text-xs">
                    <div className="text-slate-500">Produção {moeda(r.base)}</div>
                    <div className="font-extrabold text-slate-800 text-sm">Comissão {moeda(r.comissao)}</div>
                    {r.pago > 0 && <div className="text-emerald-700">Pago {moeda(r.pago)}</div>}
                  </div>
                  {r.prof && aPagar > 0.009 ? (
                    <button type="button" disabled={pagando === r.chave} onClick={() => registrarPagamento(r)}
                      className="inline-flex items-center gap-1.5 bg-marca-600 hover:bg-marca-700 text-white text-xs font-bold px-3 py-2 rounded-lg disabled:opacity-50">
                      <Wallet size={18} /> Pagar {moeda(aPagar)}
                    </button>
                  ) : r.comissao > 0 ? (
                    <span className="text-[13px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-1 rounded">Quitado</span>
                  ) : null}
                </div>
                {aberto === r.chave && r.itens.length > 0 && (
                  <div className="px-4 pb-4 overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead className="text-slate-400 text-[12px] uppercase">
                        <tr>
                          <th className="text-left py-1">Data</th>
                          <th className="text-left py-1">Paciente</th>
                          <th className="text-left py-1">Procedimento</th>
                          <th className="text-right py-1">Valor</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {[...r.itens]
                          .sort((a, b) => a.realizado_em.localeCompare(b.realizado_em))
                          .map((l) => (
                            <tr key={l.id}>
                              <td className="py-1.5">{new Date(l.realizado_em).toLocaleDateString('pt-BR')}</td>
                              <td className="py-1.5">
                                <Link href={`/pacientes/${l.paciente_id}`} className="text-marca-700 hover:underline">
                                  {nomesPacientes[l.paciente_id] ?? '—'}
                                </Link>
                              </td>
                              <td className="py-1.5">
                                {extrairDadosProcedimento({ ...l, face: '', status: 'REALIZADO' }).titulo} ({ehBocaToda(l.procedimento) ? 'boca toda' : `dente ${l.numero_dente}`})
                              </td>
                              <td className="py-1.5 text-right">{moeda(l.valor)}</td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
