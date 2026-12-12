// Autorização de procedimentos por convênio: regras de cada operadora, prazos
// em dias úteis e status da solicitação.
//
// Cada operadora tem portal e regras próprios (e elas mudam por contrato), então
// o sistema guarda as regras POR CONVÊNIO, editáveis no cadastro. Os padrões
// abaixo são só ponto de partida: prazos máximos da ANS (RN 623/2024) e o
// canal que cada operadora divulga ao credenciado. Confirme no manual do
// credenciado do seu contrato.

import { semAcento } from '@/lib/formatar';

export type CanalAutorizacao = 'PORTAL' | 'TELEFONE' | 'EMAIL' | 'PRESENCIAL' | 'NAO_EXIGE';

export const ROTULO_CANAL: Record<CanalAutorizacao, string> = {
  PORTAL: 'Portal / sistema do credenciado',
  TELEFONE: 'Telefone / central',
  EMAIL: 'E-mail',
  PRESENCIAL: 'Presencial (perícia / auditoria)',
  NAO_EXIGE: 'Não exige autorização',
};

export type StatusAutorizacao =
  | 'A_SOLICITAR'
  | 'AGUARDANDO'
  | 'PERICIA_INICIAL'
  | 'AUTORIZADA'
  | 'NEGADA'
  | 'PERICIA_FINAL'
  | 'CONCLUIDA'
  | 'CANCELADA';

export const ROTULO_STATUS_AUTORIZACAO: Record<StatusAutorizacao, string> = {
  A_SOLICITAR: 'A solicitar',
  AGUARDANDO: 'Aguardando resposta',
  PERICIA_INICIAL: 'Perícia inicial',
  AUTORIZADA: 'Autorizada',
  NEGADA: 'Negada',
  PERICIA_FINAL: 'Perícia final',
  CONCLUIDA: 'Concluída',
  CANCELADA: 'Cancelada',
};

export const COR_STATUS_AUTORIZACAO: Record<StatusAutorizacao, string> = {
  A_SOLICITAR: 'bg-slate-100 text-slate-700',
  AGUARDANDO: 'bg-amber-100 text-amber-800',
  PERICIA_INICIAL: 'bg-violet-100 text-violet-800',
  AUTORIZADA: 'bg-emerald-100 text-emerald-800',
  NEGADA: 'bg-red-100 text-red-800',
  PERICIA_FINAL: 'bg-violet-100 text-violet-800',
  CONCLUIDA: 'bg-sky-100 text-sky-800',
  CANCELADA: 'bg-slate-100 text-slate-500',
};

/** Status em que ainda se espera uma resposta da operadora. */
export const STATUS_EM_ANALISE: readonly StatusAutorizacao[] = ['AGUARDANDO', 'PERICIA_INICIAL', 'PERICIA_FINAL'];

export interface RegrasAutorizacao {
  autorizacao_canal: CanalAutorizacao | null;
  autorizacao_url: string | null;
  autorizacao_prazo_dias_uteis: number | null;
  autorizacao_prazo_complexo_dias_uteis: number | null;
  autorizacao_urgencia_dispensa: boolean;
  autorizacao_urgencia_prazo_dias_uteis: number | null;
  autorizacao_pericia_inicial: boolean;
  autorizacao_pericia_final: boolean;
  autorizacao_documentos: string | null;
  autorizacao_instrucoes: string | null;
}

/**
 * Padrão ANS (RN 623/2024): demais procedimentos até 5 dias úteis; alta
 * complexidade até 10 dias úteis; urgência/emergência com resposta imediata.
 */
export const REGRAS_PADRAO_ANS: RegrasAutorizacao = {
  autorizacao_canal: 'PORTAL',
  autorizacao_url: null,
  autorizacao_prazo_dias_uteis: 5,
  autorizacao_prazo_complexo_dias_uteis: 10,
  autorizacao_urgencia_dispensa: true,
  autorizacao_urgencia_prazo_dias_uteis: 5,
  autorizacao_pericia_inicial: false,
  autorizacao_pericia_final: false,
  autorizacao_documentos:
    'Guia de Tratamento Odontológico (GTO/TISS) com o plano de tratamento; radiografias ou fotos quando a operadora pedir; relatório de justificativa nos casos de maior complexidade.',
  autorizacao_instrucoes: null,
};

/** Orientações que cada operadora divulga ao credenciado (confirme no seu contrato). */
const DICAS_POR_OPERADORA: { contem: string; instrucoes: string }[] = [
  {
    contem: 'sulamerica',
    instrucoes:
      'Solicite e acompanhe as GTOs pelo Portal do Prestador SulAmérica Odonto. Não envie GTO por correio ou e-mail: esses canais não valem para pagamento.',
  },
  {
    contem: 'amil',
    instrucoes:
      'A Amil Dental oferece ao credenciado autorização em tempo real pelo sistema do credenciado: consulte o beneficiário e solicite o tratamento por lá.',
  },
  {
    contem: 'uniodonto',
    instrucoes:
      'Peça a senha no sistema web da sua Uniodonto (SOLICITAR AUTORIZAÇÃO). A senha passa por: aguardando autorização, autorizada, recusada, perícia inicial e perícia final. Beneficiário de outra Uniodonto: escolha a singular de origem (intercâmbio).',
  },
  {
    contem: 'odontoprev',
    instrucoes: 'Use o portal do dentista credenciado da Odontoprev e siga o manual do credenciado do seu contrato.',
  },
  {
    contem: 'bradesco dental',
    instrucoes:
      'A Bradesco Dental é do grupo Odontoprev: use o portal do dentista credenciado e siga o manual do credenciado do seu contrato.',
  },
];

