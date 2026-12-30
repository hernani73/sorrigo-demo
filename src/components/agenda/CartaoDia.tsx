'use client';

import Link from 'next/link';
import { useState, type ComponentProps } from 'react';
import { createPortal } from 'react-dom';
import { BellRing, Copy, ExternalLink, Mail, MessageCircle, Star, Trash2, X } from 'lucide-react';
import {
  type Agendamento,
  type StatusAgendamento,
  ROTULO_STATUS_AGENDAMENTO,
  horaParaMinutos,
  minutosParaHora,
} from '@/lib/agenda';
import { acionavelPorTeclado } from '@/lib/teclado';
import { Modal } from '@/components/ui/Modal';
import { CartaoAgendamento } from './CartaoAgendamento';

type Props = ComponentProps<typeof CartaoAgendamento>;

const COR_STATUS: Record<StatusAgendamento, string> = {
  AGENDADO: 'bg-marca-600',
  CONFIRMADO: 'bg-emerald-700',
  ATENDIDO: 'bg-sky-700',
  FALTOU: 'bg-rose-700',
  DESMARCADO: 'bg-slate-500',
};

const BOTAO = 'inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2.5 text-sm font-bold';

function resumo(item: Agendamento) {
  const inicio = item.hora_inicio.slice(0, 5);
  return {
    compromisso: (item.procedimento ?? '').startsWith('COMPROMISSO'),
    desmarcado: item.status === 'DESMARCADO',
    horario: `${inicio}–${minutosParaHora(horaParaMinutos(inicio) + (item.duracao_minutos || 30))}`,
    servico: (item.procedimento ?? '').replace('COMPROMISSO • ', ''),
  };
}

/** O que o seletor de situação não diz: quem confirmou ou se o lembrete já saiu. */
function andamento(item: Agendamento): string | null {
  if (item.status === 'CONFIRMADO' && item.confirmado_por === 'PACIENTE') return 'Confirmado pelo paciente';
  if (item.status !== 'AGENDADO') return null;
  if (!item.lembrete_enviado_em) return 'Sem lembrete';
  return `Aguardando resposta (lembrete por ${item.lembrete_canal === 'EMAIL' ? 'e-mail' : 'WhatsApp'})`;
}

/** Janela com os dados e as ações do agendamento, cada informação uma vez só. */
function Detalhes({ onFechar, ...props }: Props & { onFechar: () => void }) {
  const { item, onWhatsApp, onEmail, onPedirAvaliacao, onAlterarStatus, onExcluir, onDuplicar } = props;
  const { compromisso, desmarcado, horario, servico } = resumo(item);
  const temTelefone = Boolean(item.pacientes?.telefone?.replace(/\D/g, ''));
  const temEmail = Boolean(item.pacientes?.email?.includes('@'));
  const extra = compromisso ? null : andamento(item);
  const fecharE = (acao: (item: Agendamento) => void) => () => {
    onFechar();
    acao(item);
  };

  return createPortal(
    // Os eventos do portal ainda sobem pela árvore do React: não podem chegar à grade.
    <div onClick={(e) => e.stopPropagation()} onContextMenu={(e) => e.stopPropagation()}>
      <Modal
        rotulo={`Agendamento de ${item.paciente_nome}`}
        onFechar={onFechar}
        onClick={(e) => e.target === e.currentTarget && onFechar()}
        className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 sm:items-center sm:p-4"
      >
        <div className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-t-2xl bg-white p-4 pb-[max(1rem,env(safe-area-inset-bottom))] text-slate-900 shadow-xl sm:rounded-2xl">
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <h2 className="break-words text-base font-extrabold">{item.paciente_nome}</h2>
              <p className="text-sm font-semibold text-slate-700">
                {horario} · {item.duracao_minutos} min
              </p>
            </div>
            <button type="button" onClick={onFechar} aria-label="Fechar" className="-m-1 rounded p-2 text-slate-600">
              <X size={22} />
            </button>
          </div>

          <p className="mt-2 break-words text-sm">{servico}</p>
          <p className="text-sm text-slate-600">
            {item.prestador} · {item.unidade}
          </p>

          {!compromisso && (
            <>
              <label className="mt-3 block text-xs font-bold text-slate-600">
                Situação
                <select
                  value={item.status}
                  onChange={(e) => onAlterarStatus(item, e.target.value as StatusAgendamento)}
                  className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-2 py-2.5 text-sm font-semibold text-slate-900"
                >
                  {(Object.keys(ROTULO_STATUS_AGENDAMENTO) as StatusAgendamento[]).map((s) => (
                    <option key={s} value={s}>
                      {ROTULO_STATUS_AGENDAMENTO[s]}
                    </option>
                  ))}
                </select>
              </label>
              {extra && <p className="mt-1 text-xs text-slate-600">{extra}</p>}
            </>
          )}

          <div className="mt-4 grid grid-cols-2 gap-2">
            {!compromisso && item.paciente_id && (
              <Link href={`/pacientes/${item.paciente_id}`} className={`${BOTAO} bg-marca-700 text-white`}>
                <ExternalLink size={16} /> Ficha
              </Link>
            )}
            {!compromisso && !desmarcado && temTelefone && (
              <button type="button" onClick={fecharE(onWhatsApp)} className={`${BOTAO} bg-emerald-600 text-white`}>
                <MessageCircle size={16} /> WhatsApp
              </button>
            )}
            {!compromisso && !desmarcado && temEmail && (
              <button type="button" onClick={fecharE(onEmail)} className={`${BOTAO} bg-sky-600 text-white`}>
                <Mail size={16} /> E-mail
              </button>
            )}
            {!compromisso && item.status === 'ATENDIDO' && temTelefone && onPedirAvaliacao && (
              <button type="button" onClick={fecharE(onPedirAvaliacao)} className={`${BOTAO} bg-amber-500 text-white`}>
                <Star size={16} /> Avaliação
              </button>
            )}
            {onDuplicar && (
              <button type="button" onClick={fecharE(onDuplicar)} className={`${BOTAO} border border-slate-300`}>
                <Copy size={16} /> Duplicar
              </button>
            )}
            <button type="button" onClick={fecharE(onExcluir)} className={`${BOTAO} border border-red-300 text-red-700`}>
              <Trash2 size={16} /> Excluir
            </button>
          </div>
        </div>
      </Modal>
    </div>,
    document.body
  );
}

