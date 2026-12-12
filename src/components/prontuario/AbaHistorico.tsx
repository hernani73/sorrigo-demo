'use client';

import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import {
  type EntradaHistorico,
  camposAlterados,
  camposVisiveis,
  resumoEntrada,
} from '@/lib/historico';
import { Carregando } from '@/components/ui/Carregando';

const LIMITE = 300;

/**
 * Aba "Histórico" do prontuário: tudo o que foi incluído, alterado ou excluído
 * no paciente, odontograma, anamnese e exames, com data, hora e autor.
 * Gravado por gatilho no banco; ninguém consegue editar nem apagar.
 */
export function AbaHistorico({ pacienteId }: { pacienteId: string }) {
  const [entradas, setEntradas] = useState<EntradaHistorico[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [aberta, setAberta] = useState<number | null>(null);

  useEffect(() => {
    let ativo = true;
    supabase
      .from('prontuario_historico')
      .select('id, tabela, registro_id, operacao, dados_antes, dados_depois, usuario_id, usuario_email, em')
      .eq('paciente_id', pacienteId)
      .order('em', { ascending: false })
      .limit(LIMITE)
      .then(({ data, error }) => {
        if (!ativo) return;
        if (error) setErro('Não foi possível carregar o histórico: ' + error.message);
        else setEntradas((data ?? []) as EntradaHistorico[]);
        setCarregando(false);
      });
    return () => {
      ativo = false;
    };
  }, [pacienteId]);

  if (carregando) return <Carregando texto="Carregando histórico..." className="text-xs text-slate-500" />;
  if (erro) return <p className="text-sm text-red-600">{erro}</p>;

  return (
    <div className="bg-white p-4 md:p-6 rounded-lg border border-slate-200 space-y-4">
      <div>
        <h2 className="text-sm font-bold text-slate-800">Histórico do prontuário</h2>
        <p className="text-xs text-slate-500">
          Cada inclusão, alteração ou exclusão (inclusive de orçamentos, financeiro e agenda) fica registrada com data, hora e autor, e o
          registro não pode ser editado nem apagado. Um procedimento excluído continua aqui,
          com todos os dados que tinha.
        </p>
      </div>

      {entradas.length === 0 ? (
        <p className="text-sm text-slate-500">Nenhuma alteração registrada desde que o histórico foi ativado.</p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {entradas.map((e) => {
            const mudou = e.operacao === 'UPDATE' ? camposAlterados(e.dados_antes, e.dados_depois) : [];
            const expandida = aberta === e.id;
            return (
              <li key={e.id} className="py-2">
                <button
                  type="button"
                  onClick={() => setAberta(expandida ? null : e.id)}
                  className="w-full text-left flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-1"
                >
                  <span className="text-sm text-slate-800">
                    <span className={e.operacao === 'DELETE' ? 'text-red-700 font-medium' : 'font-medium'}>
                      {resumoEntrada(e)}
                    </span>
                    {mudou.length > 0 && <span className="text-slate-500"> ({mudou.join(', ')})</span>}
                  </span>
                  <span className="text-xs text-slate-500 whitespace-nowrap">
                    {new Date(e.em).toLocaleString('pt-BR')} · {e.usuario_email || 'sistema'}
                  </span>
                </button>
                {expandida && (
                  <div className="mt-2 grid gap-3 sm:grid-cols-2 text-xs">
                    {e.dados_antes && (
                      <Quadro titulo="Antes" linhas={camposVisiveis(e.dados_antes)} />
                    )}
                    {e.dados_depois && (
                      <Quadro titulo="Depois" linhas={camposVisiveis(e.dados_depois)} />
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {entradas.length === LIMITE && (
        <p className="text-xs text-slate-500">Mostrando as {LIMITE} alterações mais recentes.</p>
      )}
    </div>
  );
}

function Quadro({ titulo, linhas }: { titulo: string; linhas: [string, string][] }) {
  return (
    <div className="rounded-md border border-slate-200 bg-slate-50 p-2">
      <p className="font-semibold text-slate-700 mb-1">{titulo}</p>
      <dl className="space-y-0.5">
        {linhas.map(([campo, valor]) => (
          <div key={campo} className="flex gap-2">
            <dt className="text-slate-500 shrink-0">{campo}:</dt>
            <dd className="text-slate-800 break-all">{valor}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
