import { tratarRotaIA, exigirUuid, ErroValidacao } from '@/lib/ia/rota';
import { ehTom, explicarOrcamento, type Tom } from '@/lib/ia/servicos';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// Explicação humanizada de um orçamento para o paciente (admin, dentista e recepção). Só gera o texto.
export function POST(request: Request) {
  return tratarRotaIA(request, {
    funcao: 'recepcao_orcamento',
    nivel: 'equipe',
    corpo: (j) => {
      const tom: Tom = j.tom === undefined ? 'acolhedor' : ehTom(j.tom) ? j.tom : (() => { throw new ErroValidacao('tom inválido'); })();
      return { orcamentoId: exigirUuid(j.orcamentoId, 'orcamentoId'), tom };
    },
    clinicaDe: async (s, c) => {
      const { data } = await s.from('orcamentos').select('clinica_id').eq('id', c.orcamentoId).maybeSingle();
      return (data?.clinica_id as string | undefined) ?? null;
    },
    executar: (s, c) => explicarOrcamento(s, c.orcamentoId, c.tom),
  });
}
