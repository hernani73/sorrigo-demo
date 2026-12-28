// Regras puras do odontograma: o que cada procedimento desenha no dente, pontes e próteses.
import type { OdontogramaRegistro } from '@/types/database';
import { ARCADAS_EM_ORDEM, SEXTANTES, arcadaDoDente } from '@/lib/odontograma/dentes';

export type StatusClinico = 'OBSERVADO' | 'PLANEJADO' | 'REALIZADO';

export const TODAS_FACES = Array.of('Oclusal', 'Vestibular', 'Lingual', 'Mesial', 'Distal');

// Procedimentos que são feitos por face (não podem ser lançados como "Dente Inteiro").
// Ajuste os termos conforme os nomes do seu catálogo.
export const PALAVRAS_PROCEDIMENTO_POR_FACE = [
  'restauração',
  'selante',
  'ionômero',
  'amálgama',
  'cárie',
  'lesão cariosa',
  'inlay',
  'onlay',
  'overlay',
  'curativo',
  'faceta em resina',
  'recontorno',
  'abfração',
  'lesão cervical',
];

export const PRIORIDADE_STATUS: Record<StatusClinico, number> = { OBSERVADO: 1, PLANEJADO: 2, REALIZADO: 3 };

// Prótese fixa / ponte (não inclui prótese removível nem remoção).
export function ehPonte(nomeProcedimento: string) {
  const nome = nomeProcedimento.toLowerCase();
  if (nome.includes('removível') || nome.includes('remoção')) return false;
  return nome.includes('prótese parcial fixa') || nome.includes('ponte') || nome.includes('prótese fixa');
}

/**
 * Dentes cobertos por um procedimento de vários dentes:
 * "[Região 16-14]" (importados) ou "(Grupo: Dentes 14, 15, 16)" (lançados no odontograma).
 * Retorna os dentes contínuos entre o primeiro e o último, na ordem da arcada.
 */
export function dentesDaRegiao(texto: string, denteDoRegistro: number | null): number[] {
  if (/\[Arcada\s+Superior\]/i.test(texto)) return ARCADAS_EM_ORDEM[0];
  if (/\[Arcada\s+Inferior\]/i.test(texto)) return ARCADAS_EM_ORDEM[1];
  const sextantes = texto.match(/\[Região\s+(s\d(?:\s*,\s*s\d)*)\]/i);
  if (sextantes) {
    return sextantes[1]
      .split(',')
      .flatMap((sx) => SEXTANTES[sx.trim().toLowerCase()] ?? []);
  }

  let extremos: number[] = [];
  const regiao = texto.match(/\[Região\s+(\d{2})\s*-\s*(\d{2})\]/i);
  const grupo = texto.match(/\(Grupo:\s*Dentes\s+([\d,\s]+)\)/i);
  if (regiao) extremos = [Number(regiao[1]), Number(regiao[2])];
  else if (grupo) extremos = grupo[1].split(',').map((n) => Number(n.trim())).filter(Boolean);
  const unico = denteDoRegistro == null ? [] : [denteDoRegistro];
  if (extremos.length < 2) return unico;

  const arcada = ARCADAS_EM_ORDEM.find((a) => extremos.every((d) => a.includes(d)));
  if (!arcada) return unico;
  const posicoes = extremos.map((d) => arcada.indexOf(d));
  return arcada.slice(Math.min(...posicoes), Math.max(...posicoes) + 1);
}

/** Dentes listados num lançamento em grupo ("(Grupo: Dentes 14, 15, 16)"), ou null. */
export function dentesDoGrupo(texto: string): number[] | null {
  const grupo = texto.match(/\(Grupo:\s*Dentes\s+([\d,\s]+)\)/i);
  if (!grupo) return null;
  const dentes = grupo[1].split(',').map((n) => Number(n.trim())).filter(Boolean);
  return dentes.length ? dentes : null;
}

export interface PonteNoDente {
  status: StatusClinico;
  pontes: Set<string>;
}

/**
 * Coroa lançada só para este dente sobre o seu próprio implante
 * (ex.: "Coroa total metalo cerâmica sobre implante"): é uma peça independente.
 */
