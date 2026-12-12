'use client';

import { useState } from 'react';
import { X } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { type Agendamento, conflitoDeHorario, formatarDataISO, ocupaHorario } from '@/lib/agenda';
import { avisar, confirmar } from '@/lib/avisos';
import { Modal } from '@/components/ui/Modal';

interface Props {
  item: Agendamento;
  onFechar: () => void;
  onClonado: () => void;
}

/** Cria cópias do agendamento (mesmo horário e prestador) em vários dias escolhidos. */
export function ModalClonarAgendamento({ item, onFechar, onClonado }: Props) {
  const [dias, setDias] = useState<string[]>([]);
  const [diaNovo, setDiaNovo] = useState('');
  const [salvando, setSalvando] = useState(false);

  function adicionarDia(iso: string) {
    if (!iso) return;
    setDias((lista) => (lista.includes(iso) ? lista : [...lista, iso].sort()));
    setDiaNovo('');
  }

  // Atalho: mesmo horário, na mesma data da semana, nas próximas semanas.
  function adicionarProximasSemanas(quantidade: number) {
    const novos: string[] = [];
    for (let i = 1; i <= quantidade; i++) {
      const d = new Date(`${item.data}T12:00:00`);
      d.setDate(d.getDate() + 7 * i);
      novos.push(formatarDataISO(d));
    }
    setDias((lista) => Array.from(new Set([...lista, ...novos])).sort());
  }

  async function clonar() {
    if (dias.length === 0) return;
    setSalvando(true);
    const duracao = item.duracao_minutos || 30;
    const hora = item.hora_inicio.slice(0, 5);
    if (ocupaHorario(item)) {
      const { data: existentes } = await supabase
        .from('agendamentos')
        .select('id, data, prestador, hora_inicio, duracao_minutos, status')
        .in('data', dias);
      const lista = (existentes ?? []) as Agendamento[];
      const comConflito = dias.filter((d) =>
        conflitoDeHorario({ id: '', data: d, prestador: item.prestador, hora_inicio: hora }, duracao, lista)
      );
      if (
        comConflito.length > 0 &&
        !(await confirmar(
          `Já há agendamento no mesmo horário em: ${comConflito
            .map((d) => new Date(`${d}T12:00:00`).toLocaleDateString('pt-BR'))
            .join(', ')}. Deseja clonar assim mesmo?`
        ))
      ) {
        setSalvando(false);
        return;
      }
    }
    const { error } = await supabase.from('agendamentos').insert(
      dias.map((d) => ({
        data: d,
        hora_inicio: hora,
        duracao_minutos: duracao,
        paciente_id: item.paciente_id ?? null,
        paciente_nome: item.paciente_nome,
        procedimento: item.procedimento,
        prestador: item.prestador,
        unidade: item.unidade,
        status: 'AGENDADO',
        cor: item.cor || '#facc15',
      }))
    );
    setSalvando(false);
    if (error) {
      avisar.erro('Erro ao clonar o agendamento: ' + error.message);
      return;
    }
    onClonado();
  }

  return (
    <Modal
      onFechar={onFechar}
      rotulo="Clonar agendamento"
      className="fixed inset-0 z-[60] bg-black/40 flex items-center justify-center p-4"
      onClick={onFechar}
    >
      <div className="bg-white rounded-xl w-full max-w-sm p-4 space-y-3 shadow-lg" onClick={(e) => e.stopPropagation()}>
        <p className="text-sm text-slate-800">
          Clonar <strong>{item.paciente_nome}</strong> ({item.hora_inicio.slice(0, 5)}) em vários dias
        </p>
        <div className="flex gap-2">
          <input
            type="date"
            aria-label="Dia para clonar"
            value={diaNovo}
            onChange={(e) => setDiaNovo(e.target.value)}
            className="flex-1 border border-slate-300 rounded-lg px-2 py-1.5 text-sm"
          />
          <button
            type="button"
            onClick={() => adicionarDia(diaNovo)}
            className="bg-marca-600 text-white text-sm font-bold px-3 rounded-lg"
          >
            Adicionar
          </button>
        </div>
        <button
          type="button"
          onClick={() => adicionarProximasSemanas(4)}
          className="text-xs font-semibold text-marca-700 underline"
        >
          + Mesmo dia da semana nas próximas 4 semanas
        </button>
        <div className="flex flex-wrap gap-1.5 min-h-[2rem]">
          {dias.length === 0 && <span className="text-xs text-slate-400">Nenhum dia escolhido.</span>}
          {dias.map((d) => (
            <span
              key={d}
              className="inline-flex items-center gap-1 bg-slate-100 rounded-full px-2 py-0.5 text-xs font-semibold"
            >
              {new Date(`${d}T12:00:00`).toLocaleDateString('pt-BR')}
              <button
                type="button"
                aria-label="Remover dia"
                onClick={() => setDias((lista) => lista.filter((x) => x !== d))}
              >
                <X size={12} />
              </button>
            </span>
          ))}
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            disabled={dias.length === 0 || salvando}
            onClick={clonar}
            className="flex-1 bg-marca-600 hover:bg-marca-700 disabled:opacity-50 text-white text-sm font-bold py-2.5 rounded-lg"
          >
            {salvando ? 'Clonando...' : `Clonar em ${dias.length} dia(s)`}
          </button>
          <button type="button" onClick={onFechar} className="text-slate-600 text-sm font-semibold px-3">
            Cancelar
          </button>
        </div>
      </div>
    </Modal>
  );
}
