import { tratarRotaIA, exigirUuid, exigirTexto, ErroValidacao } from '@/lib/ia/rota';
import { lerPaciente } from '@/lib/ia/repositorio';
import { alertarContraindicacoes } from '@/lib/ia/servicos';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// Alertas de alergia, contraindicação e interação para os medicamentos que o dentista pensa em usar (admin e dentista).
export function POST(request: Request) {
  return tratarRotaIA(request, {
    funcao: 'clinico_alertas',
    nivel: 'clinico',
    corpo: (j) => {
      if (!Array.isArray(j.medicamentos) || j.medicamentos.length < 1 || j.medicamentos.length > 15) {
        throw new ErroValidacao('medicamentos deve ter de 1 a 15 itens');
      }
      return {
        pacienteId: exigirUuid(j.pacienteId, 'pacienteId'),
        medicamentos: j.medicamentos.map((m: unknown) => exigirTexto(m, 'medicamento', 120)),
      };
    },
    clinicaDe: async (s, c) => (await lerPaciente(s, c.pacienteId))?.clinica_id ?? null,
    executar: (s, c) => alertarContraindicacoes(s, c.pacienteId, c.medicamentos),
  });
}
