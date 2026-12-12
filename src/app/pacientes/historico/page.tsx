'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { type EntradaHistorico, camposAlterados, camposVisiveis, resumoEntrada } from '@/lib/historico';
import { Carregando } from '@/components/ui/Carregando';

type Linha = EntradaHistorico & { paciente_id: string | null };

const LIMITE = 1000;

/**
 * Histórico de TODOS os pacientes da clínica, inclusive dos que foram excluídos.
 * Guardado por finalidade legal: o registro não pode ser editado nem apagado.
 */
export default function HistoricoGeralPage() {
  const [linhas, setLinhas] = useState<Linha[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [busca, setBusca] = useState('');
  const [soExcluidos, setSoExcluidos] = useState(false);
  const [aberta, setAberta] = useState<number | null>(null);

  useEffect(() => {
    let ativo = true;
    supabase
      .from('prontuario_historico')
      .select('id, paciente_id, tabela, registro_id, operacao, dados_antes, dados_depois, usuario_id, usuario_email, em')
      .order('em', { ascending: false })
      .limit(LIMITE)
      .then(({ data, error }) => {
        if (!ativo) return;
        if (error) setErro('Não foi possível carregar o histórico: ' + error.message);
        else setLinhas((data ?? []) as Linha[]);
        setCarregando(false);
      });
    return () => {
      ativo = false;
    };
  }, []);

  // Nome do paciente a partir das linhas da própria ficha (existe mesmo depois de excluído).
  const nomes = useMemo(() => {
    const mapa = new Map<string, string>();
    for (const l of linhas) {
      if (l.tabela !== 'pacientes' || !l.paciente_id || mapa.has(l.paciente_id)) continue;
      const nome = (l.dados_depois?.nome ?? l.dados_antes?.nome) as string | undefined;
      if (nome) mapa.set(l.paciente_id, nome);
    }
    return mapa;
  }, [linhas]);

  const excluidos = useMemo(
    () => new Set(linhas.filter((l) => l.tabela === 'pacientes' && l.operacao === 'DELETE').map((l) => l.paciente_id)),
    [linhas]
  );

  const filtradas = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    return linhas.filter((l) => {
      if (soExcluidos && !excluidos.has(l.paciente_id)) return false;
      if (!termo) return true;
      return (nomes.get(l.paciente_id ?? '') ?? '').toLowerCase().includes(termo);
    });
  }, [linhas, busca, soExcluidos, nomes, excluidos]);

  return (
    <div className="space-y-4">
      <div>
        <Link href="/pacientes" className="text-xs text-marca-600 hover:underline">← Pacientes</Link>
        <h1 className="text-lg font-bold text-slate-800">Histórico de todos os pacientes</h1>
        <p className="text-xs text-slate-500">
          Guardado para fins legais. Inclui os pacientes excluídos, com os dados que tinham, quem fez e quando.
          Nenhum registro pode ser editado nem apagado.
        </p>
      </div>

      <div className="bg-white p-3 rounded-lg border border-slate-200 flex flex-wrap items-center gap-3">
        <input
          type="text"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          placeholder="Filtrar pelo nome do paciente..."
          className="flex-1 min-w-48 px-3 py-1.5 text-xs border border-slate-300 rounded"
        />
        <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer">
          <input type="checkbox" checked={soExcluidos} onChange={(e) => setSoExcluidos(e.target.checked)} />
          Só pacientes excluídos ({excluidos.size})
        </label>
      </div>

      <div className="bg-white p-4 rounded-lg border border-slate-200">
        {carregando ? (
          <Carregando texto="Carregando histórico..." className="text-xs text-slate-500" />
        ) : erro ? (
          <p className="text-sm text-red-600">{erro}</p>
        ) : filtradas.length === 0 ? (
          <p className="text-sm text-slate-500">Nenhum registro encontrado.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {filtradas.map((e) => {
              const mudou = e.operacao === 'UPDATE' ? camposAlterados(e.dados_antes, e.dados_depois) : [];
              const nome = nomes.get(e.paciente_id ?? '') ?? 'Paciente sem nome registrado';
              return (
                <li key={e.id} className="py-2">
                  <button
                    type="button"
                    onClick={() => setAberta(aberta === e.id ? null : e.id)}
                    className="w-full text-left flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-1"
                  >
                    <span className="text-sm text-slate-800">
                      <strong>{nome}</strong>
                      {excluidos.has(e.paciente_id) && (
                        <span className="ml-1 rounded bg-red-100 px-1.5 text-[11px] text-red-700">excluído</span>
                      )}
                      {' — '}
                      <span className={e.operacao === 'DELETE' ? 'text-red-700' : ''}>{resumoEntrada(e)}</span>
                      {mudou.length > 0 && <span className="text-slate-500"> ({mudou.join(', ')})</span>}
                    </span>
                    <span className="text-xs text-slate-500 whitespace-nowrap">
                      {new Date(e.em).toLocaleString('pt-BR')} · {e.usuario_email || 'sistema'}
                    </span>
                  </button>
                  {aberta === e.id && (
                    <div className="mt-2 grid gap-3 sm:grid-cols-2 text-xs">
                      {[['Antes', e.dados_antes], ['Depois', e.dados_depois]].map(([t, d]) =>
                        d ? (
                          <div key={t as string} className="rounded-md border border-slate-200 bg-slate-50 p-2">
                            <p className="font-semibold text-slate-700 mb-1">{t as string}</p>
                            <dl className="space-y-0.5">
                              {camposVisiveis(d as Record<string, unknown>).map(([c, v]) => (
                                <div key={c} className="flex gap-2">
                                  <dt className="text-slate-500 shrink-0">{c}:</dt>
                                  <dd className="text-slate-800 break-all">{v}</dd>
                                </div>
                              ))}
                            </dl>
                          </div>
                        ) : null
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {linhas.length === LIMITE && (
          <p className="mt-2 text-xs text-slate-500">Mostrando os {LIMITE} registros mais recentes.</p>
        )}
      </div>
    </div>
  );
}