/**
 * Cartão da visão Dia. Com largura de sobra mostra o cartão completo; estreito (celular ou
 * horários sobrepostos) mostra só o essencial, e um toque abre os detalhes e as ações.
 */
export function CartaoDia(props: Props) {
  const { item, onArrastar, arrastando } = props;
  const [aberto, setAberto] = useState(false);
  const { compromisso, desmarcado, horario, servico } = resumo(item);
  const situacao = compromisso ? 'Compromisso' : ROTULO_STATUS_AGENDAMENTO[item.status];
  const abrir = () => setAberto(true);

  return (
    <div className="@container h-full">
      {/* Não é um <button>: o arraste ignora toques que começam em botões. */}
      <div
        {...acionavelPorTeclado(abrir)}
        onClick={(e) => {
          e.stopPropagation();
          abrir();
        }}
        onPointerDown={onArrastar ? (e) => onArrastar(item, e) : undefined}
        aria-label={`${item.paciente_nome}, ${horario}, ${servico}, ${situacao}. Abrir detalhes`}
        style={{ backgroundColor: desmarcado ? '#f1f5f9' : item.cor || '#fef08a' }}
        className={`flex h-full select-none flex-col overflow-hidden rounded-lg border px-2 py-1 text-slate-900 [-webkit-touch-callout:none] @2xl:hidden ${
          arrastando ? 'opacity-40' : ''
        } ${
          compromisso
            ? 'border-l-4 border-l-slate-700 border-black/15'
            : desmarcado
            ? 'border-dashed border-rose-300 opacity-70'
            : 'border-black/10'
        }`}
      >
        <div className={`flex min-w-0 items-center gap-1 text-[13px] font-bold leading-5 ${desmarcado ? 'line-through' : ''}`}>
          {compromisso && <BellRing size={13} className="shrink-0" />}
          <span className="truncate">{item.paciente_nome}</span>
        </div>
        <div className="flex min-w-0 items-center gap-1 text-[12px] leading-4 text-slate-700">
          {!compromisso && (
            <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full ${COR_STATUS[item.status]}`} />
          )}
          <span className="truncate">
            {horario} · {servico}
          </span>
        </div>
        {/* Só cabe em blocos de mais de meia hora. */}
        {item.duracao_minutos > 30 && (
          <div className="truncate text-[12px] leading-4 text-slate-700">
            {situacao} · {item.prestador}
          </div>
        )}
      </div>

      <div className="hidden h-full @2xl:block">
        <CartaoAgendamento {...props} />
      </div>

      {aberto && <Detalhes {...props} onFechar={() => setAberto(false)} />}
    </div>
  );
}