/** Regras sugeridas para um convênio, pelo nome. Sempre revisáveis pela clínica. */
export function regrasSugeridas(nomeConvenio: string): RegrasAutorizacao {
  const n = semAcento(nomeConvenio).trim();
  const dica = DICAS_POR_OPERADORA.find((d) => n.includes(d.contem));
  return { ...REGRAS_PADRAO_ANS, autorizacao_instrucoes: dica?.instrucoes ?? null };
}

// ----------------------------------------------------------------- prazos

// Feriados nacionais fixos. Feriados móveis (Carnaval, Sexta-feira Santa,
// Corpus Christi) e locais não entram: o prazo é uma estimativa.
const FERIADOS_FIXOS = ['01-01', '04-21', '05-01', '09-07', '10-12', '11-02', '11-15', '11-20', '12-25'];

function ehDiaUtil(d: Date): boolean {
  const dow = d.getDay();
  if (dow === 0 || dow === 6) return false;
  const mmdd = `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return !FERIADOS_FIXOS.includes(mmdd);
}

function paraData(iso: string): Date {
  const [a, m, d] = iso.split('-').map(Number);
  return new Date(a, m - 1, d);
}

function paraIso(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Soma dias úteis (sem sábados, domingos e feriados nacionais fixos) a uma data AAAA-MM-DD. */
export function somarDiasUteis(inicioIso: string, dias: number): string {
  const d = paraData(inicioIso);
  let falta = Math.max(0, Math.floor(dias));
  while (falta > 0) {
    d.setDate(d.getDate() + 1);
    if (ehDiaUtil(d)) falta--;
  }
  return paraIso(d);
}

export interface SolicitacaoParaPrazo {
  urgencia: boolean;
  alta_complexidade: boolean;
}

/**
 * Data limite para a operadora responder (ou, em urgência, para enviar o pedido
 * a posteriori), contando da data da solicitação. Retorna null quando o convênio
 * não exige autorização ou não há prazo definido.
 */
export function prazoLimite(
  regras: Pick<
    RegrasAutorizacao,
    | 'autorizacao_canal'
    | 'autorizacao_prazo_dias_uteis'
    | 'autorizacao_prazo_complexo_dias_uteis'
    | 'autorizacao_urgencia_dispensa'
    | 'autorizacao_urgencia_prazo_dias_uteis'
  >,
  solicitacao: SolicitacaoParaPrazo,
  solicitadaEmIso: string
): string | null {
  if (regras.autorizacao_canal === 'NAO_EXIGE') return null;
  let dias: number | null;
  if (solicitacao.urgencia && regras.autorizacao_urgencia_dispensa) {
    dias = regras.autorizacao_urgencia_prazo_dias_uteis;
  } else if (solicitacao.alta_complexidade) {
    dias = regras.autorizacao_prazo_complexo_dias_uteis ?? regras.autorizacao_prazo_dias_uteis;
  } else {
    dias = regras.autorizacao_prazo_dias_uteis;
  }
  if (dias == null) return null;
  return somarDiasUteis(solicitadaEmIso, dias);
}

export type SituacaoPrazo = 'NO_PRAZO' | 'VENCE_HOJE' | 'ATRASADA';

/** Compara o prazo limite com hoje (ambos AAAA-MM-DD). */
export function situacaoDoPrazo(prazoIso: string, hojeIso: string): SituacaoPrazo {
  if (prazoIso < hojeIso) return 'ATRASADA';
  if (prazoIso === hojeIso) return 'VENCE_HOJE';
  return 'NO_PRAZO';
}

export function hojeIso(): string {
  return paraIso(new Date());
}

/** Resumo em uma frase do que o convênio exige, para mostrar na solicitação. */
export function resumoRegras(regras: Partial<RegrasAutorizacao> | null | undefined): string[] {
  if (!regras || !regras.autorizacao_canal) return [];
  const linhas: string[] = [];
  if (regras.autorizacao_canal === 'NAO_EXIGE') return ['Este convênio não exige autorização prévia.'];
  linhas.push(`Canal: ${ROTULO_CANAL[regras.autorizacao_canal]}`);
  if (regras.autorizacao_prazo_dias_uteis != null) {
    let l = `Resposta em até ${regras.autorizacao_prazo_dias_uteis} dias úteis`;
    if (regras.autorizacao_prazo_complexo_dias_uteis != null) {
      l += ` (${regras.autorizacao_prazo_complexo_dias_uteis} para alta complexidade)`;
    }
    linhas.push(l);
  }
  if (regras.autorizacao_urgencia_dispensa) {
    linhas.push(
      regras.autorizacao_urgencia_prazo_dias_uteis != null
        ? `Urgência: atenda sem autorização e envie o pedido em até ${regras.autorizacao_urgencia_prazo_dias_uteis} dias úteis`
        : 'Urgência: atenda sem autorização prévia'
    );
  }
  if (regras.autorizacao_pericia_inicial) linhas.push('Exige perícia inicial');
  if (regras.autorizacao_pericia_final) linhas.push('Exige perícia final');
  return linhas;
}
