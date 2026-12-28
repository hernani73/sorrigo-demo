// Dados técnicos de um procedimento do odontograma (submenus Endodontia e Implantodontia).
// Ficam na coluna jsonb `detalhes` de odontograma_registros
// (migration supabase/migrations/20261124_detalhes_procedimentos.sql).

import type { OdontogramaRegistro } from '@/types/database';

export const MIGRATION_DETALHES = 'supabase/migrations/20261124_detalhes_procedimentos.sql';

export type TipoDetalhe = 'ENDODONTIA' | 'IMPLANTE';

export interface CanalEndodontia {
  nome: string;
  ref: string;
  cad: string;
  crt: string;
  l_ini: string;
  l_fin: string;
  pat: string;
  obs: string;
}

export interface NotaHistorico {
  em: string; // ISO
  texto: string;
  autor?: string | null;
}

export interface DetalhesEndodontia {
  canais: CanalEndodontia[];
  lima_memoria: string;
  instrumentacao: string;
  irrigadora: string;
  medicacao: string;
  cimento: string;
  observacoes: string;
  historico: NotaHistorico[];
}

export interface DetalhesImplante {
  fabricante: string;
  conexao: string;
  diametro: string;
  comprimento: string;
  especificacoes: string;
}

export interface DetalhesProcedimento {
  endodontia?: DetalhesEndodontia;
  implante?: DetalhesImplante;
  /** Anotações das etapas realizadas (qualquer procedimento; na endodontia usa `endodontia.historico`). */
  etapas?: NotaHistorico[];
}

/** Anotações das etapas de um procedimento, na ordem em que foram gravadas. */
export function etapasDoRegistro(reg: Pick<OdontogramaRegistro, 'procedimento' | 'detalhes'>): NotaHistorico[] {
  const d = reg.detalhes;
  if (!d) return [];
  if (tipoDetalhe(reg.procedimento) === 'ENDODONTIA') return d.endodontia?.historico ?? d.etapas ?? [];
  return d.etapas ?? [];
}

/** Qual submenu o procedimento abre (pelo nome), ou null. */
export function tipoDetalhe(procedimento: string | null | undefined): TipoDetalhe | null {
  const p = (procedimento || '').toLowerCase();
  if (/endod[oô]nt|pulpectomia|tratamento de canal|trat\.? canal/.test(p)) return 'ENDODONTIA';
  if (/implante/.test(p) && !/mini-?\s*implante|protocolo|overdenture|manuten[cç][aã]o/.test(p)) return 'IMPLANTE';
  return null;
}

/** True quando a coluna `detalhes` ainda não existe (migration não rodada). */
export function semColunaDetalhes(reg: OdontogramaRegistro): boolean {
  return !('detalhes' in reg);
}

/** Mensagem clara quando o Supabase recusa a gravação por falta da coluna. */
export function erroDeColunaAusente(mensagem: string): boolean {
  return /detalhes/i.test(mensagem) && /column|schema cache|coluna/i.test(mensagem);
}

// ---------------------------------------------------------------------------
// Endodontia

export const NOMES_CANAIS = [
  'Canal tratado',
  'Canal único',
  'Vestibular',
  'Palatino',
  'Lingual',
  'Mesial',
  'Distal',
  'MV',
  'MV2',
  'DV',
  'ML',
  'DL',
  'Mesiovestibular',
  'Distovestibular',
];

export const OPCOES_LIMA_MEMORIA = [
  '#15', '#20', '#25', '#30', '#35', '#40', '#45', '#50', '#55', '#60', '#70', '#80',
];

export const OPCOES_INSTRUMENTACAO = [
  'Manual (limas K)',
  'Manual (limas Hedström)',
  'Manual (Flexofile)',
  'ProTaper Universal',
  'ProTaper Next',
  'ProTaper Gold',
  'Reciproc',
  'Reciproc Blue',
  'WaveOne Gold',
  'Mtwo',
  'BioRaCe',
  'HyFlex EDM',
  'Logic',
  'X1 Blue',
  'Easy ProDesign',
  'Híbrida (manual + rotatória)',
];

