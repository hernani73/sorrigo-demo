'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, ChevronLeft, ChevronRight, Pencil, Plus } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { formatarDataISO } from '@/lib/agenda';
import { alertaProtese, ETAPAS_PROTESE, etapaVizinha, mudancaDeEtapa, type StatusProtese } from '@/lib/protese';
import { carregarProteses, type TrabalhoNoQuadro } from '@/lib/protese-dados';
import { ModalTrabalho } from '@/components/protese/ModalTrabalho';
import { dataBR } from '@/lib/formatar';
import { avisar } from '@/lib/avisos';
import { Carregando } from '@/components/ui/Carregando';


function datas() {
  const agora = new Date();
  const corte = new Date(agora);
  corte.setDate(corte.getDate() - 30);
  return { hoje: formatarDataISO(agora), instaladosDesde: formatarDataISO(corte) };
}

export default function ProtesePage() {
  const [itens, setItens] = useState<TrabalhoNoQuadro[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  // undefined = fechado; null = novo trabalho.
  const [editando, setEditando] = useState<TrabalhoNoQuadro | null | undefined>(undefined);
  const { hoje, instaladosDesde } = datas();

  const recarregar = useCallback(async () => {
    const r = await carregarProteses(hoje, instaladosDesde);
    setItens(r.itens);
    setErro(r.erro);
  }, [hoje, instaladosDesde]);

  useEffect(() => {
    let ativo = true;
    carregarProteses(hoje, instaladosDesde).then((r) => {
      if (!ativo) return;
      setItens(r.itens);
      setErro(r.erro);
    });
    return () => {
      ativo = false;
    };
  }, [hoje, instaladosDesde]);

  const laboratorios = useMemo(
    () => [...new Set((itens ?? []).map((t) => t.laboratorio).filter((l): l is string => Boolean(l)))].sort(),
    [itens]
  );

  async function mover(t: TrabalhoNoQuadro, status: StatusProtese) {
    const { error } = await supabase.from('trabalhos_protese').update(mudancaDeEtapa(t, status, hoje)).eq('id', t.id);
    if (error) {
      avisar.erro('Não foi possível mover o trabalho: ' + error.message);
      return;
    }
    await recarregar();
  }

  const botao = 'rounded-md border border-slate-200 p-1 text-slate-500 hover:bg-slate-50';

  return (
    <div className="p-4 md:p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-800">Prótese</h1>
          <p className="text-xs text-slate-500">O que falta enviar, o que está no laboratório e o que já chegou.</p>
        </div>
        <button
          type="button"
          onClick={() => setEditando(null)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-marca-600 hover:bg-marca-700 px-3 py-2 text-xs font-bold text-white"
        >
          <Plus size={16} /> Novo trabalho
        </button>
      </div>

      {erro && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
          Não foi possível carregar os trabalhos: {erro}. Se esta é a primeira vez, rode a migration
          20261219_protese.sql no Supabase.
        </div>
      )}
      {itens === null && <Carregando texto="Carregando..." className="text-sm text-slate-400" />}

      {itens !== null && (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4 items-start">
          {ETAPAS_PROTESE.map((etapa) => {
            const daEtapa = itens.filter((t) => t.status === etapa.status);
            return (
              <section key={etapa.status} className="rounded-xl bg-slate-100 p-2 space-y-2">
                <h2 className="px-1 text-xs font-bold text-slate-700">
                  {etapa.titulo} ({daEtapa.length})
                </h2>
                {daEtapa.map((t) => {
                  const alerta = alertaProtese(t, hoje, t.consultaEm);
                  const anterior = etapaVizinha(t.status, -1);
                  const proxima = etapaVizinha(t.status, 1);
                  return (
                    <article
                      key={t.id}
                      className={`rounded-lg border bg-white p-3 text-xs text-slate-600 ${
                        alerta === 'atrasado' ? 'border-rose-400' : alerta ? 'border-amber-400' : 'border-slate-200'
                      }`}
                    >
                      <Link href={`/pacientes/${t.paciente_id}`} className="text-sm font-bold text-slate-800 hover:underline">
                        {t.paciente.nome}
                      </Link>
                      <div className="font-semibold">
                        {t.tipo}
                        {t.dentes ? ` • ${t.dentes}` : ''}
                        {t.cor ? ` • cor ${t.cor}` : ''}
                      </div>
                      {t.laboratorio && <div>{t.laboratorio}</div>}
                      {t.status === 'INSTALADO' && t.instalado_em ? (
                        <div>Instalado em {dataBR(t.instalado_em)}</div>
                      ) : (
                        t.previsto_para && <div>Entrega prevista: {dataBR(t.previsto_para)}</div>
                      )}
                      {alerta && (
                        <div className={`mt-1 flex items-start gap-1 font-bold ${alerta === 'atrasado' ? 'text-rose-700' : 'text-amber-700'}`}>
                          <AlertTriangle size={14} className="shrink-0" />
                          {alerta === 'atrasado'
                            ? 'Laboratório atrasado'
                            : `Consulta em ${dataBR(t.consultaEm!)}, antes da entrega`}
                        </div>
                      )}
                      <div className="mt-2 flex items-center justify-between">
                        <button type="button" onClick={() => setEditando(t)} title="Editar" className={botao}>
                          <Pencil size={14} />
                        </button>
                        <div className="flex gap-1">
                          {anterior && (
                            <button type="button" onClick={() => mover(t, anterior)} title="Voltar etapa" className={botao}>
                              <ChevronLeft size={14} />
                            </button>
                          )}
                          {proxima && (
                            <button type="button" onClick={() => mover(t, proxima)} title="Avançar etapa" className={botao}>
                              <ChevronRight size={14} />
                            </button>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </section>
            );
          })}
        </div>
      )}

      {editando !== undefined && (
        <ModalTrabalho
          trabalho={editando}
          laboratorios={laboratorios}
          aoFechar={() => setEditando(undefined)}
          aoSalvar={() => {
            setEditando(undefined);
            recarregar();
          }}
        />
      )}
    </div>
  );
}
