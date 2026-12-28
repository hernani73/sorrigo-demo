import { describe, expect, it } from 'vitest';
import type { OdontogramaRegistro } from '@/types/database';
import { extrairDadosProcedimento } from '@/lib/prontuario';
import { MARCAS, casa, ehExtracao, ehImplante, ehPonte, ehRemocaoImplante, PROTESE_PARCIAL_REMOVIVEL, PROTESE_TOTAL, type Marca, type Palavras, type StatusClinico } from './regras';
import { ANALISE_VAZIA, MARCAS_LISTA, analisarRegistros } from './analise';

// ---- Implementação de referência: o cálculo antigo do componente, varrendo todos os registros.
const prio = (itens: { status: string }[]): StatusClinico | null =>
  itens.some((r) => r.status === 'REALIZADO') ? 'REALIZADO'
  : itens.some((r) => r.status === 'PLANEJADO') ? 'PLANEJADO'
  : itens.length > 0 ? 'OBSERVADO' : null;

function refMarca(registros: OdontogramaRegistro[], dente: number, marca: Marca) {
  const { incluir, excluir } = MARCAS[marca] as Palavras;
  return prio(registros.filter((r) => r.numero_dente === dente && casa(r.procedimento, { incluir, excluir })));
}
function refImplante(registros: OdontogramaRegistro[], dente: number) {
  const doDente = registros.filter((r) => r.numero_dente === dente);
  const ultimaRemocao = Math.max(-Infinity, ...doDente.filter((r) => ehRemocaoImplante(r.procedimento) && r.status === 'REALIZADO').map((r) => extrairDadosProcedimento(r).timestamp));
  const vigentes = doDente.filter((r) => ehImplante(r.procedimento) && (r.status !== 'REALIZADO' || extrairDadosProcedimento(r).timestamp > ultimaRemocao));
  return prio(vigentes);
}
function refOutros(registros: OdontogramaRegistro[], dente: number) {
  const itens = registros.filter((r) => {
    if (r.numero_dente !== dente) return false;
    const nome = r.procedimento;
    if (nome.toLowerCase().includes('dente ausente / removido')) return false;
    if (ehExtracao(nome) || ehImplante(nome) || ehPonte(nome)) return false;
    if (casa(nome, PROTESE_TOTAL) || casa(nome, PROTESE_PARCIAL_REMOVIVEL)) return false;
    return !(Object.values(MARCAS) as Palavras[]).some((m) => casa(nome, m));
  });
  if (itens.length === 0) return null;
  const contagem = new Map<string, number>();
  for (const r of itens) {
    const t = extrairDadosProcedimento(r).titulo;
    contagem.set(t, (contagem.get(t) ?? 0) + 1);
  }
  return { status: prio(itens), nomes: [...contagem].map(([t, n]) => (n > 1 ? `${t} (${n}x)` : t)) };
}
function refGeral(registros: OdontogramaRegistro[], dente: number) {
  return prio(registros.filter((r) => r.numero_dente === dente && !r.procedimento.toLowerCase().includes('dente ausente / removido')));
}
function refFace(registros: OdontogramaRegistro[], dente: number, face: string) {
  const itens = registros.filter((r) => {
    if (r.numero_dente !== dente) return false;
    if (r.procedimento.toLowerCase().includes('dente ausente / removido')) return false;
    if (r.face === 'Dente Inteiro') return false;
    return r.face.split(',').map((f) => f.trim()).includes(face);
  });
  // A realizar vence o realizado: face a refazer fica vermelha.
  return itens.some((r) => r.status === 'PLANEJADO') ? 'PLANEJADO' : prio(itens);
}

