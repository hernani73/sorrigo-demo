'use client';

import type { PointerEvent, ReactNode } from 'react';
import { BellRing, Plus } from 'lucide-react';
import { AlcaRedimensionar } from './AlcaRedimensionar';
import { FaixasPausa, type FaixaPausa } from './FaixasPausa';
import { BlocoPosicionado } from './BlocoPosicionado';
import {
  type Agendamento,
  HORARIOS_GRADE,
  ROTULO_STATUS_AGENDAMENTO,
  distribuirColunas,
  formatarDataISO,
  horaParaMinutos,
  linhaOcupada,
  minutosParaHora,
  ocupaHorario,
  posicaoNaGrade,
} from '@/lib/agenda';

/** Altura (px) de cada linha de 30 minutos na semana. */
const ALTURA_LINHA = 44;

const NOMES_DIAS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

/** Segunda-feira da semana da data (a semana da agenda vai de segunda a domingo). */
export function inicioDaSemana(data: Date): Date {
  const d = new Date(data.getFullYear(), data.getMonth(), data.getDate());
  const deslocamento = (d.getDay() + 6) % 7; // segunda = 0
  d.setDate(d.getDate() - deslocamento);
  return d;
}

export function diasDaSemana(data: Date): Date[] {
  const inicio = inicioDaSemana(data);
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(inicio);
    d.setDate(inicio.getDate() + i);
    return d;
  });
}

const ehCompromisso = (ag: Agendamento) => (ag.procedimento ?? '').startsWith('COMPROMISSO');

/** Cartão compacto para a coluna do dia (o completo, com as ações, fica na visão Dia). */
function CartaoCompacto({
  item,
  onAbrir,
  alca,
  onArrastar,
  arrastando,
}: {
  item: Agendamento;
  onAbrir: () => void;
  alca?: ReactNode;
  onArrastar?: (item: Agendamento, e: PointerEvent<HTMLElement>) => void;
  arrastando?: boolean;
}) {
  const compromisso = ehCompromisso(item);
  const desmarcado = item.status === 'DESMARCADO';
  const horaFim = minutosParaHora(horaParaMinutos(item.hora_inicio) + (item.duracao_minutos || 30));
  const procedimento = (item.procedimento ?? '').replace('COMPROMISSO • ', '');
  const situacao = compromisso ? 'Compromisso' : ROTULO_STATUS_AGENDAMENTO[item.status];
  const corStatus = compromisso
    ? 'bg-slate-700'
    : {
        AGENDADO: 'bg-marca-600',
        CONFIRMADO: 'bg-emerald-700',
        ATENDIDO: 'bg-sky-700',
        FALTOU: 'bg-rose-700',
        DESMARCADO: 'bg-slate-500',
      }[item.status];
  const bordaStatus = compromisso
    ? 'border-l-slate-700'
    : {
        AGENDADO: 'border-l-marca-600',
        CONFIRMADO: 'border-l-emerald-700',
        ATENDIDO: 'border-l-sky-700',
        FALTOU: 'border-l-rose-700',
        DESMARCADO: 'border-l-slate-500',
      }[item.status];
  const detalhes = [
    `${item.hora_inicio.slice(0, 5)}–${horaFim} · ${item.duracao_minutos} min`,
    `${compromisso ? 'Compromisso' : 'Paciente'}: ${item.paciente_nome}`,
    `Serviço: ${procedimento}`,
    `Profissional: ${item.prestador}`,
    `Unidade: ${item.unidade}`,
    `Situação: ${situacao}`,
    'Clique para abrir o dia. Arraste (ou segure no celular) para mover.',
  ].join('\n');
  return (
    <button
      type="button"
      onPointerDown={onArrastar ? (e) => onArrastar(item, e) : undefined}
      onClick={(e) => {
        e.stopPropagation();
        onAbrir();
      }}
      aria-label={detalhes.replace(/\n/g, '. ')}
      style={{ backgroundColor: desmarcado ? '#f1f5f9' : item.cor || '#fef08a' }}
      className={`relative group/alca group/tooltip z-0 w-full text-left rounded-lg px-1.5 py-0.5 border-l-4 border text-[13px] leading-tight text-slate-900 hover:brightness-95 hover:z-30 focus-visible:z-30 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-marca-700 h-full select-none [-webkit-touch-callout:none] ${bordaStatus} ${
        arrastando ? 'opacity-40' : ''
      } ${
        desmarcado ? 'border-dashed border-rose-300 opacity-70' : 'border-black/10'
      }`}
    >
      <div className="flex w-full min-w-0 flex-col gap-px overflow-hidden">
        <div className={`min-w-0 break-words text-[10px] font-bold leading-3 ${desmarcado ? 'line-through' : 'text-slate-900'}`}>
          {item.paciente_nome}
        </div>
        <div className="flex min-w-0 items-center gap-1 text-[9px] leading-[10px] text-slate-700">
          <span className="shrink-0 font-semibold tabular-nums">{item.hora_inicio.slice(0, 5)}</span>
          <span aria-hidden="true" className={`h-1.5 w-1.5 shrink-0 rounded-full ${corStatus}`} />
          {compromisso && <BellRing size={11} className="shrink-0 text-slate-700" />}
          <span className="min-w-0 truncate">{situacao}</span>
        </div>
      </div>
      <span
        aria-hidden="true"
        className="pointer-events-none absolute left-0 top-full z-50 mt-1 hidden w-60 max-w-[calc(100vw-2rem)] whitespace-normal rounded-lg border border-slate-700 bg-slate-900 p-2.5 text-left text-xs leading-5 text-white shadow-xl group-hover/tooltip:block group-focus-visible/tooltip:block"
      >
        <span className="block font-bold">{item.paciente_nome}</span>
        <span className="block text-slate-200">
          {item.hora_inicio.slice(0, 5)}–{horaFim} · {item.duracao_minutos} min
        </span>
        <span className="block break-words">{procedimento}</span>
        <span className="block break-words text-slate-200">{item.prestador} · {item.unidade}</span>
        <span className="mt-1 inline-flex items-center gap-1.5 font-semibold">
          <span className={`h-1.5 w-1.5 rounded-full ${corStatus}`} />
          {situacao}
        </span>
      </span>
      {alca}
    </button>
  );
}

