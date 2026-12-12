import { PAPEIS, type Papel } from './papeis';

// Regras do painel do desenvolvedor (/desenvolvedor): validação das ações sobre uma
// clínica e os números do topo. Vale para qualquer clínica, atual ou futura:
// nada aqui depende de id ou nome de clínica específica.

export const STATUS_CLINICA = ['trial', 'ativa', 'atrasada', 'suspensa', 'cancelada'] as const;
export const PLANOS_CLINICA = ['essencial', 'consultorio', 'sistema_site'] as const;
export { PAPEIS };

export type StatusClinica = (typeof STATUS_CLINICA)[number];
export type PlanoClinica = (typeof PLANOS_CLINICA)[number];

export const ROTULO_STATUS: Record<string, string> = {
  trial: 'Em teste',
  ativa: 'Ativa',
  atrasada: 'Pagamento atrasado',
  suspensa: 'Suspensa',
  cancelada: 'Cancelada',
};

export const ROTULO_PLANO: Record<string, string> = {
  essencial: 'Essencial',
  consultorio: 'Consultório',
  sistema_site: 'Sistema + site',
};

/** Clínica principal (dados legados): nunca pode ser excluída. */
export const SLUG_PROTEGIDO = 'hgsodonto';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_DIAS_TESTE = 365;
const DIA = 24 * 60 * 60 * 1000;

export type AcaoClinica =
  | { acao: 'nome'; nome: string }
  | { acao: 'plano'; plano: PlanoClinica }
  | { acao: 'status'; status: StatusClinica }
  | { acao: 'teste'; dias: number }
  | { acao: 'membro'; userId: string; ativo?: boolean; papel?: Papel };

function inclui<T extends string>(lista: readonly T[], valor: unknown): valor is T {
  return typeof valor === 'string' && (lista as readonly string[]).includes(valor);
}

export function idValido(id: string): boolean {
  return UUID.test(id);
}

/** Confere o corpo de um PATCH em /api/desenvolvedor/clinicas/[id]. */
export function validarAcao(corpo: unknown): { ok: AcaoClinica } | { erro: string } {
  if (!corpo || typeof corpo !== 'object') return { erro: 'corpo inválido' };
  const c = corpo as Record<string, unknown>;
  switch (c.acao) {
    case 'nome': {
      const nome = typeof c.nome === 'string' ? c.nome.trim() : '';
      if (nome.length < 2 || nome.length > 120) return { erro: 'o nome precisa ter de 2 a 120 caracteres' };
      return { ok: { acao: 'nome', nome } };
    }
    case 'plano':
      if (!inclui(PLANOS_CLINICA, c.plano)) return { erro: 'plano inválido' };
      return { ok: { acao: 'plano', plano: c.plano } };
    case 'status':
      if (!inclui(STATUS_CLINICA, c.status)) return { erro: 'situação inválida' };
      return { ok: { acao: 'status', status: c.status } };
    case 'teste': {
      const dias = Number(c.dias);
      if (!Number.isInteger(dias) || dias < 1 || dias > MAX_DIAS_TESTE) {
        return { erro: `informe de 1 a ${MAX_DIAS_TESTE} dias` };
      }
      return { ok: { acao: 'teste', dias } };
    }
    case 'membro': {
      if (typeof c.userId !== 'string' || !UUID.test(c.userId)) return { erro: 'usuário inválido' };
      const acao: AcaoClinica = { acao: 'membro', userId: c.userId.toLowerCase() };
      if (c.ativo !== undefined) {
        if (typeof c.ativo !== 'boolean') return { erro: 'ativo precisa ser verdadeiro ou falso' };
        acao.ativo = c.ativo;
      }
      if (c.papel !== undefined) {
        if (!inclui(PAPEIS, c.papel)) return { erro: 'papel inválido' };
        acao.papel = c.papel;
      }
      if (acao.ativo === undefined && acao.papel === undefined) return { erro: 'nada para alterar' };
      return { ok: acao };
    }
    default:
      return { erro: 'ação desconhecida' };
  }
}

/** Novo fim do teste: soma os dias a partir de hoje ou do fim atual, o que for depois. */
export function novoFimDoTeste(fimAtual: string | null, dias: number, agora = new Date()): Date {
  const atual = fimAtual ? new Date(fimAtual) : null;
  const base = atual && atual > agora ? atual : agora;
  return new Date(base.getTime() + dias * DIA);
}

/** Motivo que impede a exclusão, ou null. Mesmas regras da função excluir_clinica do banco. */
export function bloqueioExclusao(
  clinica: { slug: string; status: string },
  ultimoBackup: string | null,
  agora = new Date()
): string | null {
  if (clinica.slug === SLUG_PROTEGIDO) return 'A clínica principal não pode ser excluída.';
  if (clinica.status !== 'cancelada' && clinica.status !== 'suspensa') {
    return 'Mude a situação para Cancelada ou Suspensa antes de excluir.';
  }
  if (!ultimoBackup || agora.getTime() - new Date(ultimoBackup).getTime() > DIA) {
    return 'Baixe um backup da clínica antes (exigido nas últimas 24 horas).';
  }
  return null;
}

export interface ClinicaResumo {
  status: string;
  plano: string;
  trial_ends_at: string | null;
  tem_assinatura?: boolean;
}

/** Números do topo. Pagante = ativa COM assinatura no Mercado Pago (a clínica do
 *  desenvolvedor é ativa sem assinatura e não conta). Receita = soma dos planos dos pagantes. */
export function totais(clinicas: ClinicaResumo[], precos: Record<string, number>, agora = new Date()) {
  const porStatus: Record<string, number> = {};
  let receitaMensal = 0;
  let pagantes = 0;
  let testesVencendo = 0;
  for (const c of clinicas) {
    porStatus[c.status] = (porStatus[c.status] ?? 0) + 1;
    if (c.status === 'ativa' && c.tem_assinatura) {
      pagantes++;
      receitaMensal += precos[c.plano] ?? 0;
    }
    if (c.status === 'trial' && c.trial_ends_at) {
      const faltam = new Date(c.trial_ends_at).getTime() - agora.getTime();
      if (faltam >= 0 && faltam <= 3 * DIA) testesVencendo++;
    }
  }
  return { total: clinicas.length, porStatus, pagantes, receitaMensal, testesVencendo };
}