export function ehCoroaIndividualSobreImplante(r: OdontogramaRegistro) {
  return (
    casa(r.procedimento, MARCAS.coroa) &&
    r.procedimento.toLowerCase().includes('implante') &&
    !ehPonte(r.procedimento) &&
    dentesDaRegiao(r.procedimento, r.numero_dente).length === 1
  );
}

/** Para cada dente que faz parte de uma ponte: o status (para a cor) e quais pontes. */
export function mapearPontes(registros: OdontogramaRegistro[]): Map<number, PonteNoDente> {
  const mapa = new Map<number, PonteNoDente>();
  const vistas = new Set<string>();
  // Dentes com coroa individual sobre implante não entram em ponte: cada coroa é
  // independente e não deve aparecer unida às vizinhas.
  const coroasIndependentes = new Set(
    registros.filter(ehCoroaIndividualSobreImplante).map((r) => r.numero_dente)
  );
  for (const r of registros) {
    if (!ehPonte(r.procedimento)) continue;
    const dentes = dentesDaRegiao(r.procedimento, r.numero_dente);
    if (dentes.length < 2) continue;
    // No formato "Grupo" cada dente tem um registro igual: conta a ponte uma vez só.
    const chave = `${r.procedimento}|${r.status}|${dentes.join(',')}`;
    if (vistas.has(chave)) continue;
    vistas.add(chave);
    const statusReg = (r.status || 'PLANEJADO') as StatusClinico;
    for (const d of dentes) {
      if (coroasIndependentes.has(d)) continue;
      const atual = mapa.get(d) ?? { status: statusReg, pontes: new Set<string>() };
      if (PRIORIDADE_STATUS[statusReg] > PRIORIDADE_STATUS[atual.status]) atual.status = statusReg;
      atual.pontes.add(chave);
      mapa.set(d, atual);
    }
  }
  return mapa;
}

export interface ProteseNoDente extends PonteNoDente {
  tipo: 'TOTAL' | 'PARCIAL';
  /** Prótese total já realizada: os dentes naturais dão lugar aos da prótese. */
  totalRealizada: boolean;
}

/** Prótese total / protocolo / overdenture e prótese parcial removível, por dente. */
export function mapearProteses(registros: OdontogramaRegistro[]): Map<number, ProteseNoDente> {
  const mapa = new Map<number, ProteseNoDente>();
  // Dentes com implante não fazem parte da prótese parcial removível da arcada.
  const comImplante = new Set(
    registros.filter((r) => ehImplante(r.procedimento)).map((r) => r.numero_dente)
  );
  for (const r of registros) {
    const total = casa(r.procedimento, PROTESE_TOTAL);
    if (!total && !casa(r.procedimento, PROTESE_PARCIAL_REMOVIVEL)) continue;

    // A parcial removível repõe só os dentes escolhidos: num grupo (ex.: 14, 15, 16, 24, 25)
    // os dentes naturais do meio não fazem parte dela, ao contrário de uma ponte.
    let dentes = (!total && dentesDoGrupo(r.procedimento)) || dentesDaRegiao(r.procedimento, r.numero_dente);
    // Prótese total sem região: a arcada inteira do dente em que foi lançada.
    if (total && dentes.length < 2 && r.numero_dente != null) dentes = arcadaDoDente(r.numero_dente);
    if (!total) dentes = dentes.filter((d) => !comImplante.has(d));

    const chave = `${r.id}`;
    const statusReg = (r.status || 'PLANEJADO') as StatusClinico;
    for (const d of dentes) {
      const atual: ProteseNoDente = mapa.get(d) ?? {
        status: statusReg,
        pontes: new Set<string>(),
        tipo: total ? 'TOTAL' : 'PARCIAL',
        totalRealizada: false,
      };
      if (PRIORIDADE_STATUS[statusReg] > PRIORIDADE_STATUS[atual.status]) atual.status = statusReg;
      if (total) atual.tipo = 'TOTAL';
      if (total && statusReg === 'REALIZADO') atual.totalRealizada = true;
      atual.pontes.add(chave);
      mapa.set(d, atual);
    }
  }
  return mapa;
}

/** true se os dois dentes fazem parte da mesma ponte. */
export function mesmaPonte(a?: PonteNoDente, b?: PonteNoDente) {
  if (!a || !b) return false;
  return [...a.pontes].some((p) => b.pontes.has(p));
}

