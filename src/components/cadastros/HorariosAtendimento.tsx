'use client';

// Editor dos horários de atendimento de um profissional (até 2 turnos por dia).
// A agenda continua mostrando a grade toda; estes horários definem o que a IA
// (API externa) pode oferecer aos pacientes.
import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { avisar } from '@/lib/avisos';
import {
  DIAS_SEMANA,
  linhasParaSemana,
  semanaParaLinhas,
  type DiaAtendimento,
  type LinhaHorario,
} from '@/lib/horariosAtendimento';

const hora = 'border border-slate-300 rounded-md px-1.5 py-1 text-xs w-[88px] disabled:bg-slate-100 disabled:text-slate-400';

export function HorariosAtendimento({ profissionalId, onSalvo }: { profissionalId: string; onSalvo: () => void }) {
  const [semana, setSemana] = useState<DiaAtendimento[] | null>(null);
  const [personalizado, setPersonalizado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    let ativo = true;
    supabase
      .from('profissional_horarios')
      .select('dia_semana, inicio, fim')
      .eq('profissional_id', profissionalId)
      .then(({ data, error }) => {
        if (!ativo) return;
        if (error) {
          setErro('Os horários de atendimento passam a existir depois da atualização do banco (migração 20261231).');
          return;
        }
        const linhas = (data ?? []) as LinhaHorario[];
        setPersonalizado(linhas.length > 0);
        setSemana(linhasParaSemana(linhas));
      });
    return () => {
      ativo = false;
    };
  }, [profissionalId]);

  function mudar(d: number, campo: keyof DiaAtendimento, valor: string | boolean) {
    setSemana((s) => s && s.map((dia, i) => (i === d ? { ...dia, [campo]: valor } : dia)));
  }

  async function salvar(usarPadrao: boolean) {
    if (!semana) return;
    let linhas: LinhaHorario[] = [];
    if (!usarPadrao) {
      const r = semanaParaLinhas(semana);
      if ('erro' in r) {
        avisar.erro(r.erro);
        return;
      }
      linhas = r.linhas;
    }
    setSalvando(true);
    const { error: e1 } = await supabase.from('profissional_horarios').delete().eq('profissional_id', profissionalId);
    const { error: e2 } = linhas.length
      ? await supabase.from('profissional_horarios').insert(linhas.map((l) => ({ ...l, profissional_id: profissionalId })))
      : { error: null };
    setSalvando(false);
    if (e1 || e2) {
      avisar.erro('Não foi possível salvar os horários: ' + (e1 ?? e2)!.message);
      return;
    }
    avisar.sucesso(usarPadrao ? 'Voltou para a grade padrão da agenda.' : 'Horários salvos.');
    onSalvo();
  }

  if (erro) return <p className="text-sm text-amber-700">{erro}</p>;
  if (!semana) return <p className="text-sm text-slate-400">Carregando...</p>;

  return (
    <div className="space-y-3">
      <p className="text-xs text-slate-500">
        {personalizado
          ? 'Horários em que este profissional atende. O assistente de IA só oferece horários dentro deles.'
          : 'Ainda sem horários próprios: vale a grade padrão da agenda (todos os dias, 08:00 às 19:30). Ajuste abaixo e salve.'}
      </p>
      <div className="space-y-1.5">
        {semana.map((dia, d) => (
          <div key={d} className="flex flex-wrap items-center gap-2 text-xs">
            <label className="inline-flex items-center gap-2 w-24 font-bold text-slate-700">
              <input type="checkbox" checked={dia.atende} onChange={(e) => mudar(d, 'atende', e.target.checked)} />
              {DIAS_SEMANA[d]}
            </label>
            <input type="time" aria-label={`${DIAS_SEMANA[d]}: início do 1º turno`} className={hora} disabled={!dia.atende} value={dia.inicio1} onChange={(e) => mudar(d, 'inicio1', e.target.value)} />
            <span className="text-slate-400">às</span>
            <input type="time" aria-label={`${DIAS_SEMANA[d]}: fim do 1º turno`} className={hora} disabled={!dia.atende} value={dia.fim1} onChange={(e) => mudar(d, 'fim1', e.target.value)} />
            <span className="text-slate-400">e</span>
            <input type="time" aria-label={`${DIAS_SEMANA[d]}: início do 2º turno`} className={hora} disabled={!dia.atende} value={dia.inicio2} onChange={(e) => mudar(d, 'inicio2', e.target.value)} />
            <span className="text-slate-400">às</span>
            <input type="time" aria-label={`${DIAS_SEMANA[d]}: fim do 2º turno`} className={hora} disabled={!dia.atende} value={dia.fim2} onChange={(e) => mudar(d, 'fim2', e.target.value)} />
          </div>
        ))}
      </div>
      <p className="text-[12px] text-slate-500">O 2º turno é opcional (deixe em branco se não houver intervalo).</p>
      <div className="flex gap-2">
        <button type="button" disabled={salvando} onClick={() => salvar(false)}
          className="flex-1 bg-marca-600 hover:bg-marca-700 text-white py-2.5 rounded-lg text-xs font-bold disabled:opacity-50">
          {salvando ? 'Salvando...' : 'Salvar horários'}
        </button>
        {personalizado && (
          <button type="button" disabled={salvando} onClick={() => salvar(true)}
            className="border border-slate-300 px-3 rounded-lg text-xs font-bold text-slate-700">
            Usar grade padrão
          </button>
        )}
      </div>
    </div>
  );
}
