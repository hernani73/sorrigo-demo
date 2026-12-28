// GET  /api/v1/external/appointments?patient_id=&professional_id=&start_date=&end_date=
// POST /api/v1/external/appointments → marca consulta (409 se o horário não estiver livre)
import { hojeSaoPaulo, diasAte } from '@/lib/formatar';
import {
  agendamentoParaApi,
  agoraSaoPaulo,
  ErroValidacao,
  exigirData,
  exigirDuracao,
  exigirHora,
  exigirUuid,
  textoOpcional,
} from '@/lib/api-externa/basico';
import { corpoJson, erroApi, okApi, opcoesCors, rotaExterna } from '@/lib/api-externa/servidor';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const OPTIONS = opcoesCors;

export const GET = rotaExterna(async (ctx, req) => {
  const q = new URL(req.url).searchParams;
  const pacienteId = q.get('patient_id') ? exigirUuid(q.get('patient_id'), 'patient_id') : undefined;
  const profId = q.get('professional_id') ? exigirUuid(q.get('professional_id'), 'professional_id') : undefined;
  const de = q.get('start_date') ? exigirData(q.get('start_date'), 'start_date') : hojeSaoPaulo();
  const ate = q.get('end_date') ? exigirData(q.get('end_date'), 'end_date') : null;
  const fim = ate ?? new Date(Date.parse(`${de}T12:00:00Z`) + 30 * 86400000).toISOString().slice(0, 10);
  if (fim < de) throw new ErroValidacao('end_date', 'end_date não pode ser antes de start_date.');
  if (diasAte(fim, de) > 92) throw new ErroValidacao('end_date', 'O período máximo é de 92 dias.');

  let prestador: string | undefined;
  if (profId) {
    const prof = await ctx.dados.profissional(profId);
    if (!prof) return erroApi(404, 'professional_not_found', 'Profissional não encontrado nesta clínica.');
    prestador = prof.nome;
  }
  if (pacienteId) ctx.pacienteId = pacienteId;
  const lista = await ctx.dados.agendamentos({ pacienteId, prestador, de, ate: fim });
  const mapa = await ctx.dados.mapaProfissionais();
  return okApi({ start_date: de, end_date: fim, count: lista.length, appointments: lista.map((a) => agendamentoParaApi(a, mapa)) });
});

export const POST = rotaExterna(async (ctx, req) => {
  const b = await corpoJson(req);
  const pacienteId = exigirUuid(b.patient_id, 'patient_id');
  const profId = exigirUuid(b.professional_id, 'professional_id');
  const data = exigirData(b.date, 'date');
  const hora = exigirHora(b.start_time, 'start_time');
  const duracao = exigirDuracao(b.duration_minutes);
  const procedimento = textoOpcional(b.procedure, 'procedure', 120) ?? 'Avaliação / Consulta';
  const obs = textoOpcional(b.notes, 'notes', 500);

  const hoje = hojeSaoPaulo();
  if (data < hoje || (data === hoje && hora <= agoraSaoPaulo())) {
    throw new ErroValidacao('start_time', 'Não é possível marcar no passado.', `Agora são ${agoraSaoPaulo()} de ${hoje} (horário de Brasília).`);
  }

  const paciente = await ctx.dados.pacientePorId(pacienteId);
  if (!paciente) return erroApi(404, 'patient_not_found', 'Paciente não encontrado nesta clínica.', 'Busque ou cadastre o paciente em /patients.');
  if (paciente.arquivado_em) return erroApi(409, 'patient_archived', 'Paciente arquivado: não pode receber agendamentos.', 'Peça à clínica para reativar o cadastro.');
  ctx.pacienteId = paciente.id;

  const prof = await ctx.dados.profissional(profId);
  if (!prof) return erroApi(404, 'professional_not_found', 'Profissional não encontrado ou inativo nesta clínica.', 'Liste com GET /professionals.');

  const { expediente, livres } = await ctx.dados.livres(prof, data, duracao);
  const sugestoes = livres.slice(0, 8);
  if (expediente.length === 0) {
    return erroApi(409, 'professional_unavailable', `${prof.nome} não atende nesse dia.`,
      'Consulte GET /availability com days=7 para achar o próximo dia de atendimento.');
  }
  if (!ctx.dados.noExpediente(expediente, hora, duracao)) {
    return erroApi(409, 'outside_working_hours', 'Horário fora do expediente do profissional.',
      'Ofereça um dos horários em available_slots.', { available_slots: sugestoes });
  }

  const id = await ctx.dados.reservar({
    paciente_id: paciente.id,
    paciente_nome: paciente.nome,
    fone_1: paciente.telefone,
    data,
    hora_inicio: hora,
    duracao_min: duracao,
    procedimento,
    prestador: prof.nome,
    cor: prof.cor,
    unidade: await ctx.dados.unidadePadrao(),
    observacoes: obs,
  });
  if (!id) {
    return erroApi(409, 'slot_unavailable', 'Esse horário já está ocupado.',
      'Ofereça ao paciente um dos horários em available_slots e tente de novo.', { available_slots: sugestoes.filter((s) => s !== hora) });
  }
  const criado = await ctx.dados.agendamento(id);
  return okApi({ appointment: agendamentoParaApi(criado!, new Map([[prof.nome, prof.id]])) }, 201);
});
