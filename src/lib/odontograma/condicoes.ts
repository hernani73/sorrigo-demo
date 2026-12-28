// Condições que valem para a boca toda (bruxismo, briquismo...). Ficam no odontograma como registro
// OBSERVADO, valor 0, guardado no dente 11 (como os procedimentos de boca toda), e aparecem como
// etiqueta acima da arcada, não em um dente.

export const PREFIXO_CONDICAO = 'Condição da boca toda: ';

export const CONDICOES_BOCA = [
  { nome: 'Bruxismo', detalhe: 'ranger os dentes' },
  { nome: 'Briquismo', detalhe: 'apertar os dentes' },
  { nome: 'DTM', detalhe: 'disfunção temporomandibular' },
  { nome: 'Respiração bucal', detalhe: 'respira pela boca' },
] as const;

export type CondicaoBoca = (typeof CONDICOES_BOCA)[number];

export function ehCondicaoBoca(procedimento: string): boolean {
  return procedimento.startsWith(PREFIXO_CONDICAO);
}

/** O nome da condição (sem o prefixo), ou null se o registro não for de condição da boca. */
export function nomeDaCondicao(procedimento: string): string | null {
  return ehCondicaoBoca(procedimento) ? procedimento.slice(PREFIXO_CONDICAO.length).trim() : null;
}

export function montarRegistroCondicao(pacienteId: string, condicao: CondicaoBoca) {
  return {
    paciente_id: pacienteId,
    numero_dente: null,
    face: 'Dente Inteiro',
    procedimento: PREFIXO_CONDICAO + condicao.nome,
    status: 'OBSERVADO',
    valor: 0,
  };
}
