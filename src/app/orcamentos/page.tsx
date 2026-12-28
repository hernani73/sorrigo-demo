'use client';

import { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { COR_STATUS_ORCAMENTO, ROTULO_STATUS_ORCAMENTO, type StatusOrcamento } from '@/lib/gestao';
import { moeda, dataBR } from '@/lib/formatar';
import { Carregando } from '@/components/ui/Carregando';

type Filtro = 'todos' | 'aprovados' | 'nao-aprovados';

interface Linha {
  id: string;
  numero: number;
  paciente_id: string;
  status: StatusOrcamento;
  total: number;
  criado_em: string;
}

const FILTROS: { id: Filtro; rotulo: string }[] = [
  { id: 'todos', rotulo: 'Todos' },
  { id: 'aprovados', rotulo: 'Aprovados' },
  { id: 'nao-aprovados', rotulo: 'Não aprovados' },
];

/** Primeiro dia do mês seguinte a "AAAA-MM-01". */
function mesSeguinte(inicio: string): string {
  const [a, m] = inicio.split('-').map(Number);
  const d = new Date(Date.UTC(a, m, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-01`;
}

function Conteudo() {
  const params = useSearchParams();
  const mesBruto = params.get('mes');
  const inicio = mesBruto && /^\d{4}-\d{2}-\d{2}$/.test(mesBruto) ? mesBruto : null;
  const [filtro, setFiltro] = useState<Filtro>(() => {
    const f = params.get('filtro');
    return f === 'aprovados' || f === 'nao-aprovados' ? f : 'todos';
  });
  const [linhas, setLinhas] = useState<Linha[] | null>(null);
  const [nomes, setNomes] = useState<Record<string, string>>({});
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    let ativo = true;
    (async () => {
      let q = supabase.from('orcamentos').select('id, numero, paciente_id, status, total, criado_em').order('criado_em', { ascending: false }).limit(1000);
      if (inicio) q = q.gte('criado_em', `${inicio}T00:00:00-03:00`).lt('criado_em', `${mesSeguinte(inicio)}T00:00:00-03:00`);
      const { data, error } = await q;
      if (!ativo) return;
      if (error) {
        setErro(error.message);
        return;
      }
      const lista = (data ?? []) as Linha[];
      const ids = [...new Set(lista.map((o) => o.paciente_id))];
      const mapa: Record<string, string> = {};
      for (let i = 0; i < ids.length; i += 200) {
        const { data: pacs } = await supabase.from('pacientes').select('id, nome').in('id', ids.slice(i, i + 200));
        for (const p of (pacs ?? []) as { id: string; nome: string }[]) mapa[p.id] = p.nome;
      }
      if (!ativo) return;
      setNomes(mapa);
      setLinhas(lista);
    })().catch((e) => ativo && setErro(e instanceof Error ? e.message : 'Erro inesperado.'));
    return () => {
      ativo = false;
    };
  }, [inicio]);

  const visiveis = useMemo(() => {
    const todos = linhas ?? [];
    if (filtro === 'aprovados') return todos.filter((o) => o.status === 'APROVADO');
    if (filtro === 'nao-aprovados') return todos.filter((o) => o.status !== 'APROVADO');
    return todos;
  }, [linhas, filtro]);
  const contagem = (f: Filtro) =>
    (linhas ?? []).filter((o) => (f === 'aprovados' ? o.status === 'APROVADO' : f === 'nao-aprovados' ? o.status !== 'APROVADO' : true)).length;
  const somaVisivel = visiveis.reduce((s, o) => s + Number(o.total || 0), 0);

  return (
    <div className="mx-auto max-w-4xl p-4 md:p-6 text-slate-700">
      <h1 className="text-lg font-bold text-slate-800">Orçamentos {inicio ? 'do mês' : ''}</h1>
      <p className="mb-3 text-xs text-slate-500">
        {inicio ? `Criados em ${dataBR(inicio)} a ${dataBR(new Date(new Date(`${mesSeguinte(inicio)}T12:00:00`).getTime() - 86400000).toISOString().slice(0, 10))}.` : 'Todos os orçamentos.'}{' '}
        <Link href="/painel" className="underline">Voltar ao painel</Link>
      </p>
      <div className="mb-3 flex flex-wrap gap-2" role="tablist">
        {FILTROS.map((f) => (
          <button
            key={f.id}
            type="button"
            role="tab"
            aria-selected={filtro === f.id}
            onClick={() => setFiltro(f.id)}
            className={`rounded-full border px-3 py-1.5 text-sm font-semibold ${filtro === f.id ? 'border-marca-600 bg-marca-600 text-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'}`}
          >
            {f.rotulo}
            {linhas && <span className="ml-1.5 opacity-80">({contagem(f.id)})</span>}
          </button>
        ))}
      </div>
      {erro ? (
        <p className="text-sm text-red-600">Não foi possível carregar os orçamentos: {erro}</p>
      ) : linhas === null ? (
        <Carregando texto="Carregando orçamentos..." className="p-8 text-center text-xs text-slate-500" />
      ) : visiveis.length === 0 ? (
        <p className="rounded-lg border border-slate-200 bg-white p-6 text-center text-sm text-slate-600">Nenhum orçamento neste filtro.</p>
      ) : (
        <>
          <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
            {visiveis.map((o) => (
              <li key={o.id}>
                <Link href={`/pacientes/${o.paciente_id}`} className="flex items-center gap-3 p-3 hover:bg-slate-50">
                  <span className="w-12 shrink-0 text-xs font-bold text-slate-500">nº {o.numero}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-slate-800">{nomes[o.paciente_id] ?? 'Paciente'}</span>
                    <span className="block text-xs text-slate-500">{dataBR(o.criado_em.slice(0, 10))}</span>
                  </span>
                  <span className={`shrink-0 rounded border px-2 py-0.5 text-xs font-bold ${COR_STATUS_ORCAMENTO[o.status]}`}>{ROTULO_STATUS_ORCAMENTO[o.status]}</span>
                  <span className="w-24 shrink-0 text-right text-sm font-bold">{moeda(Number(o.total || 0))}</span>
                </Link>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-right text-sm font-bold text-slate-700">Total: {moeda(somaVisivel)}</p>
        </>
      )}
    </div>
  );
}

export default function OrcamentosPage() {
  return (
    <Suspense fallback={null}>
      <Conteudo />
    </Suspense>
  );
}
