'use client';

import { supabase } from '@/lib/supabase';
import { abrirWhatsApp, urlWhatsApp } from '@/lib/demo';
import {
  type Agendamento,
  type StatusAgendamento,
  formatarTelefoneWhatsApp,
  mensagemAvaliacao,
  mensagemLembrete,
} from '@/lib/agenda';
import { tokenSessao } from '@/lib/gestao';
import { LINK_AVALIACAO_GOOGLE, linkConfirmacao } from '@/lib/publico';
import { avisar, confirmar } from '@/lib/avisos';

/**
 * Ações de um agendamento que não dependem da grade: lembretes (WhatsApp e e-mail),
 * pedido de avaliação, troca de status e cancelamento. `recarregar` roda depois de cada mudança.
 */
export function useAcoesAgendamento(
  recarregar: () => void,
  clinica: { nome: string; principal?: boolean; linkAvaliacao?: string } | null | undefined
) {
  async function enviarLembreteWhatsApp(item: Agendamento) {
    const telBruto = item.pacientes?.telefone;
    if (!telBruto) return;

    const telFormatado = formatarTelefoneWhatsApp(telBruto);
    if (!telFormatado) return;

    // A mensagem leva o link para o paciente confirmar ou desmarcar sozinho.
    // A consulta só vira "Confirmado" quando ele responder pelo link (ou a equipe marcar).
    const link = item.confirmacao_token ? linkConfirmacao(item.confirmacao_token) : null;
    const mensagem = mensagemLembrete(item, link);

    abrirWhatsApp(urlWhatsApp(telFormatado, mensagem));

    const { error } = await supabase
      .from('agendamentos')
      .update({ lembrete_enviado_em: new Date().toISOString(), lembrete_canal: 'WHATSAPP' })
      .eq('id', item.id);
    if (error) return avisar.erro('O WhatsApp abriu, mas não foi possível marcar o lembrete como enviado: ' + error.message);
    recarregar();
  }

  // Link da própria clínica; a clínica principal ainda cai no link configurado no servidor.
  const linkAvaliacao = clinica?.linkAvaliacao || (clinica?.principal ? LINK_AVALIACAO_GOOGLE : '');

  async function pedirAvaliacaoWhatsApp(item: Agendamento) {
    const telFormatado = formatarTelefoneWhatsApp(item.pacientes?.telefone ?? '');
    if (!telFormatado || !clinica || !linkAvaliacao) return;
    const mensagem = mensagemAvaliacao(item, clinica.nome, linkAvaliacao);
    abrirWhatsApp(urlWhatsApp(telFormatado, mensagem));
    // Marca para não pedir duas vezes. Sem a migration 20270108 a coluna não existe: o erro é ignorado.
    await supabase.from('agendamentos').update({ avaliacao_pedida_em: new Date().toISOString() }).eq('id', item.id);
  }

  async function enviarLembreteEmail(item: Agendamento) {
    const token = await tokenSessao();
    if (!token) return;
    const resp = await fetch('/api/lembretes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ agendamentoId: item.id }),
    });
    const corpo = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      avisar.erro('Não foi possível enviar o e-mail: ' + (corpo.erro || resp.statusText));
      return;
    }
    avisar.sucesso(`Lembrete enviado para ${item.pacientes?.email}.`);
    recarregar();
  }

  async function alterarStatus(item: Agendamento, status: StatusAgendamento) {
    const alteracoes: Partial<Agendamento> = { status };
    if (status === 'CONFIRMADO') {
      alteracoes.confirmado_em = new Date().toISOString();
      alteracoes.confirmado_por = 'EQUIPE';
    }
    const { error } = await supabase.from('agendamentos').update(alteracoes).eq('id', item.id);
    if (error) {
      avisar.erro('Erro ao alterar status: ' + error.message);
      return;
    }
    recarregar();
  }

  async function excluirAgendamento(item: Agendamento) {
    const confirmou = await confirmar(
      `Cancelar o agendamento de "${item.paciente_nome}" às ${item.hora_inicio.slice(0, 5)}?`,
      { perigo: true }
    );
    if (!confirmou) return;
    const { error } = await supabase.from('agendamentos').delete().eq('id', item.id);
    if (error) return avisar.erro('Não foi possível cancelar o agendamento: ' + error.message);
    recarregar();
  }

  return {
    onWhatsApp: enviarLembreteWhatsApp,
    onEmail: enviarLembreteEmail,
    // Só aparece com o link de avaliação configurado (em WhatsApp do dia > Pedir avaliação).
    onPedirAvaliacao: linkAvaliacao ? pedirAvaliacaoWhatsApp : undefined,
    linkAvaliacao,
    onAlterarStatus: alterarStatus,
    onExcluir: excluirAgendamento,
  };
}
