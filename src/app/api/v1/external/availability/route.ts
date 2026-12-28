// GET /api/v1/external/availability?professional_id=&date=YYYY-MM-DD&duration_minutes=30&days=1
// Horários de início livres, já calculados (expediente do dentista − consultas − passado).
import { diaSeguinte, hojeSaoPaulo } from '@/lib/formatar';
import { ErroValidacao, exigirData, exigirDuracao, exigirUuid } from '@/lib/api-externa/basico';
import { erroApi, okApi, opcoesCors, rotaExterna } from '@/lib/api-externa/servidor';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const OPTIONS = opcoesCors;

export const GET = rotaExterna(async (ctx, req) => {
  const q = new URL(req.url).searchParams;
  const profId = exigirUuid(q.get('professional_id'), 'professional_id');
  const inicio = exigirData(q.get('date'), 'date');
  const duracao = exigirDuracao(q.get('duration_minutes'));
  const dias = q.get('days') ? Number(q.get('days')) : 1;
  if (!Number.isInteger(dias) || dias < 1 || dias > 14) {
    throw new ErroValidacao('days', 'days deve ser um inteiro de 1 a 14.', 'Use days=7 para procurar o próximo horário livre da semana.');
  }
  const hoje = hojeSaoPaulo();
  if (inicio < hoje) throw new ErroValidacao('date', `date está no passado. Hoje é ${hoje}.`);

  const prof = await ctx.dados.profissional(profId);
  if (!prof) {
    return erroApi(404, 'professional_not_found', 'Profissional não encontrado ou inativo nesta clínica.', 'Liste os profissionais com GET /professionals.');
  }

  const resultado = [];
  let data = inicio;
  for (let i = 0; i < dias; i++) {
    const { expediente, livres } = await ctx.dados.livres(prof, data, duracao);
    resultado.push({ date: data, working_hours: expediente.map((e) => ({ start: e.inicio, end: e.fim })), available_slots: livres });
    data = diaSeguinte(data);
  }
  return okApi({
    professional_id: prof.id,
    professional_name: prof.nome,
    duration_minutes: duracao,
    timezone: 'America/Sao_Paulo',
    days: resultado,
  });
});
