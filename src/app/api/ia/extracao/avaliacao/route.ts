import { tratarRotaIA, exigirUuid, exigirTexto } from '@/lib/ia/rota';
import { lerPaciente } from '@/lib/ia/repositorio';
import { extrairAvaliacao } from '@/lib/ia/servicos';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// Texto livre de avaliação inicial -> JSON padronizado (admin e dentista).
// Com pacienteId, o nome e os sobrenomes dele também são mascarados e a clínica vem do cadastro;
// sem pacienteId (paciente ainda não cadastrado), informe clinicaId.
export function POST(request: Request) {
  return tratarRotaIA(request, {
    funcao: 'extracao_avaliacao',
    nivel: 'clinico',
    corpo: (j) => ({
      texto: exigirTexto(j.texto, 'texto', 8000, 10),
      pacienteId: j.pacienteId === undefined ? null : exigirUuid(j.pacienteId, 'pacienteId'),
      clinicaId: j.clinicaId === undefined ? null : exigirUuid(j.clinicaId, 'clinicaId'),
    }),
    clinicaDe: async (s, c) => {
      if (c.pacienteId) return (await lerPaciente(s, c.pacienteId))?.clinica_id ?? null;
      return c.clinicaId;
    },
    executar: async (s, c) => {
      const p = c.pacienteId ? await lerPaciente(s, c.pacienteId) : null;
      return extrairAvaliacao(c.texto, p ? [p.nome, p.responsavel_nome ?? ''] : []);
    },
  });
}
