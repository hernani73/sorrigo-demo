import { tratarRotaIA, exigirUuid, exigirTexto } from '@/lib/ia/rota';
import { lerPaciente } from '@/lib/ia/repositorio';
import { sugerirEvolucao } from '@/lib/ia/servicos';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// Sugestão de evolução de prontuário a partir de anotações rápidas (admin e dentista).
export function POST(request: Request) {
  return tratarRotaIA(request, {
    funcao: 'clinico_evolucao',
    nivel: 'clinico',
    corpo: (j) => ({
      pacienteId: exigirUuid(j.pacienteId, 'pacienteId'),
      anotacoes: exigirTexto(j.anotacoes, 'anotacoes', 4000, 5),
    }),
    clinicaDe: async (s, c) => (await lerPaciente(s, c.pacienteId))?.clinica_id ?? null,
    executar: (s, c) => sugerirEvolucao(s, c.pacienteId, c.anotacoes),
  });
}
