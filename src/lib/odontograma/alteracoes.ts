// Alterações de posição e de erupção do dente (migração, extrusão, giroversão...).
// São gravadas como registro OBSERVADO, valor 0, no próprio odontograma (como "dente ausente"),
// com o nome sempre começando por PREFIXO_ALTERACAO. Aparecem como sigla ao lado do número do dente.

export const PREFIXO_ALTERACAO = 'Alteração dental: ';

export const GRUPOS_ALTERACAO = ['Posição', 'Erupção e altura', 'Forma e número', 'Desgaste e estrutura'] as const;
export type GrupoAlteracao = (typeof GRUPOS_ALTERACAO)[number];

export const ALTERACOES_DENTAIS = [
  { grupo: 'Posição', nome: 'Migração mesial', sigla: 'MM' },
  { grupo: 'Posição', nome: 'Migração distal', sigla: 'MD' },
  { grupo: 'Posição', nome: 'Mesioversão', sigla: 'MV' },
  { grupo: 'Posição', nome: 'Distoversão', sigla: 'DV' },
  { grupo: 'Posição', nome: 'Vestibuloversão', sigla: 'VV' },
  { grupo: 'Posição', nome: 'Linguoversão', sigla: 'LV' },
  { grupo: 'Posição', nome: 'Giroversão', sigla: 'GV' },
  { grupo: 'Posição', nome: 'Inclinação mesial', sigla: 'IM' },
  { grupo: 'Posição', nome: 'Inclinação distal', sigla: 'ID' },
  { grupo: 'Posição', nome: 'Transposição', sigla: 'TR' },
  { grupo: 'Posição', nome: 'Diastema', sigla: 'DI' },
  { grupo: 'Erupção e altura', nome: 'Extrusão', sigla: 'EX' },
  { grupo: 'Erupção e altura', nome: 'Intrusão', sigla: 'IN' },
  { grupo: 'Erupção e altura', nome: 'Infraoclusão', sigla: 'IO' },
  { grupo: 'Erupção e altura', nome: 'Erupção ectópica', sigla: 'EE' },
  { grupo: 'Erupção e altura', nome: 'Semi-inclusão', sigla: 'SI' },
  { grupo: 'Erupção e altura', nome: 'Inclusão (impactado)', sigla: 'IP' },
  { grupo: 'Erupção e altura', nome: 'Retenção prolongada do decíduo', sigla: 'RD' },
  { grupo: 'Erupção e altura', nome: 'Anquilose', sigla: 'AQ' },
  { grupo: 'Forma e número', nome: 'Agenesia', sigla: 'AG' },
  { grupo: 'Forma e número', nome: 'Dente supranumerário', sigla: 'SN' },
  { grupo: 'Forma e número', nome: 'Microdontia', sigla: 'MI' },
  { grupo: 'Forma e número', nome: 'Macrodontia', sigla: 'MA' },
  { grupo: 'Forma e número', nome: 'Dente conoide', sigla: 'CO' },
  { grupo: 'Forma e número', nome: 'Geminação', sigla: 'GE' },
  { grupo: 'Forma e número', nome: 'Fusão dental', sigla: 'FU' },
  { grupo: 'Desgaste e estrutura', nome: 'Atrição', sigla: 'AT' },
  { grupo: 'Desgaste e estrutura', nome: 'Abrasão', sigla: 'AB' },
  { grupo: 'Desgaste e estrutura', nome: 'Abfração', sigla: 'AF' },
  { grupo: 'Desgaste e estrutura', nome: 'Erosão', sigla: 'ER' },
  { grupo: 'Desgaste e estrutura', nome: 'Hipoplasia de esmalte', sigla: 'HE' },
  { grupo: 'Desgaste e estrutura', nome: 'Fratura coronária', sigla: 'FC' },
  { grupo: 'Desgaste e estrutura', nome: 'Reabsorção', sigla: 'RB' },
  { grupo: 'Desgaste e estrutura', nome: 'Mobilidade', sigla: 'MO' },
] as const;

export type AlteracaoDental = (typeof ALTERACOES_DENTAIS)[number];

export function ehAlteracao(procedimento: string): boolean {
  return procedimento.startsWith(PREFIXO_ALTERACAO);
}

/** A alteração a que o registro se refere (null se não for de alteração ou o nome for desconhecido). */
export function alteracaoDoRegistro(procedimento: string): AlteracaoDental | null {
  if (!ehAlteracao(procedimento)) return null;
  const nome = procedimento.slice(PREFIXO_ALTERACAO.length).trim();
  return ALTERACOES_DENTAIS.find((a) => a.nome === nome) ?? null;
}

export function montarRegistroAlteracao(pacienteId: string, dente: number, alteracao: AlteracaoDental) {
  return {
    paciente_id: pacienteId,
    numero_dente: dente,
    face: 'Dente Inteiro',
    procedimento: PREFIXO_ALTERACAO + alteracao.nome,
    status: 'OBSERVADO',
    valor: 0,
  };
}
