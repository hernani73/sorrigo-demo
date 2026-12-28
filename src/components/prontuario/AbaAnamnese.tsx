'use client';

import { useEffect, useMemo, useState } from 'react';
import { supabase } from '@/lib/supabase';
import {
  type Anamnese,
  type PerguntaAnamnese,
  type RespostaAnamnese,
  alertasDaAnamnese,
  anamneseDesatualizada,
  emailUsuarioAtual,
} from '@/lib/gestao';
import { AlertTriangle, ClipboardList, Printer, Save } from 'lucide-react';
import { avisar } from '@/lib/avisos';
import { Carregando } from '@/components/ui/Carregando';
import { AssistenteIA } from './AssistenteIA';
import { AssinarDocumento } from '@/components/AssinarDocumento';
import { useClinicaAtual } from '@/lib/useClinicaAtual';

interface AbaAnamneseProps {
  pacienteId: string;
  pacienteNome: string;
  anamnese: Anamnese | null;
  onSalvo: () => void;
}

/**
 * Anamnese do paciente. Junta as perguntas ativas do cadastro com as respostas já
 * salvas (inclusive de perguntas que foram desativadas depois, para não perder nada).
 */
export function AbaAnamnese({ pacienteId, pacienteNome, anamnese, onSalvo }: AbaAnamneseProps) {
  const clinicaNome = useClinicaAtual()?.nome;
  const [perguntas, setPerguntas] = useState<PerguntaAnamnese[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [respostas, setRespostas] = useState<Record<string, RespostaAnamnese>>({});
  const [observacoes, setObservacoes] = useState(anamnese?.observacoes ?? '');
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    let ativo = true;
    supabase
      .from('anamnese_perguntas')
      .select('*')
      .eq('ativo', true)
      .order('ordem', { ascending: true })
      .then(({ data, error }) => {
        if (!ativo) return;
        setErro(error?.message ?? null);
        const lista = (data as PerguntaAnamnese[]) ?? [];
        setPerguntas(lista);
        const mapa: Record<string, RespostaAnamnese> = {};
        for (const r of anamnese?.respostas ?? []) mapa[r.pergunta_id] = r;
        for (const p of lista) {
          mapa[p.id] = {
            pergunta_id: p.id,
            pergunta: p.texto,
            tipo: p.tipo,
            gera_alerta: p.gera_alerta,
            resposta: mapa[p.id]?.resposta ?? '',
            detalhe: mapa[p.id]?.detalhe ?? '',
          };
        }
        setRespostas(mapa);
      });
    return () => {
      ativo = false;
    };
  }, [anamnese]);

  // Perguntas ativas, seguidas das respondidas que já não estão ativas.
  const linhas = useMemo(() => {
    if (!perguntas) return [];
    const ativas = new Set(perguntas.map((p) => p.id));
    const extras = Object.values(respostas).filter((r) => !ativas.has(r.pergunta_id) && r.resposta);
    return [...perguntas.map((p) => respostas[p.id]).filter(Boolean), ...extras];
  }, [perguntas, respostas]);

  const alertas = alertasDaAnamnese({ respostas: linhas });

  function alterar(id: string, campos: Partial<RespostaAnamnese>) {
    setRespostas((prev) => ({ ...prev, [id]: { ...prev[id], ...campos } }));
  }

  async function salvar() {
    setSalvando(true);
    const payload = {
      paciente_id: pacienteId,
      respostas: linhas,
      observacoes: observacoes.trim() || null,
      atualizado_em: new Date().toISOString(),
      atualizado_por: await emailUsuarioAtual(),
    };
    const { error } = await supabase.from('anamneses').upsert(payload, { onConflict: 'paciente_id' });
    setSalvando(false);
    if (error) {
      avisar.erro('Erro ao salvar anamnese: ' + error.message);
      return;
    }
    onSalvo();
  }

  if (erro) {
    return (
      <div className="bg-amber-50 border border-amber-200 text-amber-800 text-xs rounded-lg p-3">
        Não foi possível carregar a anamnese ({erro}). Confira se a migration
        <code className="mx-1 font-mono">20261122_gestao_clinica.sql</code> foi rodada.
      </div>
    );
  }
  if (!perguntas) return <Carregando texto="Carregando anamnese..." className="text-xs text-slate-400 p-4" />;

  return (
    <div className="space-y-4">
      <style>{`@media print { body * { visibility: hidden; } #anamnese-impressao, #anamnese-impressao * { visibility: visible; } #anamnese-impressao { position: absolute; inset: 0; padding: 24px; } .sem-impressao { display: none !important; } }`}</style>

      <AssistenteIA pacienteId={pacienteId} />

      <div className="flex flex-wrap items-center justify-between gap-3 sem-impressao">
        <div>
          <h2 className="font-bold text-slate-800 flex items-center gap-2">
            <ClipboardList size={22} className="text-marca-600" /> Anamnese
          </h2>
          <p className="text-xs text-slate-500">
            {anamnese ? (
              <>
                Atualizada em {new Date(anamnese.atualizado_em).toLocaleDateString('pt-BR')}
                {anamnese.atualizado_por ? ` por ${anamnese.atualizado_por}` : ''}
                {anamneseDesatualizada(anamnese) && (
                  <span className="ml-2 font-bold text-amber-700">• Desatualizada (mais de 12 meses)</span>
                )}
              </>
            ) : (
              <span className="font-bold text-amber-700">Anamnese ainda não preenchida.</span>
            )}
          </p>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 border border-slate-300 text-slate-700 text-xs font-bold px-3 py-2 rounded-lg hover:bg-slate-50">
            <Printer size={18} /> Imprimir
          </button>
          <button type="button" onClick={salvar} disabled={salvando}
            className="inline-flex items-center gap-1.5 bg-marca-600 hover:bg-marca-700 text-white text-xs font-bold px-3.5 py-2 rounded-lg disabled:opacity-50">
            <Save size={18} /> {salvando ? 'Salvando...' : 'Salvar anamnese'}
          </button>
        </div>
      </div>

      <AssinarDocumento
        titulo={`Anamnese - ${pacienteNome}`}
        cabecalho={clinicaNome}
        texto={[
          `ANAMNESE - ${pacienteNome}`,
          `Data: ${new Date().toLocaleDateString('pt-BR')}`,
          '',
          ...linhas.map((r) => {
            const resposta = r.tipo === 'TEXTO' ? r.resposta : r.resposta === 'SIM' ? 'Sim' : r.resposta === 'NAO' ? 'Não' : '';
            const detalhe = r.tipo !== 'TEXTO' && r.resposta === 'SIM' && r.detalhe ? ` (${r.detalhe})` : '';
            return `${r.pergunta}: ${resposta || '-'}${detalhe}`;
          }),
          ...(observacoes.trim() ? ['', `Observações do profissional: ${observacoes.trim()}`] : []),
        ].join('\n')}
      />

      <div id="anamnese-impressao" className="space-y-4">
        <div className="hidden print:block">
          <h1 className="text-lg font-bold">Anamnese — {pacienteNome}</h1>
          <p className="text-xs">Data: {new Date().toLocaleDateString('pt-BR')}</p>
        </div>

        {alertas.length > 0 && (
          <div className="bg-red-50 border border-red-200 rounded-lg p-3">
            <p className="text-xs font-bold text-red-700 flex items-center gap-1.5 mb-1">
              <AlertTriangle size={18} /> Alertas clínicos
            </p>
            <ul className="text-xs text-red-700 list-disc pl-5 space-y-0.5">
              {alertas.map((a) => <li key={a}>{a}</li>)}
            </ul>
          </div>
        )}

        <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
          {linhas.map((r) => (
            <div key={r.pergunta_id} className="p-3 grid grid-cols-1 md:grid-cols-[1fr_auto] gap-2 items-start">
              <div className="text-sm text-slate-800">
                {r.pergunta}
                {r.gera_alerta && <span className="ml-1 text-[12px] font-bold text-red-500 align-top">ALERTA</span>}
              </div>
              {r.tipo === 'SIM_NAO' ? (
                <div className="flex items-center gap-1">
                  {(['SIM', 'NAO'] as const).map((op) => (
                    <button
                      key={op}
                      type="button"
                      onClick={() => alterar(r.pergunta_id, { resposta: r.resposta === op ? '' : op })}
                      className={`px-3 py-1 rounded text-xs font-bold border transition ${
                        r.resposta === op
                          ? op === 'SIM'
                            ? 'bg-red-600 border-red-600 text-white'
                            : 'bg-emerald-600 border-emerald-600 text-white'
                          : 'bg-white border-slate-300 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      {op === 'SIM' ? 'Sim' : 'Não'}
                    </button>
                  ))}
                </div>
              ) : null}
              {(r.tipo === 'TEXTO' || r.resposta === 'SIM') && (
                <input
                  className="md:col-span-2 w-full border border-slate-300 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-marca-500"
                  placeholder={r.tipo === 'TEXTO' ? 'Resposta' : 'Detalhes (qual, desde quando, dose...)'}
                  value={r.tipo === 'TEXTO' ? r.resposta : r.detalhe ?? ''}
                  onChange={(e) =>
                    alterar(r.pergunta_id, r.tipo === 'TEXTO' ? { resposta: e.target.value } : { detalhe: e.target.value })
                  }
                />
              )}
            </div>
          ))}
        </div>

        <div>
          <label htmlFor="abaanamnese-observacoes-do-profissional" className="block text-xs font-bold text-slate-700 mb-1">Observações do profissional</label>
          <textarea id="abaanamnese-observacoes-do-profissional" rows={3} value={observacoes} onChange={(e) => setObservacoes(e.target.value)}
            className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-marca-500" />
        </div>

        <div className="hidden print:block pt-10 text-xs">
          <p>Declaro que as informações acima são verdadeiras.</p>
          <p className="mt-10 border-t border-black w-72 pt-1">Assinatura do paciente / responsável</p>
        </div>
      </div>
    </div>
  );
}