export const OPCOES_IRRIGADORA = [
  'Hipoclorito de sódio 1%',
  'Hipoclorito de sódio 2,5%',
  'Hipoclorito de sódio 5,25%',
  'Clorexidina 2% gel',
  'Clorexidina 2% líquida',
  'EDTA 17%',
  'Soro fisiológico',
];

export const OPCOES_MEDICACAO = [
  'Hidróxido de cálcio (Calen)',
  'Hidróxido de cálcio + PMCC',
  'Ultracal XS',
  'Hidróxido de cálcio + clorexidina',
  'Tricresol formalina',
  'Formocresol',
  'Otosporin',
  'Sem medicação',
];

export const OPCOES_CIMENTO = [
  'AH Plus',
  'Sealer 26',
  'Endofill',
  'Sealapex',
  'Bio-C Sealer',
  'BioRoot RCS',
  'MTA Fillapex',
  'Pulp Canal Sealer',
  'Endomethasone',
];

/**
 * Canais iniciais pela média de cada dente (numeração FDI):
 * - incisivos e caninos (1x a 3x): 1 canal;
 * - pré-molares superiores (14, 15, 24, 25): 2 canais (vestibular e palatino);
 * - pré-molares inferiores (34, 35, 44, 45): 1 canal;
 * - primeiros molares superiores (16, 26): 4 canais (MV, MV2, DV e palatino);
 * - segundos e terceiros molares superiores: 3 canais (MV, DV e palatino);
 * - molares inferiores: 3 canais (MV, ML e distal);
 * - decíduos: anteriores 1, molares 3.
 * É só o ponto de partida: no submenu dá para incluir ou excluir canais.
 */
export function canaisPadraoDoDente(dente: number | null | undefined): string[] {
  if (!dente) return ['Canal tratado'];
  const quadrante = Math.floor(dente / 10);
  const posicao = dente % 10;
  const superior = quadrante === 1 || quadrante === 2 || quadrante === 5 || quadrante === 6;
  const deciduo = quadrante >= 5;

  if (deciduo) {
    if (posicao <= 3) return ['Canal tratado'];
    return superior ? ['MV', 'DV', 'Palatino'] : ['MV', 'ML', 'Distal'];
  }
  if (posicao <= 3) return ['Canal tratado'];
  if (superior) {
    if (posicao === 4 || posicao === 5) return ['Vestibular', 'Palatino'];
    if (posicao === 6) return ['MV', 'MV2', 'DV', 'Palatino'];
    return ['MV', 'DV', 'Palatino'];
  }
  if (posicao <= 5) return ['Canal tratado'];
  return ['MV', 'ML', 'Distal'];
}

/** Número de canais esperado para o dente (pela regra acima). */
export function numeroCanaisDoDente(dente: number | null | undefined): number {
  return canaisPadraoDoDente(dente).length;
}

/**
 * Nome do procedimento endodôntico certo para os dentes, a partir do escolhido:
 * "Tratamento Endodôntico Unirradicular (1 Canal)" vira Birradicular ou
 * Multirradicular conforme o número de canais (o mesmo vale para Retratamento).
 * Devolve null quando o procedimento não é dessa família, quando os dentes têm
 * números de canais diferentes entre si, quando há decíduos, ou quando o catálogo
 * não tem a variante.
 */
export function variantePorCanais(
  procedimento: string,
  dentes: number[],
  catalogo: string[]
): string | null {
  const familia = familiaEndodontica(procedimento);
  if (!familia || dentes.length === 0) return null;
  if (dentes.some((d) => d >= 51)) return null;
  const qtds = new Set(dentes.map(numeroCanaisDoDente));
  if (qtds.size !== 1) return null;
  const qtd = [...qtds][0];
  const raiz = qtd === 1 ? 'unirradicular' : qtd === 2 ? 'birradicular' : 'multirradicular';
  return (
    catalogo.find(
      (item) => familiaEndodontica(item) === familia && item.toLowerCase().includes(raiz)
    ) ?? null
  );
}

