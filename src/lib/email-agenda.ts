import type { SupabaseClient } from '@supabase/supabase-js';
import { escaparHtml, hojeSaoPaulo } from '@/lib/formatar';
import { normalizarRemetente } from '@/lib/remetente';
import { enviarEmail } from '@/lib/enviar-email';

const MAPA_STATUS: Record<string, string> = {
  AGENDADO: 'Pendente',
  CONFIRMADO: 'Confirmado',
  ATENDIDO: 'Atendido',
  FALTOU: 'Faltou',
  DESMARCADO: 'Desmarcado pelo paciente',
};

// Destinatário configurável na Vercel (AGENDA_EMAIL_DESTINO / AGENDA_NOME_DOUTOR).
// Sem AGENDA_EMAIL_DESTINO o resumo não é enviado: nunca há um endereço padrão,
// para que a agenda (com nomes de pacientes) de uma clínica não vá para outra pessoa.
function destinatario(): { email: string; nome: string } | null {
  const email = process.env.AGENDA_EMAIL_DESTINO?.trim();
  if (!email) return null;
  return { email, nome: process.env.AGENDA_NOME_DOUTOR?.trim() || 'equipe' };
}

/** "2026-11-15" -> "15/11/2026 (Domingo)" */
export function formatarDataAgenda(dataISO: string): string {
  const dataObj = new Date(`${dataISO}T12:00:00`);
  const diaSemana = dataObj.toLocaleDateString('pt-BR', { weekday: 'long', timeZone: 'America/Sao_Paulo' });
  const diaSemanaCap = diaSemana.charAt(0).toUpperCase() + diaSemana.slice(1);
  const [ano, mes, dia] = dataISO.split('-');
  return `${dia}/${mes}/${ano} (${diaSemanaCap})`;
}

/** Data de amanhã (fuso de São Paulo) em AAAA-MM-DD. */
export function dataAmanhaSaoPaulo(): string {
  const d = new Date(`${hojeSaoPaulo()}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

/**
 * Busca os agendamentos do dia e envia o e-mail com a agenda.
 * Chamado só pelo cron diário (/api/resumo-diario): um e-mail por dia com a agenda
 * do dia seguinte. Alterações na agenda durante o dia não disparam e-mail.
 * Se não houver nenhuma marcação ativa (dia vazio ou só desmarcados), não envia.
 * Retorna quantos agendamentos foram listados (0 = nenhum e-mail enviado).
 */
export async function enviarAgendaDoDia(supabase: SupabaseClient, dataISO: string): Promise<number> {
  // O e-mail vai para o responsável da clínica principal: nunca pode listar pacientes de
  // outras clínicas. Sem CLINICA_PRINCIPAL_ID (clínica única) não há o que filtrar.
  const principal = process.env.CLINICA_PRINCIPAL_ID?.trim().toLowerCase();
  let consulta = supabase
    .from('agendamentos')
    .select('hora_inicio, paciente_nome, unidade, status')
    .eq('data', dataISO);
  if (principal) consulta = consulta.eq('clinica_id', principal);
  const { data: agendamentos, error } = await consulta.order('hora_inicio', { ascending: true });

  if (error) throw error;

  const lista = agendamentos ?? [];
  // Sem marcação na agenda, não há e-mail.
  if (!lista.some((ag) => ag.status !== 'DESMARCADO')) return 0;

  const dest = destinatario();
  if (!dest) {
    console.warn('resumo diário: AGENDA_EMAIL_DESTINO não configurado; e-mail não enviado');
    return 0;
  }
  const { email, nome } = dest;
  const nomeHtml = escaparHtml(nome);
  const dataFormatada = formatarDataAgenda(dataISO);

  const linhasTabela = lista
    .map(
      (ag) => `
      <tr>
        <td style="padding: 4px 16px 4px 0; color: #333;">${escaparHtml(String(ag.hora_inicio ?? '').slice(0, 5))}</td>
        <td style="padding: 4px 24px; color: #333;">${escaparHtml(ag.paciente_nome ?? '')}</td>
        <td style="padding: 4px 24px; color: #333;">${escaparHtml(ag.unidade ?? '')}</td>
        <td style="padding: 4px 0 4px 24px; color: #333;">${escaparHtml(MAPA_STATUS[ag.status] || ag.status || '')}</td>
      </tr>
    `
    )
    .join('');

  const introducao = `Boa noite ${nomeHtml},<br/>
         Sua agenda para amanhã, <strong>${dataFormatada}</strong>, possui <strong>${lista.length} agendamento(s)</strong>:`;

  const html = `
    <div style="font-family: Arial, sans-serif; font-size: 13px; color: #444; line-height: 1.5;">
      <div style="font-size: 15px; font-weight: bold; color: #666; border-bottom: 1px solid #ddd; padding-bottom: 8px; margin-bottom: 12px;">
        Agenda de ${nomeHtml} | ${dataFormatada}
      </div>

      <p style="margin: 0 0 14px 0; color: #666;">
        ${introducao}
      </p>

      <div style="font-weight: bold; color: #555; margin-bottom: 6px;">
        ${nomeHtml}
      </div>

      <table style="border-collapse: collapse; text-align: left;">
        <tbody>
          ${linhasTabela}
        </tbody>
      </table>
    </div>
  `;

  // A chave de idempotência garante um único e-mail por data, mesmo que o cron
  // seja executado mais de uma vez (a Vercel pode repetir a chamada).
  const { error: erroEnvio } = await enviarEmail(
    {
      from: normalizarRemetente(process.env.AGENDA_EMAIL_REMETENTE, 'SorriGo <onboarding@resend.dev>'),
      to: email,
      subject: `Agenda de ${nome} | ${dataFormatada}`,
      html,
    },
    { idempotencyKey: `agenda-diaria/${dataISO}` }
  );
  if (erroEnvio) throw erroEnvio;

  return lista.length;
}
