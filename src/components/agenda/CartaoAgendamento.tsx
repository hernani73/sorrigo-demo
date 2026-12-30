'use client';

import Link from 'next/link';
import { useState, type PointerEvent, type ReactNode } from 'react';
import { BellRing, Copy, ExternalLink, Mail, MessageCircle, Star, Trash2, User } from 'lucide-react';
import {
  type Agendamento,
  type StatusAgendamento,
  ROTULO_STATUS_AGENDAMENTO,
  horaParaMinutos,
  minutosParaHora,
} from '@/lib/agenda';
import { ImgPrivada } from '@/components/ArquivoPrivado';
import { ModalMensagemIA } from '@/components/ia/ModalMensagemIA';
import { gerarMensagemIA } from '@/lib/ia/cliente';

interface CartaoAgendamentoProps {
  item: Agendamento;
  onWhatsApp: (item: Agendamento) => void;
  onEmail: (item: Agendamento) => void;
  /** Ausente quando a clínica não configurou o link de avaliação no Google. */
  onPedirAvaliacao?: (item: Agendamento) => void;
  onAlterarStatus: (item: Agendamento, status: StatusAgendamento) => void;
  onExcluir: (item: Agendamento) => void;
  /** Alça para arrastar a borda de baixo (quando o agendamento termina nesta linha). */
  alca?: ReactNode;
  /** Começa a arrastar o cartão para outro horário ou dia (mouse, ou toque longo no celular). */
  onArrastar?: (item: Agendamento, e: PointerEvent<HTMLElement>) => void;
  /** Entra no modo "colar cópia": o próximo horário tocado recebe um clone. */
  onDuplicar?: (item: Agendamento) => void;
  /** Este cartão está sendo arrastado agora. */
  arrastando?: boolean;
  /** Preenche a altura do bloco da grade (a duração define o tamanho). */
  preencher?: boolean;
}

