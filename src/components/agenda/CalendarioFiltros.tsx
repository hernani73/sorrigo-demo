'use client';

import { useMemo, type Dispatch, type SetStateAction } from 'react';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import {
  DIAS_SEMANA_CURTO,
  MESES_PT,
  formatarDataISO,
} from '@/lib/agenda';

interface CalendarioFiltrosProps {
  dataISO: string;
  mesCalendario: Date;
  setMesCalendario: Dispatch<SetStateAction<Date>>;
  onSelecionarDia: (data: Date) => void;
  onAgendar: () => void;
  visivelMobile: boolean;
  /** Profissionais ativos (cadastro) com a cor de cada um. */
  prestadores: { nome: string; cor: string }[];
  prestadoresSelecionados: string[];
  setPrestadoresSelecionados: Dispatch<SetStateAction<string[]>>;
  unidades: string[];
  unidadesSelecionadas: string[];
  setUnidadesSelecionadas: Dispatch<SetStateAction<string[]>>;
}

/** Monta as 42 células (6 semanas) do mini calendário do mês. */
function montarDiasDoMes(mesCalendario: Date) {
  const ano = mesCalendario.getFullYear();
  const mes = mesCalendario.getMonth();
  const primeiroDiaSemana = new Date(ano, mes, 1).getDay();
  const ultimoDiaMes = new Date(ano, mes + 1, 0).getDate();
  const ultimoDiaMesAnterior = new Date(ano, mes, 0).getDate();

  const celulas: { data: Date; pertenceMesAtual: boolean }[] = [];

  for (let i = primeiroDiaSemana - 1; i >= 0; i--) {
    celulas.push({ data: new Date(ano, mes - 1, ultimoDiaMesAnterior - i), pertenceMesAtual: false });
  }
  for (let dia = 1; dia <= ultimoDiaMes; dia++) {
    celulas.push({ data: new Date(ano, mes, dia), pertenceMesAtual: true });
  }
  while (celulas.length < 42) {
    const proxDia = celulas.length - (primeiroDiaSemana + ultimoDiaMes) + 1;
    celulas.push({ data: new Date(ano, mes + 1, proxDia), pertenceMesAtual: false });
  }
  return celulas;
}

