// GET /api/v1/external/professionals → dentistas ativos da clínica
import { opcoesCors, okApi, rotaExterna } from '@/lib/api-externa/servidor';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const OPTIONS = opcoesCors;

export const GET = rotaExterna(async (ctx) => {
  const lista = await ctx.dados.profissionais();
  const professionals = await Promise.all(
    lista.map(async (p) => ({
      id: p.id,
      name: p.nome,
      full_name: p.nome_completo,
      specialty: p.especialidade,
      has_custom_schedule: await ctx.dados.dataTemExpedienteCadastrado(p.id),
    }))
  );
  return okApi({ count: professionals.length, professionals });
});
