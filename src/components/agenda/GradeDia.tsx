'use client';

import type { ComponentProps, PointerEvent } from 'react';
import { Plus } from 'lucide-react';
import {
  type Agendamento,
  HORARIOS_GRADE,
  distribuirColunas,
  linhaOcupada,
  ocupaHorario,
  posicaoNaGrade,
} from '@/lib/agenda';
import { AlcaRedimensionar } from '@/components/agenda/AlcaRedimensionar';
import { BlocoPosicionado } from '@/components/agenda/BlocoPosicionado';
import type { CartaoAgendamento } from '@/components/agenda/CartaoAgendamento';
import { CartaoDia } from '@/components/agenda/CartaoDia';
import { FaixasPausa, type FaixaPausa } from '@/components/agenda/FaixasPausa';
import { acionavelPorTeclado } from '@/lib/teclado';

/** Altura (px) de cada linha de 30 minutos na visão Dia. */
const ALTURA_LINHA = 56;

/** Ações repassadas a cada cartão (WhatsApp, e-mail, status, excluir, arrastar, duplicar). */
export type AcoesCartao = Omit<ComponentProps<typeof CartaoAgendamento>, 'item' | 'alca' | 'arrastando' | 'preencher'>;

interface Props {
  dataISO: string;
  agendamentos: Agendamento[];
  /** Modo "colar cópia": todo horário vira alvo, mesmo ocupado. */
  modoCopia: boolean;
  /** Clique num horário: o pai decide entre colar a cópia e abrir um novo agendamento. */
  onClicarHorario: (hora: string) => void;
  acoes: AcoesCartao;
  moverArrastandoId: string | null;
  onRedimensionar: (item: Agendamento, e: PointerEvent) => void;
  arrastandoId: string | null;
  /** Horários de pausa do dia (almoço, férias...). */
  faixas?: FaixaPausa[];
}

/** Visão Dia: linhas de 30 min e, por cima, um bloco por agendamento com a altura da duração. */
export function GradeDia({
  dataISO,
  agendamentos,
  modoCopia,
  onClicarHorario,
  acoes,
  moverArrastandoId,
  onRedimensionar,
  arrastandoId,
  faixas = [],
}: Props) {
  const colunasDoDia = distribuirColunas(agendamentos);

  return (
    <div className="relative" style={{ height: HORARIOS_GRADE.length * ALTURA_LINHA }}>
      {HORARIOS_GRADE.map((hora) => {
        const horarioOcupado = agendamentos.some((ag) => linhaOcupada(ag, hora));
        const pausa = faixas.find((f) => hora >= f.inicio.slice(0, 5) && hora < f.fim.slice(0, 5));
        return (
          <div
            key={hora}
            data-linha-hora={hora}
            data-linha-data={dataISO}
            style={{ height: ALTURA_LINHA }}
            className={`flex group border-b border-slate-200 ${pausa ? '' : 'hover:bg-slate-50/80'}`}
          >
            <div className="w-14 sm:w-16 shrink-0 border-r border-slate-200 bg-slate-50/60 px-2 py-3 text-right text-xs font-semibold text-slate-500">
              {hora}
            </div>

            <div
              onClick={() => {
                if (modoCopia || !horarioOcupado) onClicarHorario(hora);
              }}
              {...(!horarioOcupado || modoCopia
                ? {
                    ...acionavelPorTeclado(() => onClicarHorario(hora)),
                    'aria-label': pausa
                      ? `${hora}: horário reservado (${pausa.rotulo}). Marcar pede confirmação.`
                      : modoCopia
                        ? `Colar às ${hora}`
                        : `Novo agendamento às ${hora}`,
                  }
                : {})}
              title={pausa ? `Reservado: ${pausa.rotulo}` : undefined}
              className={`flex-1 p-1.5 ${horarioOcupado ? 'cursor-default' : pausa ? 'cursor-not-allowed' : 'cursor-pointer'}`}
            >
              {!horarioOcupado && !pausa && (
                <div className="opacity-70 lg:opacity-0 lg:group-hover:opacity-100 text-[13px] text-marca-600 font-medium px-2 py-1.5 flex items-center gap-1 transition-opacity">
                  <Plus size={16} /> Toque para agendar às {hora}
                </div>
              )}
            </div>
          </div>
        );
      })}

      {faixas.length > 0 && (
        <div className="absolute inset-y-0 right-0 left-14 sm:left-16 pointer-events-none">
          <FaixasPausa faixas={faixas} alturaLinha={ALTURA_LINHA} />
        </div>
      )}

      {/* Camada dos blocos: cada agendamento é um bloco só, com a altura da sua duração. */}
      <div className="absolute inset-y-0 right-0 left-14 sm:left-16 pointer-events-none">
        {agendamentos.map((item) => {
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
                ocupaHorario(item) ? (
                  <AlcaRedimensionar
                    onPointerDown={(e) => onRedimensionar(item, e)}
                    ativa={arrastandoId === item.id}
                  />
                ) : null
              }
            >
              <CartaoDia item={item} {...acoes} arrastando={moverArrastandoId === item.id} preencher />
            </BlocoPosicionado>
          );
        })}
      </div>
    </div>
  );
}