interface GradeSemanaProps {
  dataSelecionada: Date;
  agendamentos: Agendamento[];
  /** Abre a visão Dia na data (ao clicar num agendamento ou no cabeçalho do dia). */
  onAbrirDia: (data: Date) => void;
  onNovoHorario: (data: Date, hora: string) => void;
  /** Começa a arrastar a borda de baixo do agendamento (mudar a duração). */
  onRedimensionar?: (item: Agendamento, e: PointerEvent) => void;
  arrastandoId?: string | null;
  /** Começa a arrastar o agendamento para outro horário ou dia. */
  onMover?: (item: Agendamento, e: PointerEvent<HTMLElement>) => void;
  moverArrastandoId?: string | null;
  /** Modo "colar cópia": clicar também em horário ocupado serve de destino. */
  modoCopia?: boolean;
  /** Horários de pausa de cada dia (almoço, férias...). */
  faixasDoDia?: (dataISO: string) => FaixaPausa[];
}

/** Semana de segunda a domingo lado a lado, com agendamentos e compromissos. */
export function GradeSemana({
  dataSelecionada,
  agendamentos,
  onAbrirDia,
  onNovoHorario,
  onRedimensionar,
  arrastandoId,
  onMover,
  moverArrastandoId,
  modoCopia,
  faixasDoDia,
}: GradeSemanaProps) {
  const dias = diasDaSemana(dataSelecionada);
  const hojeISO = formatarDataISO(new Date());
  const selecionadoISO = formatarDataISO(dataSelecionada);

  const porDia = new Map<string, Agendamento[]>();
  for (const ag of agendamentos) {
    const lista = porDia.get(ag.data) ?? [];
    lista.push(ag);
    porDia.set(ag.data, lista);
  }

  const colunas = 'grid grid-cols-[3.5rem_repeat(7,minmax(7.5rem,1fr))]';

  return (
    <div className="flex-1 overflow-auto">
      <div className="min-w-[59rem]">
        <div className={`${colunas} sticky top-0 z-10 bg-slate-50 border-b border-slate-300`}>
          <div className="border-r border-slate-200" />
          {dias.map((dia) => {
            const iso = formatarDataISO(dia);
            const itens = porDia.get(iso) ?? [];
            const consultas = itens.filter((a) => !ehCompromisso(a) && ocupaHorario(a)).length;
            const compromissos = itens.filter(ehCompromisso).length;
            const ehHoje = iso === hojeISO;
            return (
              <button
                key={iso}
                type="button"
                onClick={() => onAbrirDia(dia)}
                title="Abrir este dia"
                className={`px-2 py-1.5 border-r border-slate-200 text-left hover:bg-marca-50 ${
                  iso === selecionadoISO ? 'bg-marca-50' : ''
                }`}
              >
                <div
                  className={`text-xs font-bold ${ehHoje ? 'text-marca-700' : 'text-slate-700'}`}
                >
                  {NOMES_DIAS[dia.getDay()]} {String(dia.getDate()).padStart(2, '0')}/
                  {String(dia.getMonth() + 1).padStart(2, '0')}
                  {ehHoje && (
                    <span className="ml-1 text-[11px] uppercase bg-marca-600 text-white px-1 rounded">
                      hoje
                    </span>
                  )}
                </div>
                <div className="text-[12px] text-slate-500">
                  {consultas} consulta(s)
                  {compromissos > 0 && ` · ${compromissos} compromisso(s)`}
                </div>
              </button>
            );
          })}
        </div>

        <div className="relative" style={{ height: HORARIOS_GRADE.length * ALTURA_LINHA }}>
          {HORARIOS_GRADE.map((hora) => (
            <div
              key={hora}
              className={`${colunas} border-b border-slate-200`}
              style={{ height: ALTURA_LINHA }}
            >
              <div className="border-r border-slate-200 bg-slate-50/60 px-1.5 py-2 text-right text-[13px] font-semibold text-slate-500">
                {hora}
              </div>
              {dias.map((dia) => {
                const iso = formatarDataISO(dia);
                const ocupado = (porDia.get(iso) ?? []).some((ag) => linhaOcupada(ag, hora));
                const pausa = faixasDoDia?.(iso).find((f) => hora >= f.inicio && hora < f.fim);
                return (
                  <div
                    key={iso}
                    data-linha-hora={hora}
                    data-linha-data={iso}
                    onClick={() => {
                      if (modoCopia || !ocupado) onNovoHorario(dia, hora);
                    }}
                    title={pausa ? `Reservado: ${pausa.rotulo}` : undefined}
                    className={`group border-r border-slate-200 p-0.5 ${
                      ocupado ? '' : pausa ? 'cursor-not-allowed' : 'cursor-pointer hover:bg-marca-50/60'
                    }`}
                  >
                    {!ocupado && !pausa && (
                      <span className="opacity-0 group-hover:opacity-100 text-[12px] text-marca-600 px-1 py-1 flex items-center gap-0.5">
                        <Plus size={14} /> {hora}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          ))}

          {/* Camada dos blocos: cada agendamento é um bloco só, com a altura da sua duração. */}
          <div className={`${colunas} absolute inset-0 pointer-events-none`}>
            <div />
            {dias.map((dia) => {
              const iso = formatarDataISO(dia);
              const itens = porDia.get(iso) ?? [];
              const colunasDoDia = distribuirColunas(itens);
              return (
                <div key={iso} className="relative">
                  {faixasDoDia && <FaixasPausa faixas={faixasDoDia(iso)} alturaLinha={ALTURA_LINHA} compacto />}
                  {itens.map((item) => {
                    const { topo, linhas } = posicaoNaGrade(item);
                    const pos = colunasDoDia.get(item.id) ?? { coluna: 0, colunas: 1 };
                    return (
                      <BlocoPosicionado
                        key={item.id}
                        id={item.id}
                        topo={topo * ALTURA_LINHA}
                        altura={linhas * ALTURA_LINHA}
                        coluna={pos.coluna}
                        colunas={pos.colunas}
                        alca={
                          onRedimensionar && ocupaHorario(item) ? (
                            <AlcaRedimensionar
                              onPointerDown={(e) => onRedimensionar(item, e)}
                              ativa={arrastandoId === item.id}
                              mostrarDica={false}
                            />
                          ) : null
                        }
                      >
                        <CartaoCompacto
                          item={item}
                          onAbrir={() => onAbrirDia(dia)}
                          onArrastar={onMover}
                          arrastando={moverArrastandoId === item.id}
                        />
                      </BlocoPosicionado>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
