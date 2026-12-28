// Análise dos registros do odontograma por dente, feita uma vez por mudança de registros
// (e não a cada render, dente e marcador). Só leitura, sem React.
import type { OdontogramaRegistro } from '@/types/database';
import { extrairDadosProcedimento } from '@/lib/prontuario';
import {
  MARCAS,
  casa,
  ehExtracao,
  ehImplante,
  ehRemocaoImplante,
  materialDaCoroa,
  restauracaoIndireta,
  retentorDoProcedimento,
  type Marca,
  type MaterialCoroa,
  type Palavras,
  type RestauracaoIndireta,
  type Retentor,
  type StatusClinico,
} from '@/lib/odontograma/regras';
import { alteracaoDoRegistro, ehAlteracao, type AlteracaoDental } from '@/lib/odontograma/alteracoes';
import { PROTESE_PARCIAL_REMOVIVEL, PROTESE_TOTAL, ehPonte } from '@/lib/odontograma/regras';

export const TEXTO_AUSENTE = 'dente ausente / removido';

export const MARCAS_LISTA = Object.keys(MARCAS) as Marca[];

export interface OutrosProcedimentos {
  status: StatusClinico;
  nomes: string[];
}

export interface AnaliseDente {
  /** Registros do dente (inclui o de "dente ausente"). */
  itens: OdontogramaRegistro[];
  marcadoAusente: boolean;
  /** Registros de extração do dente. */
  extracoes: OdontogramaRegistro[];
  /** Status de cada marcador (só pelos registros, sem a pré-visualização do formulário). */
  marcas: Record<Marca, StatusClinico | null>;
  implante: StatusClinico | null;
  outros: OutrosProcedimentos | null;
  /** Status geral do dente para a cor da raiz (ignora o registro de ausente). */
  geral: StatusClinico | null;
  /** Status por face gravada explicitamente. */
  faces: Map<string, StatusClinico>;
  /** Material da coroa desenhada (do registro de coroa que vale, ver registroQueVale). */
  materialCoroa: MaterialCoroa | null;
  /** Núcleo metálico fundido ou pino de fibra (com ou sem núcleo de resina). */
  retentor: Retentor | null;
  /** Inlay ou onlay, com as cúspides vestibulares recobertas. */
  indireta: RestauracaoIndireta | null;
  /** Alterações de posição/erupção registradas (sem repetir). Não mudam a cor do dente. */
  alteracoes: AlteracaoDental[];
}

const PRIORIDADE: Record<string, number> = { OBSERVADO: 1, PLANEJADO: 2, REALIZADO: 3 };

/** O registro que dá a aparência: o de status mais forte e, no empate, o mais recente. */
export function registroQueVale(itens: OdontogramaRegistro[]): OdontogramaRegistro | null {
  let melhor: OdontogramaRegistro | null = null;
  for (const r of itens) {
    if (
      !melhor ||
      (PRIORIDADE[r.status] ?? 0) > (PRIORIDADE[melhor.status] ?? 0) ||
      ((PRIORIDADE[r.status] ?? 0) === (PRIORIDADE[melhor.status] ?? 0) &&
        extrairDadosProcedimento(r).timestamp >= extrairDadosProcedimento(melhor).timestamp)
    ) {
      melhor = r;
    }
  }
  return melhor;
}

const facesDoRegistro = (r: OdontogramaRegistro) => r.face.split(',').map((f) => f.trim());

/** O pior caso vence: Realizado > A realizar > Observado; null se não houver itens. */
export function statusDosItens(itens: { status: string }[]): StatusClinico | null {
  if (itens.length === 0) return null;
  if (itens.some((r) => r.status === 'REALIZADO')) return 'REALIZADO';
  if (itens.some((r) => r.status === 'PLANEJADO')) return 'PLANEJADO';
  return 'OBSERVADO';
}

/**
 * Status de uma face: o que ainda precisa ser feito vence. Um "A realizar" sobre uma face que já
 * tem restauração realizada (a refazer) pinta a face de vermelho; depois de realizado, volta ao azul.
 */
export function statusDaFace(itens: { status: string }[]): StatusClinico | null {
  if (itens.length === 0) return null;
  if (itens.some((r) => r.status === 'PLANEJADO')) return 'PLANEJADO';
  if (itens.some((r) => r.status === 'REALIZADO')) return 'REALIZADO';
  return 'OBSERVADO';
}

/**
 * Status do implante a desenhar. Uma remoção de implante realizada só apaga os implantes
 * realizados antes dela; implantes a realizar (ou observados) continuam aparecendo.
 */
export function statusImplante(itens: OdontogramaRegistro[]): StatusClinico | null {
  const ultimaRemocao = Math.max(
    -Infinity,
    ...itens
      .filter((r) => ehRemocaoImplante(r.procedimento) && r.status === 'REALIZADO')
      .map((r) => extrairDadosProcedimento(r).timestamp)
  );
  const vigentes = itens.filter(
    (r) =>
      ehImplante(r.procedimento) &&
      (r.status !== 'REALIZADO' || extrairDadosProcedimento(r).timestamp > ultimaRemocao)
  );
  return statusDosItens(vigentes);
}

