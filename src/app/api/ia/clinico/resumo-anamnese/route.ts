import { tratarRotaIA, exigirUuid } from '@/lib/ia/rota';
import { lerPaciente } from '@/lib/ia/repositorio';
import { resumirAnamnese } from '@/lib/ia/servicos';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// Resumo da anamnese do paciente (admin e dentista).
export function POST(request: Request) {
  return tratarRotaIA(request, {
    funcao: 'clinico_resumo_anamnese',
    nivel: 'clinico',
    corpo: (j) => ({ pacienteId: exigirUuid(j.pacienteId, 'pacienteId') }),
    clinicaDe: async (s, c) => (await lerPaciente(s, c.pacienteId))?.clinica_id ?? null,
    executar: (s, c) => resumirAnamnese(s, c.pacienteId),
  });
}
