// Regras do controle de prótese (sem acesso ao banco).

export type StatusProtese = 'A_ENVIAR' | 'NO_LABORATORIO' | 'RECEBIDO' | 'INSTALADO' | 'CANCELADO';

export interface TrabalhoProtese {
  id: string;
  paciente_id: string;
  tipo: string;
  dentes?: string | null;
  cor?: string | null;
  laboratorio?: string | null;
  status: StatusProtese;
  enviado_em?: string | null;
  previsto_para?: string | null;
  instalado_em?: string | null;
  custo?: number | null;
  observacoes?: string | null;
}

export const ETAPAS_PROTESE: { status: Exclude<StatusProtese, 'CANCELADO'>; titulo: string }[] = [
  { status: 'A_ENVIAR', titulo: 'A enviar' },
  { status: 'NO_LABORATORIO', titulo: 'No laboratório' },
  { status: 'RECEBIDO', titulo: 'Na clínica (provar / instalar)' },
  { status: 'INSTALADO', titulo: 'Instalados (30 dias)' },
];

export const TIPOS_PROTESE = [
  'Coroa',
  'Núcleo metálico fundido',
  'Faceta / lente',
  'Inlay / onlay',
  'Prótese fixa (ponte)',
  'Coroa sobre implante',
  'Protocolo sobre implantes',
  'Prótese parcial removível',
  'Prótese total',
  'Placa miorrelaxante',
  'Aparelho / contenção',
];

/** Etapa seguinte (+1) ou anterior (-1); null quando não há. */
export function etapaVizinha(status: StatusProtese, passo: 1 | -1): StatusProtese | null {
  const i = ETAPAS_PROTESE.findIndex((e) => e.status === status);
  return i < 0 ? null : (ETAPAS_PROTESE[i + passo]?.status ?? null);
}

/** Campos que mudam junto com a etapa (datas de envio e instalação). */
export function mudancaDeEtapa(
  trabalho: Pick<TrabalhoProtese, 'enviado_em'>,
  status: StatusProtese,
  hoje: string
): Partial<TrabalhoProtese> {
  return {
    status,
    enviado_em: status === 'A_ENVIAR' ? null : (trabalho.enviado_em ?? hoje),
    instalado_em: status === 'INSTALADO' ? hoje : null,
  };
}

export type AlertaProtese = 'atrasado' | 'consulta_antes' | null;

/**
 * `atrasado`: o laboratório passou do prazo.
 * `consulta_antes`: o paciente tem consulta antes de o trabalho chegar.
 */
export function alertaProtese(
  trabalho: Pick<TrabalhoProtese, 'status' | 'previsto_para'>,
  hoje: string,
  consultaEm?: string
): AlertaProtese {
  if (trabalho.status !== 'A_ENVIAR' && trabalho.status !== 'NO_LABORATORIO') return null;
  if (!trabalho.previsto_para) return null;
  if (trabalho.previsto_para < hoje) return 'atrasado';
  return consultaEm && consultaEm < trabalho.previsto_para ? 'consulta_antes' : null;
}