/** Procedimentos do dente que não têm marca própria no desenho (ponto ao lado do número). */
export function outrosProcedimentos(itens: OdontogramaRegistro[]): OutrosProcedimentos | null {
  const outros = itens.filter((r) => {
    const nome = r.procedimento;
    if (nome.toLowerCase().includes(TEXTO_AUSENTE) || ehAlteracao(nome)) return false;
    if (ehExtracao(nome) || ehImplante(nome) || ehPonte(nome)) return false;
    if (casa(nome, PROTESE_TOTAL) || casa(nome, PROTESE_PARCIAL_REMOVIVEL)) return false;
    return !(Object.values(MARCAS) as Palavras[]).some((m) => casa(nome, m));
  });
  if (outros.length === 0) return null;
  const contagem = new Map<string, number>();
  for (const r of outros) {
    const titulo = extrairDadosProcedimento(r).titulo;
    contagem.set(titulo, (contagem.get(titulo) ?? 0) + 1);
  }
  return {
    status: statusDosItens(outros) as StatusClinico,
    nomes: [...contagem].map(([titulo, n]) => (n > 1 ? `${titulo} (${n}x)` : titulo)),
  };
}

function analisarItens(todos: OdontogramaRegistro[]): AnaliseDente {
  // As alterações dentais só mostram a sigla: ficam fora de cor, faces e marcadores.
  const itens = todos.filter((r) => !ehAlteracao(r.procedimento));
  const alteracoes: AlteracaoDental[] = [];
  for (const r of todos) {
    const a = alteracaoDoRegistro(r.procedimento);
    if (a && !alteracoes.includes(a)) alteracoes.push(a);
  }
  const naoAusentes = itens.filter((r) => !r.procedimento.toLowerCase().includes(TEXTO_AUSENTE));
  const marcas = {} as Record<Marca, StatusClinico | null>;
  for (const m of MARCAS_LISTA) {
    const { incluir, excluir } = MARCAS[m] as Palavras;
    marcas[m] = statusDosItens(itens.filter((r) => casa(r.procedimento, { incluir, excluir })));
  }
  const porFace = new Map<string, OdontogramaRegistro[]>();
  for (const r of naoAusentes) {
    if (r.face === 'Dente Inteiro') continue;
    for (const f of r.face.split(',').map((x) => x.trim())) {
      porFace.set(f, [...(porFace.get(f) ?? []), r]);
    }
  }
  const daMarca = (m: Marca) => itens.filter((r) => casa(r.procedimento, MARCAS[m] as Palavras));
  const coroa = registroQueVale(daMarca('coroa'));
  const pino = registroQueVale(daMarca('pino'));
  const indiretas = daMarca('indireta');
  // Várias peças indiretas no dente: onlay vence inlay e as cúspides recobertas somam.
  const indireta = indiretas.length
    ? indiretas
        .map((r) => restauracaoIndireta(r.procedimento, facesDoRegistro(r)))
        .reduce((a, b) => ({
          tipo: a.tipo === 'onlay' || b.tipo === 'onlay' ? 'onlay' : 'inlay',
          mesial: a.mesial || b.mesial,
          distal: a.distal || b.distal,
          material: a.material === 'ceramica' || b.material === 'ceramica' ? 'ceramica' : 'resina',
        }))
    : null;
  return {
    itens,
    marcadoAusente: itens.length !== naoAusentes.length,
    extracoes: itens.filter((r) => ehExtracao(r.procedimento)),
    marcas,
    implante: statusImplante(itens),
    outros: outrosProcedimentos(itens),
    geral: statusDosItens(naoAusentes),
    faces: new Map([...porFace].map(([f, rs]) => [f, statusDaFace(rs) as StatusClinico])),
    materialCoroa: coroa ? materialDaCoroa(coroa.procedimento) : null,
    retentor: pino ? retentorDoProcedimento(pino.procedimento) : null,
    indireta,
    alteracoes,
  };
}

/** Dente sem nenhum registro: análise vazia compartilhada. */
export const ANALISE_VAZIA: AnaliseDente = analisarItens([]);

/** Análise de todos os dentes que têm registros (os demais usam ANALISE_VAZIA). */
export function analisarRegistros(registros: OdontogramaRegistro[]): Map<number, AnaliseDente> {
  const porDente = new Map<number, OdontogramaRegistro[]>();
  for (const r of registros) {
    if (r.numero_dente == null) continue; // boca toda: não pertence a um dente
    const lista = porDente.get(r.numero_dente);
    if (lista) lista.push(r);
    else porDente.set(r.numero_dente, [r]);
  }
  return new Map([...porDente].map(([dente, itens]) => [dente, analisarItens(itens)]));
}
