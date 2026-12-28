import { tratarRotaIA, exigirUuid, ErroValidacao } from '@/lib/ia/rota';
import { lerPaciente } from '@/lib/ia/repositorio';
import { ehTom, gerarMensagem, type Tom } from '@/lib/ia/servicos';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// Mensagem de confirmação de consulta ou de retorno semestral (admin, dentista e recepção).
// Só gera o texto; a recepção revisa e envia pelo WhatsApp.
export function POST(request: Request) {
  return tratarRotaIA(request, {
    funcao: 'recepcao_mensagem',
    nivel: 'equipe',
    corpo: (j) => {
      if (j.tipo !== 'confirmacao' && j.tipo !== 'retorno') throw new ErroValidacao("tipo deve ser 'confirmacao' ou 'retorno'");
      const tom: Tom = j.tom === undefined ? 'acolhedor' : ehTom(j.tom) ? j.tom : (() => { throw new ErroValidacao('tom inválido'); })();
      return {
        tipo: j.tipo as 'confirmacao' | 'retorno',
        pacienteId: exigirUuid(j.pacienteId, 'pacienteId'),
        agendamentoId: j.tipo === 'confirmacao' ? exigirUuid(j.agendamentoId, 'agendamentoId') : undefined,
        tom,
      };
    },
    clinicaDe: async (s, c) => (await lerPaciente(s, c.pacienteId))?.clinica_id ?? null,
    executar: (s, c) => gerarMensagem(s, c),
  });
}