export function ehExtracao(nomeProcedimento: string) {
  const nome = nomeProcedimento.toLowerCase();
  return nome.includes('extração') || nome.includes('exodontia');
}

// Implante (ou coroa sobre implante); não conta remoção, mini-implante ortodôntico
// nem próteses de arcada inteira (protocolo/overdenture) e manutenções.
export function ehImplante(nomeProcedimento: string) {
  const nome = nomeProcedimento.toLowerCase();
  return (
    nome.includes('implante') &&
    !['mini-implante', 'remoção de implante', 'protocolo', 'overdenture', 'manutenção'].some((p) =>
      nome.includes(p)
    )
  );
}

export type Palavras = { incluir: string[]; excluir?: string[] };

export function casa(nomeProcedimento: string, { incluir, excluir = [] }: Palavras) {
  const nome = nomeProcedimento.toLowerCase();
  return incluir.some((p) => nome.includes(p)) && !excluir.some((e) => nome.includes(e));
}

// Procedimentos desenhados no dente, por tipo de marca.
export const MARCAS = {
  canal: { incluir: ['endodôntico', 'pulpectomia', 'apicectomia', 'retratamento'] },
  pino: { incluir: ['pino', 'núcleo'], excluir: ['remoção'] },
  coroa: {
    incluir: ['coroa', 'prótese', 'ponte'],
    excluir: [
      'removível', 'prótese total', 'dentadura', 'protocolo', 'overdenture', 'aumento de coroa',
      'conserto', 'reembasamento', 'manutenção', 'ajuste', 'remoção de trabalho',
    ],
  },
  // Restauração indireta: inlay (só a caixa oclusal) ou onlay/overlay (recobre cúspide).
  indireta: { incluir: ['inlay', 'onlay', 'overlay'] },
  faceta: { incluir: ['faceta', 'lente de contato'] },
  ortodontia: {
    incluir: ['aparelho', 'ortodôntic', 'alinhador', 'contenção', 'hawley', 'mini-implante', 'splintagem', 'imobilização'],
  },
  clareamento: { incluir: ['clareamento'] },
  gengiva: {
    incluir: ['raspagem', 'curetagem', 'gengivectomia', 'gengivoplastia', 'aumento de coroa', 'frenectomia', 'frenulectomia', 'manutenção periodontal'],
  },
  enxertoGengival: { incluir: ['enxerto gengival', 'enxerto conjuntivo', 'conjuntivo subepitelial', 'recobrimento radicular'] },
  enxertoOsseo: {
    incluir: ['enxerto ósseo', 'enxerto com osso', 'osso liofilizado', 'osso autógeno', 'biomaterial', 'seio maxilar', 'sinus lift', 'alveoloplastia', 'regularização de rebordo'],
  },
  polpa: { incluir: ['capeamento', 'pulpotomia', 'curativo de demora'] },
  apice: { incluir: ['apicectomia', 'paraendodôntica', 'amputação radicular', 'abscesso', 'biópsia', 'cisto', 'perfuração radicular'] },
  componente: { incluir: ['cicatrizador', 'reabertura', 'intermediário protético', 'pilar', 'munhão', 'componente protético'] },
  // Desenhadas nas faces da vista oclusal.
  restauracao: {
    incluir: ['restauração', 'selante', 'ionômero', 'resina', 'amálgama', 'preenchimento', 'fechamento de diastema', 'polimento e acabamento'],
  },
} satisfies Record<string, Palavras>;

export type Marca = keyof typeof MARCAS;

export const PROTESE_TOTAL: Palavras = {
  incluir: ['prótese total', 'dentadura', 'protocolo', 'overdenture'],
  excluir: ['conserto', 'reembasamento', 'manutenção'],
};
export const PROTESE_PARCIAL_REMOVIVEL: Palavras = {
  incluir: ['parcial removível'],
  excluir: ['conserto', 'reembasamento', 'manutenção'],
};

export function ehRemocaoImplante(nomeProcedimento: string) {
  return nomeProcedimento.toLowerCase().includes('remoção de implante');
}

export function exigeFaceEspecifica(nomeProcedimento: string) {
  const nome = nomeProcedimento.toLowerCase();
  return PALAVRAS_PROCEDIMENTO_POR_FACE.some((p) => nome.includes(p));
}