// ---- Dados de teste (gerador determinístico).
const NOMES = [
  'Restauração em Resina Fotopolimerizável (2 Faces)', 'Tratamento Endodôntico Unirradicular', 'Pino de fibra', 'Remoção de pino',
  'Coroa de porcelana', 'Prótese total superior', 'Prótese removível', 'Faceta em resina', 'Aparelho ortodôntico', 'Clareamento de consultório',
  'Raspagem supragengival', 'Enxerto gengival livre', 'Enxerto ósseo', 'Capeamento pulpar', 'Apicectomia', 'Cicatrizador', 'Implante unitário',
  'Remoção de implante', 'Extração simples', 'Exodontia de siso', 'Consulta de avaliação', 'Profilaxia', 'Dente Ausente / Removido do Odontograma',
  'Implante unitário (10/03/2024 - Dr. A)', 'Remoção de implante (11/03/2024 - Dr. A)', 'Implante unitário (12/03/2024 - Dr. A)', 'Profilaxia (05/01/2024 - Dr. B)',
];
const FACES = ['Dente Inteiro', 'Oclusal', 'Vestibular', 'Lingual', 'Mesial', 'Distal', 'Oclusal, Mesial', 'Vestibular, Lingual, Distal'];
const STATUS = ['OBSERVADO', 'PLANEJADO', 'REALIZADO'];
const DENTES = [11, 12, 13, 14, 16, 21, 36, 46, 55, 85];

function gerar(qtd: number, semente: number): OdontogramaRegistro[] {
  let x = semente;
  const rnd = (n: number) => { x = (x * 1103515245 + 12345) % 2147483648; return x % n; };
  return Array.from({ length: qtd }, (_, i) => ({
    id: String(i), paciente_id: 'p', numero_dente: DENTES[rnd(DENTES.length)], face: FACES[rnd(FACES.length)],
    procedimento: NOMES[rnd(NOMES.length)], status: STATUS[rnd(3)], valor: 0,
  })) as unknown as OdontogramaRegistro[];
}

describe('analisarRegistros', () => {
  it('a realizar sobre face já restaurada pinta a face de vermelho', () => {
    const mk = (id: string, status: string) =>
      ({ id, paciente_id: 'p', numero_dente: 36, face: 'Oclusal', procedimento: 'Restauração em resina', status, valor: 0 }) as unknown as OdontogramaRegistro;
    const a = analisarRegistros([mk('1', 'REALIZADO'), mk('2', 'PLANEJADO')]).get(36)!;
    expect(a.faces.get('Oclusal')).toBe('PLANEJADO');
    const b = analisarRegistros([mk('1', 'REALIZADO'), mk('2', 'REALIZADO')]).get(36)!;
    expect(b.faces.get('Oclusal')).toBe('REALIZADO');
  });

  it('dente sem registros usa a análise vazia', () => {
    const m = analisarRegistros([]);
    expect(m.size).toBe(0);
    expect(ANALISE_VAZIA.geral).toBeNull();
    expect(ANALISE_VAZIA.marcadoAusente).toBe(false);
    expect(MARCAS_LISTA).toContain('coroa');
  });

  it.each([1, 2, 3, 4, 5, 6, 7, 8])('dá o mesmo resultado do cálculo antigo (amostra %i)', (semente) => {
    const registros = gerar(40, semente * 7919);
    const m = analisarRegistros(registros);
    for (const dente of DENTES) {
      const a = m.get(dente) ?? ANALISE_VAZIA;
      for (const marca of MARCAS_LISTA) expect(a.marcas[marca], `${dente}/${marca}`).toBe(refMarca(registros, dente, marca));
      expect(a.implante, `${dente} implante`).toBe(refImplante(registros, dente));
      expect(a.outros, `${dente} outros`).toEqual(refOutros(registros, dente));
      expect(a.geral, `${dente} geral`).toBe(refGeral(registros, dente));
      for (const face of ['Oclusal', 'Vestibular', 'Lingual', 'Mesial', 'Distal']) {
        expect(a.faces.get(face) ?? null, `${dente}/${face}`).toBe(refFace(registros, dente, face));
      }
      expect(a.marcadoAusente).toBe(registros.some((r) => r.numero_dente === dente && r.procedimento.toLowerCase().includes('dente ausente / removido')));
      expect(a.extracoes).toEqual(registros.filter((r) => r.numero_dente === dente && ehExtracao(r.procedimento)));
    }
  });
});
