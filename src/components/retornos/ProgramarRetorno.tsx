'use client';

import { useEffect, useState } from 'react';
import { RotateCw } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { formatarDataISO } from '@/lib/agenda';
import { MOTIVOS_RETORNO, PRAZOS_RETORNO_MESES, somarMeses, type Retorno } from '@/lib/retornos';
import { dataBR } from '@/lib/formatar';
import { avisar } from '@/lib/avisos';


function buscarPendentes(pacienteId: string) {
  return supabase
    .from('retornos')
    .select('*')
    .eq('paciente_id', pacienteId)
    .eq('status', 'PENDENTE')
    .order('previsto_para');
}

/** Botão do prontuário: mostra o próximo retorno e programa um novo em dois cliques. */
export function ProgramarRetorno({ pacienteId }: { pacienteId: string }) {
  const [pendentes, setPendentes] = useState<Retorno[]>([]);
  const [aberto, setAberto] = useState(false);
  const [motivo, setMotivo] = useState(MOTIVOS_RETORNO[0]);
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    let ativo = true;
    buscarPendentes(pacienteId).then(({ data }) => {
      if (ativo) setPendentes((data as Retorno[] | null) ?? []);
    });
    return () => {
      ativo = false;
    };
  }, [pacienteId]);

  async function recarregar() {
    const { data } = await buscarPendentes(pacienteId);
    setPendentes((data as Retorno[] | null) ?? []);
  }

  async function programar(meses: number) {
    setSalvando(true);
    const { error } = await supabase.from('retornos').insert({
      paciente_id: pacienteId,
      motivo,
      previsto_para: somarMeses(formatarDataISO(new Date()), meses),
    });
    setSalvando(false);
    if (error) {
      avisar.erro('Não foi possível programar o retorno: ' + error.message);
      return;
    }
    await recarregar();
    setAberto(false);
  }

  async function dispensar(id: string) {
    const { error } = await supabase.from('retornos').update({ status: 'DISPENSADO' }).eq('id', id);
    if (error) {
      avisar.erro('Não foi possível remover o retorno: ' + error.message);
      return;
    }
    await recarregar();
  }

  const proximo = pendentes[0];

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setAberto((a) => !a)}
        aria-expanded={aberto}
        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-bold text-slate-600 hover:bg-slate-50"
      >
        <RotateCw size={16} />
        {proximo ? `Retorno ${dataBR(proximo.previsto_para)}` : 'Retorno'}
      </button>

      {aberto && (
        <div className="absolute right-0 top-full z-30 mt-1 w-72 rounded-xl border border-slate-200 bg-white p-3 text-xs shadow-lg space-y-2.5">
          {pendentes.map((r) => (
            <div key={r.id} className="flex items-center justify-between gap-2 text-slate-700">
              <span>
                {r.motivo}: <strong>{dataBR(r.previsto_para)}</strong>
              </span>
              <button type="button" onClick={() => dispensar(r.id)} className="text-rose-600 hover:underline">
                Remover
              </button>
            </div>
          ))}
          <label className="block font-bold text-slate-700">
            Motivo
            <select
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 font-medium"
            >
              {MOTIVOS_RETORNO.map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
          </label>
          <div className="grid grid-cols-4 gap-1.5">
            {PRAZOS_RETORNO_MESES.map((m) => (
              <button
                key={m}
                type="button"
                disabled={salvando}
                onClick={() => programar(m)}
                className="rounded-lg bg-marca-600 hover:bg-marca-700 py-2 font-bold text-white disabled:opacity-50"
              >
                {m === 1 ? '1 mês' : `${m} m`}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