/** Barra lateral da agenda: mini calendário e filtros de prestador e unidade. */
export function CalendarioFiltros({
  dataISO,
  mesCalendario,
  setMesCalendario,
  onSelecionarDia,
  onAgendar,
  visivelMobile,
  prestadores,
  prestadoresSelecionados,
  setPrestadoresSelecionados,
  unidades,
  unidadesSelecionadas,
  setUnidadesSelecionadas,
}: CalendarioFiltrosProps) {
  const diasDoMes = useMemo(() => montarDiasDoMes(mesCalendario), [mesCalendario]);

  function togglePrestador(nome: string) {
    setPrestadoresSelecionados((prev) =>
      prev.includes(nome) ? prev.filter((p) => p !== nome) : prev.concat(nome)
    );
  }

  function toggleUnidade(nome: string) {
    setUnidadesSelecionadas((prev) =>
      prev.includes(nome) ? prev.filter((u) => u !== nome) : prev.concat(nome)
    );
  }

  return (
    <aside
      className={`${
        visivelMobile ? 'flex' : 'hidden'
      } lg:flex w-full lg:w-64 bg-slate-50/60 border-b lg:border-b-0 lg:border-r border-slate-200 p-3.5 flex-col gap-5 shrink-0`}
    >
      <div className="hidden lg:flex items-center justify-between">
        <span className="text-[13px] font-semibold text-slate-500 uppercase tracking-wider">
          Calendário
        </span>
        <button
          type="button"
          onClick={onAgendar}
          className="inline-flex items-center gap-1 bg-marca-600 hover:bg-marca-700 text-white text-xs font-bold px-2.5 py-1.5 rounded-md shadow-xs transition"
        >
          <Plus size={18} /> Agendar
        </button>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 p-2.5">
        <div className="flex items-center justify-between text-slate-700 px-0.5 pb-1.5 mb-1">
          <button
            type="button"
            onClick={() =>
              setMesCalendario(
                new Date(mesCalendario.getFullYear(), mesCalendario.getMonth() - 1, 1)
              )
            }
            className="p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800 rounded-md"
            title="Mês anterior"
          >
            <ChevronLeft size={18} />
          </button>
          <span className="text-xs font-semibold">
            {MESES_PT[mesCalendario.getMonth()]} {mesCalendario.getFullYear()}
          </span>
          <button
            type="button"
            onClick={() =>
              setMesCalendario(
                new Date(mesCalendario.getFullYear(), mesCalendario.getMonth() + 1, 1)
              )
            }
            className="p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800 rounded-md"
            title="Próximo mês"
          >
            <ChevronRight size={18} />
          </button>
        </div>

        <div className="grid grid-cols-7 text-center text-[12px] font-semibold text-slate-400 mb-1">
          {DIAS_SEMANA_CURTO.map((d, i) => (
            <span key={i}>{d}</span>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-0.5 text-center text-[13px]">
          {diasDoMes.map(({ data, pertenceMesAtual }, idx) => {
            const iso = formatarDataISO(data);
            const selecionado = iso === dataISO;
            const hoje = iso === formatarDataISO(new Date());

            return (
              <button
                key={idx}
                type="button"
                onClick={() => onSelecionarDia(data)}
                className={`h-7 rounded-full transition ${
                  selecionado
                    ? 'bg-marca-600 text-white font-bold shadow-sm'
                    : hoje
                    ? 'text-marca-700 font-bold ring-1 ring-inset ring-marca-300'
                    : pertenceMesAtual
                    ? 'text-slate-700 hover:bg-marca-50'
                    : 'text-slate-300 hover:bg-slate-100'
                }`}
              >
                {data.getDate()}
              </button>
            );
          })}
        </div>
      </div>
      <div className="space-y-2">
        <div className="text-[13px] font-semibold text-slate-500 uppercase tracking-wider">Profissionais</div>
        <div className="space-y-1.5">
          {prestadores.map((prest) => {
            const marcado = prestadoresSelecionados.includes(prest.nome);
            return (
              <label
                key={prest.nome}
                className="flex items-center justify-between gap-2 text-xs text-slate-700 cursor-pointer hover:bg-slate-100 p-1 rounded"
              >
                <span className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={marcado}
                    onChange={() => togglePrestador(prest.nome)}
                    className="rounded border-slate-300 text-marca-600 focus:ring-marca-500"
                  />
                  <span>{prest.nome}</span>
                </span>
                <span
                  className="w-3.5 h-3.5 rounded-xs border border-slate-400 inline-block"
                  style={{ backgroundColor: prest.cor }}
                />
              </label>
            );
          })}
        </div>
        <div className="flex items-center gap-2 text-[13px] font-semibold text-marca-700 pt-0.5">
          <button
            type="button"
            onClick={() => setPrestadoresSelecionados(prestadores.map((p) => p.nome))}
            className="hover:underline"
          >
            Selecionar todos
          </button>
          <span className="text-slate-300">|</span>
          <button
            type="button"
            onClick={() => setPrestadoresSelecionados([])}
            className="hover:underline"
          >
            Limpar
          </button>
        </div>
      </div>

      <div className="space-y-2 border-t border-slate-200 pt-3">
        <div className="text-[13px] font-semibold text-slate-500 uppercase tracking-wider">Unidades</div>
        <div className="space-y-1.5">
          {unidades.length === 0 && (
            <p className="text-xs text-slate-400">Nenhuma unidade cadastrada (Cadastros → Unidades).</p>
          )}
          {unidades.map((unidade) => {
            const marcada = unidadesSelecionadas.includes(unidade);
            return (
              <label
                key={unidade}
                className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer hover:bg-slate-100 p-1 rounded"
              >
                <input
                  type="checkbox"
                  checked={marcada}
                  onChange={() => toggleUnidade(unidade)}
                  className="rounded border-slate-300 text-marca-600 focus:ring-marca-500"
                />
                <span>{unidade}</span>
              </label>
            );
          })}
        </div>
        <div className="flex items-center gap-2 text-[13px] font-semibold text-marca-700 pt-0.5">
          <button
            type="button"
            onClick={() => setUnidadesSelecionadas(unidades)}
            className="hover:underline"
          >
            Selecionar todos
          </button>
          <span className="text-slate-300">|</span>
          <button
            type="button"
            onClick={() => setUnidadesSelecionadas([])}
            className="hover:underline"
          >
            Limpar
          </button>
        </div>
      </div>
    </aside>
  );
}