export function extrairResumoProcedimento(reg: OdontogramaRegistro) {
  const texto = reg.procedimento || 'Procedimento';
  const match = texto.match(
    /\((\d{2}\/\d{2}\/\d{4})(?:\s+\d{2}:\d{2})?(?:\s*-\s*([^)]+))?\)\s*$/
  );
  if (match) {
    const [trechoCompleto, dataStr] = match;
    return {
      titulo: texto.replace(trechoCompleto, '').trim() || texto,
      data: dataStr,
    };
  }
  const dt = reg.criado_em ? new Date(String(reg.criado_em)).toLocaleDateString('pt-BR') : '';
  return { titulo: texto, data: dt };
}

// ---- Aparência dos trabalhos protéticos e restauradores (vista vestibular) ----

export type MaterialCoroa = 'porcelana' | 'metaloceramica' | 'ouro' | 'provisoria';

/** Material da coroa pelo nome do procedimento (porcelana/zircônia quando não diz). */
export function materialDaCoroa(nomeProcedimento: string): MaterialCoroa {
  const nome = nomeProcedimento.toLowerCase();
  if (nome.includes('provisória') || nome.includes('provisoria')) return 'provisoria';
  if (nome.includes('metalocerâmica') || nome.includes('metalo-cerâmica') || nome.includes('metaloceramica')) {
    return 'metaloceramica';
  }
  if (nome.includes('ouro') || nome.includes('metálica') || nome.includes('metalica')) return 'ouro';
  return 'porcelana';
}

export interface Retentor {
  /** Núcleo metálico fundido (pino e núcleo numa peça) ou pino de fibra de vidro. */
  tipo: 'metalico' | 'fibra';
  /** Pino de fibra com núcleo de preenchimento em resina (o metálico sempre tem núcleo). */
  nucleo: boolean;
}

export function retentorDoProcedimento(nomeProcedimento: string): Retentor {
  const nome = nomeProcedimento.toLowerCase();
  if (nome.includes('metálico') || nome.includes('metalico') || nome.includes('fundido')) {
    return { tipo: 'metalico', nucleo: true };
  }
  return {
    tipo: 'fibra',
    nucleo: ['preenchimento', 'núcleo', 'nucleo', 'reconstrução', 'reconstrucao'].some((p) => nome.includes(p)),
  };
}

export interface RestauracaoIndireta {
  tipo: 'inlay' | 'onlay';
  /** Cúspides vestibulares recobertas pelo onlay (as que aparecem na vista vestibular). */
  mesial: boolean;
  distal: boolean;
  material: 'ceramica' | 'resina';
}

/**
 * Inlay ou onlay pelo nome e pelas faces gravadas. Quando o nome cita os dois (como
 * "Onlay / Inlay / Overlay"), decidem as faces: recobrir cúspide é chegar à vestibular ou à
 * lingual; só oclusal e proximais é inlay. As cúspides vestibulares recobertas seguem as
 * proximais (mesial/distal); sem proximal, as duas.
 */
export function restauracaoIndireta(nomeProcedimento: string, faces: string[]): RestauracaoIndireta {
  const nome = nomeProcedimento.toLowerCase();
  const citaInlay = nome.includes('inlay');
  const citaOnlay = nome.includes('onlay') || nome.includes('overlay');
  const inteiro = faces.includes('Dente Inteiro');
  const cuspide = inteiro || faces.includes('Vestibular') || faces.includes('Lingual');
  const tipo = citaOnlay && (!citaInlay || cuspide) ? 'onlay' : 'inlay';
  const vestibular = tipo === 'onlay' && (inteiro || faces.includes('Vestibular') || !faces.includes('Lingual'));
  const mesial = faces.includes('Mesial');
  const distal = faces.includes('Distal');
  const ambas = inteiro || mesial === distal;
  return {
    tipo,
    mesial: vestibular && (ambas || mesial),
    distal: vestibular && (ambas || distal),
    material:
      (nome.includes('resina') || nome.includes('cerômero') || nome.includes('ceromero')) && !nome.includes('porcelana')
        ? 'resina'
        : 'ceramica',
  };
}