function formatarMomento(iso: string): string {
  const d = new Date(iso);
  return `${d.toLocaleDateString('pt-BR')} ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
}

/** Selo colorido da situação de confirmação da consulta. */
function SeloConfirmacao({ item }: { item: Agendamento }) {
  const base = 'text-[12px] font-bold border px-1.5 py-0.5 rounded';
  switch (item.status) {
    case 'CONFIRMADO':
      return (
        <span
          className={`${base} bg-emerald-100 text-emerald-800 border-emerald-300`}
          title={item.confirmado_em ? `Confirmado em ${formatarMomento(item.confirmado_em)}` : undefined}
        >
          ✓ Confirmado{item.confirmado_por === 'PACIENTE' ? ' pelo paciente' : ''}
        </span>
      );
    case 'DESMARCADO':
      return <span className={`${base} bg-rose-100 text-rose-800 border-rose-300`}>✕ Desmarcou</span>;
    case 'ATENDIDO':
      return <span className={`${base} bg-sky-100 text-sky-800 border-sky-300`}>Atendido</span>;
    case 'FALTOU':
      return <span className={`${base} bg-slate-700 text-white border-slate-700`}>Faltou</span>;
    default:
      return item.lembrete_enviado_em ? (
        <span
          className={`${base} bg-amber-100 text-amber-800 border-amber-300`}
          title={`Lembrete enviado em ${formatarMomento(item.lembrete_enviado_em)}`}
        >
          ⏳ Aguardando ({item.lembrete_canal === 'EMAIL' ? 'e-mail' : 'WhatsApp'})
        </span>
      ) : (
        <span className={`${base} bg-white/80 text-slate-600 border-slate-300`}>Sem lembrete</span>
      );
  }
}

/** Cartão de um agendamento no horário em que ele começa. */
export function CartaoAgendamento({
  item,
  onWhatsApp,
  onEmail,
  onPedirAvaliacao,
  onAlterarStatus,
  onExcluir,
  alca,
  onArrastar,
  onDuplicar,
  arrastando,
  preencher,
}: CartaoAgendamentoProps) {
  const [iaAberta, setIaAberta] = useState(false);
  const ehCompromisso = (item.procedimento ?? '').startsWith('COMPROMISSO');
  const desmarcado = item.status === 'DESMARCADO';
  const horaFim = minutosParaHora(
    horaParaMinutos(item.hora_inicio) + (item.duracao_minutos || 30)
  );
  const temTelefone = Boolean(item.pacientes?.telefone?.replace(/\D/g, ''));
  const temEmail = Boolean(item.pacientes?.email?.includes('@'));
  const fotoPaciente = item.pacientes?.foto_url;

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      onPointerDown={onArrastar ? (e) => onArrastar(item, e) : undefined}
      style={{ backgroundColor: desmarcado ? '#f1f5f9' : item.cor || '#fef08a' }}
      className={`relative group/alca rounded-lg px-3 py-2 border flex items-center justify-between gap-2 shadow-2xs [-webkit-touch-callout:none] ${
        onArrastar ? 'cursor-grab' : ''
      } ${arrastando ? 'opacity-40' : ''} ${preencher ? 'h-full overflow-hidden' : ''} ${
        ehCompromisso
          ? 'border-l-4 border-l-slate-700 border-black/15'
          : desmarcado
          ? 'border-dashed border-rose-300 opacity-70'
          : 'border-black/10'
      }`}
    >
      <div className="flex items-center gap-2.5 min-w-0">
        {!ehCompromisso && (
          <div className="w-9 h-9 rounded-full bg-white/80 border border-black/15 overflow-hidden flex items-center justify-center shrink-0">
            {fotoPaciente ? (
              <ImgPrivada
                src={fotoPaciente}
                alt={item.paciente_nome}
                className="w-full h-full object-cover"
              />
            ) : (
              <User size={20} className="text-slate-500" />
            )}
          </div>
        )}

        <div className="text-xs text-slate-900 flex flex-wrap items-center gap-1.5">
          <span className={`font-extrabold ${desmarcado ? 'line-through' : ''}`}>
            {item.hora_inicio.slice(0, 5)} – {horaFim}
          </span>
          {ehCompromisso && <BellRing size={16} className="text-slate-700 shrink-0" />}
          <span className={`font-bold ${desmarcado ? 'line-through' : ''}`}>{item.paciente_nome}</span>
          {!ehCompromisso && item.paciente_id && (
            <Link
              href={`/pacientes/${item.paciente_id}`}
              title="Abrir prontuário e tirar foto do paciente"
              className="inline-flex items-center gap-0.5 text-[12px] font-bold bg-marca-700 text-white px-2 py-0.5 rounded hover:bg-marca-800 transition"
            >
              Ficha <ExternalLink size={13} />
            </Link>
          )}
          {!ehCompromisso && !desmarcado && temTelefone && (
            <button
              type="button"
              onClick={() => onWhatsApp(item)}
              title="Enviar lembrete com link de confirmação via WhatsApp"
              className="inline-flex items-center gap-1 text-[12px] font-bold bg-emerald-600 text-white px-2 py-0.5 rounded hover:bg-emerald-700 transition"
            >
              <MessageCircle size={13} /> WhatsApp
            </button>
          )}
          {!ehCompromisso && !desmarcado && item.paciente_id && (
            <button
              type="button"
              onClick={() => setIaAberta(true)}
              title="Escrever a mensagem de confirmação com IA"
              className="inline-flex items-center gap-1 text-[12px] font-bold bg-violet-600 text-white px-2 py-0.5 rounded hover:bg-violet-700 transition"
            >
              ✨ IA
            </button>
          )}
          {iaAberta && item.paciente_id && (
            <ModalMensagemIA
              titulo="Mensagem de confirmação"
              telefone={item.pacientes?.telefone}
              gerar={(tom) => gerarMensagemIA({ tipo: 'confirmacao', pacienteId: item.paciente_id as string, agendamentoId: item.id, tom })}
              onFechar={() => setIaAberta(false)}
            />
          )}
          {!ehCompromisso && !desmarcado && temEmail && (
            <button
              type="button"
              onClick={() => onEmail(item)}
              title={`Enviar lembrete com link de confirmação para ${item.pacientes?.email}`}
              className="inline-flex items-center gap-1 text-[12px] font-bold bg-sky-600 text-white px-2 py-0.5 rounded hover:bg-sky-700 transition"
            >
              <Mail size={13} /> E-mail
            </button>
          )}
          {!ehCompromisso && item.status === 'ATENDIDO' && temTelefone && onPedirAvaliacao && (
            <button
              type="button"
              onClick={() => onPedirAvaliacao(item)}
              title="Pedir ao paciente uma avaliação no Google via WhatsApp"
              className="inline-flex items-center gap-1 text-[12px] font-bold bg-amber-500 text-white px-2 py-0.5 rounded hover:bg-amber-600 transition"
            >
              <Star size={13} /> Avaliação
            </button>
          )}
          {!ehCompromisso && <SeloConfirmacao item={item} />}
          <span className="text-slate-700">
            | {(item.procedimento ?? '').replace('COMPROMISSO • ', '')} ({item.duracao_minutos} min)
          </span>
          <span className="text-[12px] font-semibold bg-white/70 px-1.5 py-0.5 rounded text-slate-700">
            {item.prestador}
          </span>
        </div>
      </div>

      <div className="flex items-center gap-1 shrink-0">
        {!ehCompromisso && (
          <select
            value={item.status}
            onChange={(e) => onAlterarStatus(item, e.target.value as StatusAgendamento)}
            title="Alterar situação"
            className="text-[12px] font-semibold bg-white/80 border border-black/15 rounded px-1 py-0.5"
          >
            {(Object.keys(ROTULO_STATUS_AGENDAMENTO) as StatusAgendamento[]).map((s) => (
              <option key={s} value={s}>
                {ROTULO_STATUS_AGENDAMENTO[s]}
              </option>
            ))}
          </select>
        )}
        {onDuplicar && (
          <button
            type="button"
            onClick={() => onDuplicar(item)}
            title="Duplicar: escolha o horário da cópia"
            className="p-1.5 text-slate-700 hover:text-marca-700 rounded"
          >
            <Copy size={19} />
          </button>
        )}
        <button
          type="button"
          onClick={() => onExcluir(item)}
          title="Excluir agendamento"
          className="p-1.5 text-slate-700 hover:text-red-700 rounded"
        >
          <Trash2 size={19} />
        </button>
      </div>
      {alca}
    </div>
  );
}
