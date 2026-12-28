// PATCH /api/v1/external/appointments/{id}/status
// status: confirmed | canceled | completed | no_show | scheduled | rescheduled
// "rescheduled" exige new_date e new_start_time: desmarca a consulta e cria outra, ligada a ela.
import { hojeSaoPaulo } from '@/lib/formatar';
import {
  agendamentoParaApi,
  agoraSaoPaulo,
  ErroValidacao,
  exigirData,
  exigirDuracao,
  exigirHora,
  exigirUuid,
  STATUS_ACEITOS,
  STATUS_DA_API,
  textoOpcional,
} from '@/lib/api-externa/basico';
import { corpoJson, erroApi, okApi, opcoesCors, rotaExterna } from '@/lib/api-externa/servidor';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const OPTIONS = opcoesCors;

export const PATCH = rotaExterna<{ id: string }>(async (ctx, req, { id }) => {
  const agId = exigirUuid(id, 'id');
  const b = await corpoJson(req);
  const status = typeof b.status === 'string' ? b.status : '';
  if (!(STATUS_ACEITOS as readonly string[]).includes(status)) {
    throw new ErroValidacao('status', `status inválido. Use um destes: ${STATUS_ACEITOS.join(', ')}.`);
  }
  const motivo = textoOpcional(b.reason, 'reason', 500);

  const atual = await ctx.dados.agendamento(agId);
  if (!atual) {
    return erroApi(404, 'appointment_not_found', 'Agendamento não encontrado nesta clínica.', 'Liste com GET /appointments?patient_id=...');
  }
  ctx.pacienteId = atual.paciente_id;
  if (atual.status === 'DESMARCADO' && status !== 'canceled') {
    return erroApi(409, 'appointment_canceled', 'Este agendamento já foi desmarcado.', 'Para um novo horário, crie outro com POST /appointments.');
  }
  const mapa = await ctx.dados.mapaProfissionais();

  if (status === 'rescheduled') {
    const data = exigirData(b.new_date, 'new_date');
    const hora = exigirHora(b.new_start_time, 'new_start_time');
    const duracao = b.new_duration_minutes !== undefined ? exigirDuracao(b.new_duration_minutes, 'new_duration_minutes') : atual.duracao_min ?? 30;
    const hoje = hojeSaoPaulo();
    if (data < hoje || (data === hoje && hora <= agoraSaoPaulo())) {
      throw new ErroValidacao('new_start_time', 'O novo horário está no passado.');
    }
    let prof = atual.prestador ? { id: mapa.get(atual.prestador) ?? '', nome: atual.prestador } : null;
    if (b.new_professional_id !== undefined) {
      const p = await ctx.dados.profissional(exigirUuid(b.new_professional_id, 'new_professional_id'));
      if (!p) return erroApi(404, 'professional_not_found', 'Profissional não encontrado ou inativo nesta clínica.');
      prof = { id: p.id, nome: p.nome };
    }
    if (!prof?.id) {
      return erroApi(409, 'professional_unknown', 'Este agendamento não tem profissional cadastrado.', 'Informe new_professional_id.');
    }
    const { expediente, livres } = await ctx.dados.livres(prof, data, duracao);
    if (!expediente.length || !ctx.dados.noExpediente(expediente, hora, duracao)) {
      return erroApi(409, 'outside_working_hours', 'Novo horário fora do expediente do profissional.',
        'Ofereça um dos horários em available_slots.', { available_slots: livres.slice(0, 8) });
    }
    const novoId = await ctx.dados.remarcar(agId, {
      data, hora_inicio: hora, duracao_min: duracao, prestador: prof.nome, motivo: motivo ?? 'Remarcado pelo assistente',
    });
    if (!novoId) {
      return erroApi(409, 'slot_unavailable', 'O novo horário já está ocupado.', 'Ofereça um dos horários em available_slots.',
        { available_slots: livres.filter((s) => s !== hora).slice(0, 8) });
    }
    const novo = await ctx.dados.agendamento(novoId);
    const antigo = await ctx.dados.agendamento(agId);
    return okApi({
      appointment: agendamentoParaApi(novo!, mapa),
      previous_appointment: antigo ? agendamentoParaApi(antigo, mapa) : null,
    });
  }

  const extra: Record<string, unknown> = {};
  if (status === 'confirmed') extra.confirmado_em = new Date().toISOString();
  if (status === 'canceled' && motivo) extra.motivo = motivo;
  const ok = await ctx.dados.mudarStatus(agId, STATUS_DA_API[status], extra);
  if (!ok) return erroApi(404, 'appointment_not_found', 'Agendamento não encontrado nesta clínica.');
  const depois = await ctx.dados.agendamento(agId);
  return okApi({ appointment: agendamentoParaApi(depois!, mapa) });
});