/** 'TRATAMENTO' ou 'RETRATAMENTO' para os procedimentos Uni/Bi/Multirradicular; senão null. */
export function familiaEndodontica(procedimento: string): 'TRATAMENTO' | 'RETRATAMENTO' | null {
  const p = procedimento.toLowerCase();
  if (!/(uni|bi|multi)rradicular/.test(p) || !/endod[oô]ntico/.test(p)) return null;
  return p.startsWith('retratamento') ? 'RETRATAMENTO' : 'TRATAMENTO';
}

export function canalVazio(nome = 'Canal tratado'): CanalEndodontia {
  return { nome, ref: '', cad: '', crt: '', l_ini: '', l_fin: '', pat: '', obs: '' };
}

export function endodontiaInicial(reg: OdontogramaRegistro): DetalhesEndodontia {
  const salvo = reg.detalhes?.endodontia;
  return {
    canais: salvo?.canais?.length
      ? salvo.canais.map((c) => ({ ...canalVazio(), ...c }))
      : canaisPadraoDoDente(reg.numero_dente).map((nome) => canalVazio(nome)),
    lima_memoria: salvo?.lima_memoria ?? '',
    instrumentacao: salvo?.instrumentacao ?? '',
    irrigadora: salvo?.irrigadora ?? '',
    medicacao: salvo?.medicacao ?? '',
    cimento: salvo?.cimento ?? '',
    observacoes: salvo?.observacoes ?? '',
    historico: salvo?.historico ?? [],
  };
}

// ---------------------------------------------------------------------------
// Implantodontia

export const FABRICANTES_IMPLANTE = [
  'Neodent',
  'Straumann',
  'Nobel Biocare',
  'SIN Implant System',
  'Conexão Sistemas de Prótese',
  'Implacil De Bortoli',
  'Bionnovation',
  'Titaniumfix',
  'Dentsply Sirona (Ankylos / Astra Tech)',
  'Osstem',
  'MegaGen',
  'Zimmer Biomet',
  'BioHorizons',
  'Singular Implants',
];

export const CONEXOES_IMPLANTE = ['Hexágono externo', 'Hexágono interno', 'Cone Morse'];

export const DIAMETROS_IMPLANTE = ['3.0', '3.3', '3.5', '3.75', '4.0', '4.1', '4.3', '4.5', '5.0', '5.5', '6.0'];
export const COMPRIMENTOS_IMPLANTE = ['6', '7', '8', '8.5', '9', '10', '11', '11.5', '13', '15', '16'];

export function implanteInicial(reg: OdontogramaRegistro): DetalhesImplante {
  const salvo = reg.detalhes?.implante;
  const nome = (reg.procedimento || '').toLowerCase();
  // Sugere a conexão quando o nome do procedimento já diz qual é.
  const conexaoDoNome = nome.includes('cone morse') && !nome.includes('hexágono')
    ? 'Cone Morse'
    : '';
  return {
    fabricante: salvo?.fabricante ?? '',
    conexao: salvo?.conexao ?? conexaoDoNome,
    diametro: salvo?.diametro ?? '',
    comprimento: salvo?.comprimento ?? '',
    especificacoes: salvo?.especificacoes ?? '',
  };
}

/** "Neodent · Cone Morse · 3.5 × 11.5 mm" para mostrar na lista. */
export function resumoImplante(d: DetalhesImplante | undefined): string {
  if (!d) return '';
  const tamanho = d.diametro || d.comprimento
    ? `${d.diametro || '?'} × ${d.comprimento || '?'} mm`
    : '';
  return [d.fabricante, d.conexao, tamanho].filter(Boolean).join(' · ');
}

/** "3 canais · CRT 21,0 / 20,5 / 21,5" para mostrar na lista. */
export function resumoEndodontia(d: DetalhesEndodontia | undefined): string {
  if (!d?.canais?.length) return '';
  const crts = d.canais.map((c) => c.crt).filter(Boolean).map((v) => v.replace('.', ','));
  const qtd = `${d.canais.length} ${d.canais.length === 1 ? 'canal' : 'canais'}`;
  return crts.length ? `${qtd} · CRT ${crts.join(' / ')}` : qtd;
}
