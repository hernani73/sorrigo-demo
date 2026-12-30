// Relatórios gerenciais: cada relatório busca os dados no Supabase e devolve
// seções em formato de tabela (exibidas na tela e exportadas em Excel/PDF).

import { supabase, buscarTodos } from '@/lib/supabase';
import { formatarDataISO, ROTULO_STATUS_AGENDAMENTO, type StatusAgendamento } from '@/lib/agenda';
import { ehBocaToda, extrairDadosProcedimento } from '@/lib/prontuario';
import { dataBR, diaSeguinte, moeda } from '@/lib/formatar';
import type { OdontogramaRegistro } from '@/types/database';

// ------------------------------------------------------------------ Tipos

export type TipoColuna = 'texto' | 'moeda' | 'data' | 'datahora' | 'numero';
export interface Coluna {
  chave: string;
  titulo: string;
  tipo?: TipoColuna;
}
export type Valor = string | number | null | undefined;
export type Linha = Record<string, Valor>;
export interface Secao {
  titulo: string;
  colunas: Coluna[];
  linhas: Linha[];
  totais?: Linha;
}
export interface Indicador {
  rotulo: string;
  valor: string;
  tom?: 'positivo' | 'negativo' | 'alerta';
}
export interface Resultado {
  indicadores: Indicador[];
  secoes: Secao[];
  avisos: string[];
}

export interface Filtros {
  inicio: string;
  fim: string;
  /** Relatórios com período opcional: aplica ou não o período. */
  usarPeriodo: boolean;
  prestador: string;
  status: string;
  procedimento: string;
  convenio: string;
}

export type Grupo = 'Financeiro' | 'Agendamentos' | 'Pacientes e clínica';
export type CampoFiltro = 'prestador' | 'statusAgenda' | 'procedimento' | 'convenio';

export interface DefinicaoRelatorio {
  id: string;
  grupo: Grupo;
  titulo: string;
  descricao: string;
  /** obrigatorio: de/até · opcional: de/até com caixa "filtrar" · ate: só "até" · nenhum: posição de hoje */
  periodo: 'obrigatorio' | 'opcional' | 'ate' | 'nenhum';
  rotuloPeriodo?: string;
  periodoPadrao: 'hoje' | 'mes';
  campos?: CampoFiltro[];
  gerar: (f: Filtros) => Promise<Resultado>;
}

// ------------------------------------------------------------- Utilidades

const num = (v: unknown) => Number(v || 0);
const soma = <T,>(itens: T[], f: (i: T) => number) => itens.reduce((s, i) => s + f(i), 0);
const hoje = () => formatarDataISO(new Date());

function falhou(error: { message: string } | null | undefined, contexto: string) {
  if (error) throw new Error(`${contexto}: ${error.message}`);
}

export { diaSeguinte };

/** Dias corridos de a até b (AAAA-MM-DD). */
function diasEntre(a: string, b: string): number {
  return Math.round(
    (new Date(`${b}T12:00:00`).getTime() - new Date(`${a}T12:00:00`).getTime()) / 86_400_000
  );
}

const inicioDoDia = (iso: string) => `${iso}T00:00:00-03:00`;

export { dataBR };

export function dataHoraBR(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

const MESES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
const rotuloMes = (chave: string) => `${MESES[Number(chave.slice(5, 7)) - 1]}/${chave.slice(0, 4)}`;

function contarPor<T>(itens: T[], chave: (i: T) => string): [string, T[]][] {
  const mapa = new Map<string, T[]>();
  for (const i of itens) {
    const k = chave(i);
    mapa.set(k, [...(mapa.get(k) ?? []), i]);
  }
  return [...mapa.entries()];
}

// ------------------------------------------------------------- Carregadores

interface PacienteRel {
  id: string;
  nome: string;
  cpf?: string | null;
  telefone?: string | null;
  email?: string | null;
  data_nascimento?: string | null;
  convenio?: string | null;
  convenio_id?: string | null;
  criado_em?: string | null;
}

async function carregarPacientes(): Promise<Map<string, PacienteRel>> {
  const { data, error } = await buscarTodos<PacienteRel>((de, ate) =>
    supabase.from('pacientes').select('*').order('id').range(de, ate)
  );
  falhou(error, 'Pacientes');
  return new Map(data.map((p) => [p.id, p]));
}

/** Convênios cadastrados (id → nome). Vazio se o cadastro ainda não existir. */
async function carregarConvenios(): Promise<Map<string, string>> {
  const { data } = await supabase.from('convenios').select('id, nome');
  return new Map(((data as { id: string; nome: string }[] | null) ?? []).map((c) => [c.id, c.nome]));
}

function nomeConvenio(p: PacienteRel | undefined, convenios: Map<string, string>): string {
  if (!p) return '';
  return (p.convenio_id && convenios.get(p.convenio_id)) || p.convenio?.trim() || '';
}

interface PagamentoPaciente {
  id: string;
  paciente_id: string;
  data_pagamento: string;
  valor: number;
  forma_pagamento: string;
  parcelas?: number | null;
  observacao?: string | null;
  criado_em?: string | null;
  criado_por?: string | null;
}

async function carregarPagamentos(op: { inicio?: string; fim?: string; antes?: string } = {}) {
  const { data, error } = await buscarTodos<PagamentoPaciente>((de, ate) => {
    let q = supabase.from('paciente_pagamentos').select('*');
    if (op.inicio) q = q.gte('data_pagamento', op.inicio);
    if (op.fim) q = q.lte('data_pagamento', op.fim);
    if (op.antes) q = q.lt('data_pagamento', op.antes);
    return q.order('id').range(de, ate);
  });
  falhou(error, 'Pagamentos de pacientes');
  return data;
}

interface Lancamento {
  id: string;
  paciente_id?: string | null;
  tipo: 'RECEITA' | 'DESPESA';
  categoria: string;
  descricao: string;
  valor: number;
  forma_pagamento: string;
  status: 'PAGO' | 'PENDENTE';
  data_vencimento: string;
  criado_em?: string | null;
  criado_por?: string | null;
  baixado_em?: string | null;
  baixado_por?: string | null;
}

async function carregarLancamentos(
  op: {
    inicio?: string;
    fim?: string;
    antes?: string;
    tipo?: 'RECEITA' | 'DESPESA';
    status?: 'PAGO' | 'PENDENTE';
  } = {}
) {
  const { data, error } = await buscarTodos<Lancamento>((de, ate) => {
    let q = supabase.from('financeiro_lancamentos').select('*');
    if (op.inicio) q = q.gte('data_vencimento', op.inicio);
    if (op.fim) q = q.lte('data_vencimento', op.fim);
    if (op.antes) q = q.lt('data_vencimento', op.antes);
    if (op.tipo) q = q.eq('tipo', op.tipo);
    if (op.status) q = q.eq('status', op.status);
    return q.order('id').range(de, ate);
  });
  falhou(error, 'Lançamentos financeiros');
  return data;
}

/** Movimento de caixa realizado: pagamento de paciente ou lançamento pago. */
interface Movimento {
  data: string;
  entrada: number;
  saida: number;
  descricao: string;
  categoria: string;
  paciente_id: string | null;
  forma: string;
  origem: 'Pagamento de paciente' | 'Lançamento';
  registradoEm: string | null;
  usuario: string | null;
}

function movimentosRealizados(pags: PagamentoPaciente[], lancs: Lancamento[]): Movimento[] {
  const movs: Movimento[] = [
    ...pags.map((p) => ({
      data: p.data_pagamento,
      entrada: num(p.valor),
      saida: 0,
      descricao:
        (p.observacao?.trim() || 'Pagamento de paciente') +
        (num(p.parcelas) > 1 ? ` (${p.parcelas}x)` : ''),
      categoria: 'Tratamento Odontológico',
      paciente_id: p.paciente_id,
      forma: p.forma_pagamento,
      origem: 'Pagamento de paciente' as const,
      registradoEm: p.criado_em ?? null,
      usuario: p.criado_por ?? null,
    })),
    ...lancs
      .filter((l) => l.status === 'PAGO')
      .map((l) => ({
        data: l.data_vencimento,
        entrada: l.tipo === 'RECEITA' ? num(l.valor) : 0,
        saida: l.tipo === 'DESPESA' ? num(l.valor) : 0,
        descricao: l.descricao,
        categoria: l.categoria,
        paciente_id: l.paciente_id ?? null,
        forma: l.forma_pagamento,
        origem: 'Lançamento' as const,
        registradoEm: l.baixado_em ?? l.criado_em ?? null,
        usuario: l.baixado_por ?? l.criado_por ?? null,
      })),
  ];
  return movs.sort(
    (a, b) =>
      a.data.localeCompare(b.data) || (a.registradoEm ?? '').localeCompare(b.registradoEm ?? '')
  );
}

async function saldoAnterior(inicio: string): Promise<number> {
  const [pags, lancs] = await Promise.all([
    carregarPagamentos({ antes: inicio }),
    carregarLancamentos({ antes: inicio, status: 'PAGO' }),
  ]);
  const movs = movimentosRealizados(pags, lancs);
  return soma(movs, (m) => m.entrada - m.saida);
}

interface Cancelamento {
  id: string;
  origem: string;
  acao: 'EXCLUIDO' | 'ESTORNADO';
  tipo: string | null;
  status_anterior: string | null;
  paciente_id: string | null;
  descricao: string | null;
  valor: number | null;
  forma_pagamento: string | null;
  data_movimento: string | null;
  usuario: string;
  em: string;
}

const AVISO_MIGRATION_CAIXA =
  'Usuário, hora do registro e cancelamentos passam a ser gravados depois que a migration 20261123_relatorios_caixa.sql for rodada no Supabase.';

// ----------------------------------------------------------- Colunas comuns

const COL_VALOR: Coluna = { chave: 'valor', titulo: 'Valor', tipo: 'moeda' };

// ================================================================ Relatórios

const caixaDiario: DefinicaoRelatorio = {
  id: 'caixa-diario',
  grupo: 'Financeiro',
  titulo: 'Movimentação diária de caixa',
  descricao: 'Recebimentos, pagamentos e cancelamentos do período, com usuário, data e hora.',
  periodo: 'obrigatorio',
  periodoPadrao: 'hoje',
  async gerar(f) {
    const [pags, lancs, pacientes, canc] = await Promise.all([
      carregarPagamentos({ inicio: f.inicio, fim: f.fim }),
      carregarLancamentos({ inicio: f.inicio, fim: f.fim, status: 'PAGO' }),
      carregarPacientes(),
      supabase
        .from('financeiro_cancelamentos')
        .select('*')
        .gte('em', inicioDoDia(f.inicio))
        .lt('em', inicioDoDia(diaSeguinte(f.fim)))
        .order('em'),
    ]);
    const movs = movimentosRealizados(pags, lancs);
    const entradas = soma(movs, (m) => m.entrada);
    const saidas = soma(movs, (m) => m.saida);
    const cancelamentos = (canc.data as Cancelamento[] | null) ?? [];
    const avisos: string[] = [];
    if (canc.error || movs.some((m) => !m.usuario)) avisos.push(AVISO_MIGRATION_CAIXA);

    const porForma = contarPor(movs, (m) => m.forma || 'Não informada')
      .map(([forma, itens]) => ({
        forma,
        qtd: itens.length,
        entradas: soma(itens, (m) => m.entrada),
        saidas: soma(itens, (m) => m.saida),
      }))
      .sort((a, b) => b.entradas - a.entradas);

    return {
      indicadores: [
        { rotulo: 'Entradas', valor: moeda(entradas), tom: 'positivo' },
        { rotulo: 'Saídas', valor: moeda(saidas), tom: 'negativo' },
        { rotulo: 'Saldo do período', valor: moeda(entradas - saidas), tom: entradas >= saidas ? 'positivo' : 'negativo' },
        {
          rotulo: 'Cancelamentos',
          valor: `${cancelamentos.length} · ${moeda(soma(cancelamentos, (c) => num(c.valor)))}`,
          tom: cancelamentos.length ? 'alerta' : undefined,
        },
      ],
      avisos,
      secoes: [
        {
          titulo: 'Movimentações',
          colunas: [
            { chave: 'data', titulo: 'Data', tipo: 'data' },
            { chave: 'registro', titulo: 'Registrado em', tipo: 'datahora' },
            { chave: 'usuario', titulo: 'Usuário' },
            { chave: 'descricao', titulo: 'Descrição' },
            { chave: 'paciente', titulo: 'Paciente' },
            { chave: 'categoria', titulo: 'Categoria' },
            { chave: 'forma', titulo: 'Forma' },
            { chave: 'entrada', titulo: 'Entrada', tipo: 'moeda' },
            { chave: 'saida', titulo: 'Saída', tipo: 'moeda' },
          ],
          linhas: movs.map((m) => ({
            data: m.data,
            registro: m.registradoEm,
            usuario: m.usuario ?? '',
            descricao: m.descricao,
            paciente: m.paciente_id ? pacientes.get(m.paciente_id)?.nome ?? '' : '',
            categoria: m.categoria,
            forma: m.forma,
            entrada: m.entrada || null,
            saida: m.saida || null,
          })),
          totais: { descricao: 'Total', entrada: entradas, saida: saidas },
        },
        {
          titulo: 'Por forma de pagamento',
          colunas: [
            { chave: 'forma', titulo: 'Forma' },
            { chave: 'qtd', titulo: 'Movimentações', tipo: 'numero' },
            { chave: 'entradas', titulo: 'Entradas', tipo: 'moeda' },
            { chave: 'saidas', titulo: 'Saídas', tipo: 'moeda' },
          ],
          linhas: porForma,
          totais: { forma: 'Total', qtd: movs.length, entradas, saidas },
        },
        {
          titulo: 'Cancelamentos (exclusões e estornos)',
          colunas: [
            { chave: 'em', titulo: 'Cancelado em', tipo: 'datahora' },
            { chave: 'usuario', titulo: 'Usuário' },
            { chave: 'acao', titulo: 'Ação' },
            { chave: 'data', titulo: 'Data do movimento', tipo: 'data' },
            { chave: 'descricao', titulo: 'Descrição' },
            { chave: 'paciente', titulo: 'Paciente' },
            { chave: 'forma', titulo: 'Forma' },
            COL_VALOR,
          ],
          linhas: cancelamentos.map((c) => ({
            em: c.em,
            usuario: c.usuario,
            acao:
              c.acao === 'ESTORNADO'
                ? 'Estorno (pago → pendente)'
                : `Exclusão${c.status_anterior === 'PENDENTE' ? ' (pendente)' : ''}`,
            data: c.data_movimento,
            descricao: `${c.tipo === 'DESPESA' ? '[Despesa] ' : ''}${c.descricao ?? ''}`,
            paciente: c.paciente_id ? pacientes.get(c.paciente_id)?.nome ?? '(excluído)' : '',
            forma: c.forma_pagamento ?? '',
            valor: num(c.valor),
          })),
          totais: { descricao: 'Total', valor: soma(cancelamentos, (c) => num(c.valor)) },
        },
      ],
    };
  },
};

const fluxoCaixa: DefinicaoRelatorio = {
  id: 'fluxo-caixa',
  grupo: 'Financeiro',
  titulo: 'Fluxo de caixa',
  descricao: 'Entradas e saídas realizadas e previstas, com saldo acumulado (por dia ou por mês).',
  periodo: 'obrigatorio',
  periodoPadrao: 'mes',
  async gerar(f) {
    const [pags, lancs, anterior] = await Promise.all([
      carregarPagamentos({ inicio: f.inicio, fim: f.fim }),
      carregarLancamentos({ inicio: f.inicio, fim: f.fim }),
      saldoAnterior(f.inicio),
    ]);
    const porMes = diasEntre(f.inicio, f.fim) > 62;
    const chave = (d: string) => (porMes ? d.slice(0, 7) : d);
    const grupos = new Map<string, { entradas: number; saidas: number; aReceber: number; aPagar: number }>();
    const grupo = (d: string) => {
      const k = chave(d);
      const g = grupos.get(k) ?? { entradas: 0, saidas: 0, aReceber: 0, aPagar: 0 };
      grupos.set(k, g);
      return g;
    };
    for (const m of movimentosRealizados(pags, lancs)) {
      const g = grupo(m.data);
      g.entradas += m.entrada;
      g.saidas += m.saida;
    }
    for (const l of lancs.filter((x) => x.status === 'PENDENTE')) {
      const g = grupo(l.data_vencimento);
      if (l.tipo === 'RECEITA') g.aReceber += num(l.valor);
      else g.aPagar += num(l.valor);
    }
    let acumulado = anterior;
    let projetado = anterior;
    const linhas = [...grupos.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, g]) => {
        acumulado += g.entradas - g.saidas;
        projetado += g.entradas - g.saidas + g.aReceber - g.aPagar;
        return {
          periodo: porMes ? rotuloMes(k) : dataBR(k),
          ...g,
          saldo: g.entradas - g.saidas,
          acumulado,
          projetado,
        };
      });
    const t = {
      entradas: soma(linhas, (l) => l.entradas),
      saidas: soma(linhas, (l) => l.saidas),
      aReceber: soma(linhas, (l) => l.aReceber),
      aPagar: soma(linhas, (l) => l.aPagar),
    };
    return {
      indicadores: [
        { rotulo: 'Saldo anterior', valor: moeda(anterior) },
        { rotulo: 'Entradas realizadas', valor: moeda(t.entradas), tom: 'positivo' },
        { rotulo: 'Saídas realizadas', valor: moeda(t.saidas), tom: 'negativo' },
        { rotulo: 'Saldo final realizado', valor: moeda(acumulado), tom: acumulado >= 0 ? 'positivo' : 'negativo' },
        { rotulo: 'A receber no período', valor: moeda(t.aReceber), tom: 'alerta' },
        { rotulo: 'A pagar no período', valor: moeda(t.aPagar), tom: 'alerta' },
        { rotulo: 'Saldo final projetado', valor: moeda(projetado) },
      ],
      avisos: [],
      secoes: [
        {
          titulo: porMes ? 'Fluxo mensal' : 'Fluxo diário',
          colunas: [
            { chave: 'periodo', titulo: porMes ? 'Mês' : 'Dia' },
            { chave: 'entradas', titulo: 'Entradas', tipo: 'moeda' },
            { chave: 'saidas', titulo: 'Saídas', tipo: 'moeda' },
            { chave: 'saldo', titulo: 'Saldo', tipo: 'moeda' },
            { chave: 'aReceber', titulo: 'A receber', tipo: 'moeda' },
            { chave: 'aPagar', titulo: 'A pagar', tipo: 'moeda' },
            { chave: 'acumulado', titulo: 'Acumulado realizado', tipo: 'moeda' },
            { chave: 'projetado', titulo: 'Acumulado projetado', tipo: 'moeda' },
          ],
          linhas,
          totais: { periodo: 'Total', ...t, saldo: t.entradas - t.saidas, acumulado, projetado },
        },
      ],
    };
  },
};

const contasPagar: DefinicaoRelatorio = {
  id: 'contas-pagar',
  grupo: 'Financeiro',
  titulo: 'Contas a pagar',
  descricao: 'Despesas pendentes: vencidas e a vencer até a data escolhida.',
  periodo: 'ate',
  rotuloPeriodo: 'Vencimento até',
  periodoPadrao: 'mes',
  async gerar(f) {
    const lancs = await carregarLancamentos({ fim: f.fim, tipo: 'DESPESA', status: 'PENDENTE' });
    const h = hoje();
    const linha = (l: Lancamento) => {
      const dias = diasEntre(l.data_vencimento, h);
      return {
        vencimento: l.data_vencimento,
        descricao: l.descricao,
        categoria: l.categoria,
        forma: l.forma_pagamento,
        situacao: dias > 0 ? `Vencida há ${dias} dia(s)` : dias === 0 ? 'Vence hoje' : `Vence em ${-dias} dia(s)`,
        valor: num(l.valor),
      };
    };
    const ordenadas = [...lancs].sort((a, b) => a.data_vencimento.localeCompare(b.data_vencimento));
    const vencidas = ordenadas.filter((l) => l.data_vencimento < h).map(linha);
    const aVencer = ordenadas.filter((l) => l.data_vencimento >= h).map(linha);
    const colunas: Coluna[] = [
      { chave: 'vencimento', titulo: 'Vencimento', tipo: 'data' },
      { chave: 'descricao', titulo: 'Descrição' },
      { chave: 'categoria', titulo: 'Categoria' },
      { chave: 'forma', titulo: 'Forma' },
      { chave: 'situacao', titulo: 'Situação' },
      COL_VALOR,
    ];
    const tv = soma(vencidas, (l) => l.valor);
    const ta = soma(aVencer, (l) => l.valor);
    const porCategoria = contarPor([...vencidas, ...aVencer], (l) => l.categoria || 'Sem categoria')
      .map(([categoria, itens]) => ({ categoria, qtd: itens.length, valor: soma(itens, (i) => i.valor) }))
      .sort((a, b) => b.valor - a.valor);
    return {
      indicadores: [
        { rotulo: 'Total a pagar', valor: moeda(tv + ta) },
        { rotulo: `Vencidas (${vencidas.length})`, valor: moeda(tv), tom: tv ? 'negativo' : undefined },
        { rotulo: `A vencer (${aVencer.length})`, valor: moeda(ta), tom: 'alerta' },
      ],
      avisos: [],
      secoes: [
        { titulo: 'Vencidas', colunas, linhas: vencidas, totais: { descricao: 'Total', valor: tv } },
        { titulo: 'A vencer', colunas, linhas: aVencer, totais: { descricao: 'Total', valor: ta } },
        {
          titulo: 'Por categoria',
          colunas: [
            { chave: 'categoria', titulo: 'Categoria' },
            { chave: 'qtd', titulo: 'Contas', tipo: 'numero' },
            COL_VALOR,
          ],
          linhas: porCategoria,
          totais: { categoria: 'Total', qtd: vencidas.length + aVencer.length, valor: tv + ta },
        },
      ],
    };
  },
};

const inadimplencia: DefinicaoRelatorio = {
  id: 'inadimplencia',
  grupo: 'Financeiro',
  titulo: 'Inadimplência',
  descricao: 'Pacientes com parcelas vencidas no Financeiro ou com tratamento realizado ainda não pago.',
  periodo: 'nenhum',
  periodoPadrao: 'hoje',
  async gerar() {
    const h = hoje();
    const [pendentes, pags, realizados, pacientes] = await Promise.all([
      carregarLancamentos({ antes: h, tipo: 'RECEITA', status: 'PENDENTE' }),
      carregarPagamentos(),
      buscarTodos<{ paciente_id: string; valor: number }>((de, ate) =>
        supabase.from('odontograma_registros').select('paciente_id, valor').eq('status', 'REALIZADO').order('id').range(de, ate)
      ),
      carregarPacientes(),
    ]);
    falhou(realizados.error, 'Procedimentos realizados');

    const porPaciente = new Map<
      string,
      { parcelas: Lancamento[]; realizado: number; pago: number }
    >();
    const reg = (id: string) => {
      const r = porPaciente.get(id) ?? { parcelas: [], realizado: 0, pago: 0 };
      porPaciente.set(id, r);
      return r;
    };
    for (const l of pendentes) reg(l.paciente_id ?? '').parcelas.push(l);
    for (const r of realizados.data) reg(r.paciente_id).realizado += num(r.valor);
    for (const p of pags) reg(p.paciente_id).pago += num(p.valor);

    const linhas = [...porPaciente.entries()]
      .map(([id, r]) => {
        const p = pacientes.get(id);
        const vencido = soma(r.parcelas, (l) => num(l.valor));
        const maisAntiga = r.parcelas.map((l) => l.data_vencimento).sort()[0];
        return {
          paciente: id ? p?.nome ?? '(paciente excluído)' : 'Sem paciente vinculado',
          cpf: p?.cpf ?? '',
          telefone: p?.telefone ?? '',
          qtd: r.parcelas.length,
          vencido,
          maisAntiga: maisAntiga ?? null,
          atraso: maisAntiga ? diasEntre(maisAntiga, h) : null,
          tratamento: Math.max(0, r.realizado - r.pago),
        };
      })
      .filter((l) => l.vencido > 0.005 || l.tratamento > 0.005)
      .sort((a, b) => Math.max(b.vencido, b.tratamento) - Math.max(a.vencido, a.tratamento));

    const detalhe = [...pendentes]
      .sort((a, b) => a.data_vencimento.localeCompare(b.data_vencimento))
      .map((l) => ({
        vencimento: l.data_vencimento,
        atraso: diasEntre(l.data_vencimento, h),
        paciente: l.paciente_id ? pacientes.get(l.paciente_id)?.nome ?? '' : '',
        telefone: l.paciente_id ? pacientes.get(l.paciente_id)?.telefone ?? '' : '',
        descricao: l.descricao,
        valor: num(l.valor),
      }));

    const totalVencido = soma(linhas, (l) => l.vencido);
    const totalTratamento = soma(linhas, (l) => l.tratamento);
    return {
      indicadores: [
        { rotulo: 'Pacientes em débito', valor: String(linhas.length), tom: linhas.length ? 'alerta' : undefined },
        { rotulo: 'Parcelas vencidas', valor: moeda(totalVencido), tom: totalVencido ? 'negativo' : undefined },
        { rotulo: 'Tratamento realizado não pago', valor: moeda(totalTratamento), tom: totalTratamento ? 'negativo' : undefined },
      ],
      avisos: [
        'Posição de hoje. "Tratamento realizado não pago" = procedimentos realizados menos pagamentos do paciente; se as parcelas do tratamento também foram lançadas no Financeiro, as duas colunas se sobrepõem.',
      ],
      secoes: [
        {
          titulo: 'Por paciente',
          colunas: [
            { chave: 'paciente', titulo: 'Paciente' },
            { chave: 'cpf', titulo: 'CPF' },
            { chave: 'telefone', titulo: 'Telefone' },
            { chave: 'qtd', titulo: 'Parcelas vencidas', tipo: 'numero' },
            { chave: 'vencido', titulo: 'Valor vencido', tipo: 'moeda' },
            { chave: 'maisAntiga', titulo: 'Vencimento mais antigo', tipo: 'data' },
            { chave: 'atraso', titulo: 'Dias de atraso', tipo: 'numero' },
            { chave: 'tratamento', titulo: 'Tratamento não pago', tipo: 'moeda' },
          ],
          linhas,
          totais: { paciente: 'Total', qtd: pendentes.length, vencido: totalVencido, tratamento: totalTratamento },
        },
        {
          titulo: 'Parcelas vencidas',
          colunas: [
            { chave: 'vencimento', titulo: 'Vencimento', tipo: 'data' },
            { chave: 'atraso', titulo: 'Dias de atraso', tipo: 'numero' },
            { chave: 'paciente', titulo: 'Paciente' },
            { chave: 'telefone', titulo: 'Telefone' },
            { chave: 'descricao', titulo: 'Descrição' },
            COL_VALOR,
          ],
          linhas: detalhe,
          totais: { descricao: 'Total', valor: totalVencido },
        },
      ],
    };
  },
};

const recebimentosConvenios: DefinicaoRelatorio = {
  id: 'convenios',
  grupo: 'Financeiro',
  titulo: 'Recebimentos de convênios',
  descricao: 'Recebido e a receber de pacientes de convênio no período, agrupado por convênio.',
  periodo: 'obrigatorio',
  periodoPadrao: 'mes',
  campos: ['convenio'],
  async gerar(f) {
    const [pags, lancs, pacientes, convenios] = await Promise.all([
      carregarPagamentos({ inicio: f.inicio, fim: f.fim }),
      carregarLancamentos({ inicio: f.inicio, fim: f.fim, tipo: 'RECEITA' }),
      carregarPacientes(),
      carregarConvenios(),
    ]);
    const conv = (pid: string | null | undefined) => (pid ? nomeConvenio(pacientes.get(pid), convenios) : '');
    const filtroConv = f.convenio ? convenios.get(f.convenio) ?? f.convenio : '';
    const linhas = [
      ...pags.map((p) => ({
        data: p.data_pagamento,
        convenio: conv(p.paciente_id),
        paciente: pacientes.get(p.paciente_id)?.nome ?? '',
        descricao: p.observacao?.trim() || 'Pagamento de paciente',
        forma: p.forma_pagamento,
        status: 'Recebido',
        valor: num(p.valor),
      })),
      ...lancs.map((l) => ({
        data: l.data_vencimento,
        convenio: conv(l.paciente_id) || (/conv[eê]nio/i.test(`${l.categoria} ${l.descricao}`) ? 'Convênio não identificado' : ''),
        paciente: l.paciente_id ? pacientes.get(l.paciente_id)?.nome ?? '' : '',
        descricao: l.descricao,
        forma: l.forma_pagamento,
        status: l.status === 'PAGO' ? 'Recebido' : 'A receber',
        valor: num(l.valor),
      })),
    ]
      .filter((l) => l.convenio && (!filtroConv || l.convenio === filtroConv))
      .sort((a, b) => a.convenio.localeCompare(b.convenio) || a.data.localeCompare(b.data));

    const recebido = (ls: typeof linhas) => soma(ls.filter((l) => l.status === 'Recebido'), (l) => l.valor);
    const aReceber = (ls: typeof linhas) => soma(ls.filter((l) => l.status !== 'Recebido'), (l) => l.valor);
    const resumo = contarPor(linhas, (l) => l.convenio).map(([convenio, itens]) => ({
      convenio,
      pacientes: new Set(itens.map((i) => i.paciente)).size,
      qtd: itens.length,
      recebido: recebido(itens),
      aReceber: aReceber(itens),
    }));
    return {
      indicadores: [
        { rotulo: 'Recebido', valor: moeda(recebido(linhas)), tom: 'positivo' },
        { rotulo: 'A receber', valor: moeda(aReceber(linhas)), tom: 'alerta' },
        { rotulo: 'Convênios com movimento', valor: String(resumo.length) },
      ],
      avisos: convenios.size
        ? []
        : ['Nenhum convênio cadastrado: o relatório usa o texto do campo "convênio" do paciente.'],
      secoes: [
        {
          titulo: 'Por convênio',
          colunas: [
            { chave: 'convenio', titulo: 'Convênio' },
            { chave: 'pacientes', titulo: 'Pacientes', tipo: 'numero' },
            { chave: 'qtd', titulo: 'Lançamentos', tipo: 'numero' },
            { chave: 'recebido', titulo: 'Recebido', tipo: 'moeda' },
            { chave: 'aReceber', titulo: 'A receber', tipo: 'moeda' },
          ],
          linhas: resumo,
          totais: { convenio: 'Total', qtd: linhas.length, recebido: recebido(linhas), aReceber: aReceber(linhas) },
        },
        {
          titulo: 'Detalhamento',
          colunas: [
            { chave: 'data', titulo: 'Data', tipo: 'data' },
            { chave: 'convenio', titulo: 'Convênio' },
            { chave: 'paciente', titulo: 'Paciente' },
            { chave: 'descricao', titulo: 'Descrição' },
            { chave: 'forma', titulo: 'Forma' },
            { chave: 'status', titulo: 'Situação' },
            COL_VALOR,
          ],
          linhas,
          totais: { descricao: 'Total', valor: soma(linhas, (l) => l.valor) },
        },
      ],
    };
  },
};

interface ProfissionalRel {
  id: string;
  nome: string;
  percentual_comissao: number;
  padrao: boolean;
  ativo: boolean;
}

const comissoes: DefinicaoRelatorio = {
  id: 'comissoes',
  grupo: 'Financeiro',
  titulo: 'Comissões de profissionais',
  descricao: 'Produção realizada, percentual, comissão devida e já paga por profissional.',
  periodo: 'obrigatorio',
  periodoPadrao: 'mes',
  campos: ['prestador'],
  async gerar(f) {
    const [profs, realizados, pagos, pacientes] = await Promise.all([
      supabase.from('profissionais').select('id, nome, percentual_comissao, padrao, ativo'),
      buscarTodos<OdontogramaRegistro>((de, ate) =>
        supabase
          .from('odontograma_registros')
          .select('id, valor, procedimento, numero_dente, face, status, profissional_id, realizado_em, paciente_id, criado_em')
          .eq('status', 'REALIZADO')
          .gte('realizado_em', inicioDoDia(f.inicio))
          .lt('realizado_em', inicioDoDia(diaSeguinte(f.fim)))
          .order('id')
          .range(de, ate)
      ),
      supabase
        .from('comissoes_pagamentos')
        .select('profissional_id, valor, periodo_inicio')
        .gte('periodo_inicio', f.inicio)
        .lte('periodo_inicio', f.fim),
      carregarPacientes(),
    ]);
    falhou(profs.error, 'Cadastro de profissionais');
    falhou(realizados.error, 'Procedimentos realizados');
    const profissionais = (profs.data as ProfissionalRel[]) ?? [];
    const padrao = profissionais.find((p) => p.padrao) ?? null;
    const profDe = (id?: string | null) => profissionais.find((p) => p.id === id) ?? padrao;
    const pagamentos = (pagos.data as { profissional_id: string; valor: number }[] | null) ?? [];

    const detalhe = realizados.data
      .map((r) => {
        const prof = profDe(r.profissional_id);
        const pct = num(prof?.percentual_comissao);
        return {
          profId: prof?.id ?? '',
          data: r.realizado_em ? formatarDataISO(new Date(r.realizado_em)) : null,
          profissional: prof?.nome ?? 'Sem profissional',
          paciente: pacientes.get(r.paciente_id)?.nome ?? '',
          procedimento: extrairDadosProcedimento(r).titulo,
          dente: ehBocaToda(r.procedimento || '') ? null : r.numero_dente || null,
          valor: num(r.valor),
          pct,
          comissao: (num(r.valor) * pct) / 100,
        };
      })
      .filter((l) => !f.prestador || l.profissional === f.prestador)
      .sort((a, b) => a.profissional.localeCompare(b.profissional) || (a.data ?? '').localeCompare(b.data ?? ''));

    const ids = new Set(detalhe.map((d) => d.profId));
    for (const p of profissionais) if (p.ativo && (!f.prestador || p.nome === f.prestador)) ids.add(p.id);
    const resumo = [...ids].map((id) => {
      const prof = profissionais.find((p) => p.id === id);
      const itens = detalhe.filter((d) => d.profId === id);
      const comissao = soma(itens, (i) => i.comissao);
      const pago = soma(pagamentos.filter((p) => p.profissional_id === id), (p) => num(p.valor));
      return {
        profissional: prof?.nome ?? 'Sem profissional',
        qtd: itens.length,
        producao: soma(itens, (i) => i.valor),
        pct: num(prof?.percentual_comissao),
        comissao,
        pago,
        saldo: comissao - pago,
      };
    }).sort((a, b) => b.producao - a.producao);

    const t = {
      qtd: soma(resumo, (r) => r.qtd),
      producao: soma(resumo, (r) => r.producao),
      comissao: soma(resumo, (r) => r.comissao),
      pago: soma(resumo, (r) => r.pago),
    };
    return {
      indicadores: [
        { rotulo: 'Produção realizada', valor: moeda(t.producao) },
        { rotulo: 'Comissões devidas', valor: moeda(t.comissao), tom: 'alerta' },
        { rotulo: 'Comissões pagas', valor: moeda(t.pago), tom: 'positivo' },
        { rotulo: 'Saldo a pagar', valor: moeda(t.comissao - t.pago), tom: t.comissao - t.pago > 0.005 ? 'negativo' : undefined },
      ],
      avisos: ['Procedimentos sem profissional informado contam para o profissional padrão. Pagamentos considerados: os registrados em Comissões para meses dentro do período.'],
      secoes: [
        {
          titulo: 'Por profissional',
          colunas: [
            { chave: 'profissional', titulo: 'Profissional' },
            { chave: 'qtd', titulo: 'Procedimentos', tipo: 'numero' },
            { chave: 'producao', titulo: 'Produção', tipo: 'moeda' },
            { chave: 'pct', titulo: '% comissão', tipo: 'numero' },
            { chave: 'comissao', titulo: 'Comissão', tipo: 'moeda' },
            { chave: 'pago', titulo: 'Pago', tipo: 'moeda' },
            { chave: 'saldo', titulo: 'Saldo', tipo: 'moeda' },
          ],
          linhas: resumo,
          totais: { profissional: 'Total', ...t, saldo: t.comissao - t.pago },
        },
        {
          titulo: 'Procedimentos realizados',
          colunas: [
            { chave: 'data', titulo: 'Realizado em', tipo: 'data' },
            { chave: 'profissional', titulo: 'Profissional' },
            { chave: 'paciente', titulo: 'Paciente' },
            { chave: 'procedimento', titulo: 'Procedimento' },
            { chave: 'dente', titulo: 'Dente', tipo: 'numero' },
            COL_VALOR,
            { chave: 'comissao', titulo: 'Comissão', tipo: 'moeda' },
          ],
          linhas: detalhe,
          totais: { procedimento: 'Total', valor: t.producao, comissao: t.comissao },
        },
      ],
    };
  },
};

const livroCaixa: DefinicaoRelatorio = {
  id: 'livro-caixa',
  grupo: 'Financeiro',
  titulo: 'Livro-caixa (contabilidade e carnê-leão)',
  descricao: 'Extrato analítico de entradas e saídas com saldo, CPF do pagador e resumo mensal.',
  periodo: 'obrigatorio',
  periodoPadrao: 'mes',
  async gerar(f) {
    const [pags, lancs, pacientes, anterior] = await Promise.all([
      carregarPagamentos({ inicio: f.inicio, fim: f.fim }),
      carregarLancamentos({ inicio: f.inicio, fim: f.fim, status: 'PAGO' }),
      carregarPacientes(),
      saldoAnterior(f.inicio),
    ]);
    const movs = movimentosRealizados(pags, lancs);
    let saldo = anterior;
    const linhas: Linha[] = [
      { data: f.inicio, historico: 'Saldo anterior', saldo: anterior },
      ...movs.map((m) => {
        saldo += m.entrada - m.saida;
        const p = m.paciente_id ? pacientes.get(m.paciente_id) : undefined;
        return {
          data: m.data,
          historico: m.descricao,
          categoria: m.categoria,
          pessoa: p?.nome ?? '',
          cpf: p?.cpf ?? '',
          forma: m.forma,
          entrada: m.entrada || null,
          saida: m.saida || null,
          saldo,
        };
      }),
    ];

    const meses = contarPor(movs, (m) => m.data.slice(0, 7))
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([mes, itens]) => {
        const comCpf = (m: Movimento) => Boolean(m.paciente_id && pacientes.get(m.paciente_id)?.cpf?.trim());
        const pf = soma(itens.filter((m) => m.entrada && comCpf(m)), (m) => m.entrada);
        const semCpf = soma(itens.filter((m) => m.entrada && m.paciente_id && !comCpf(m)), (m) => m.entrada);
        const outras = soma(itens.filter((m) => m.entrada && !m.paciente_id), (m) => m.entrada);
        const despesas = soma(itens, (m) => m.saida);
        return { mes: rotuloMes(mes), pf, semCpf, outras, despesas, resultado: pf + semCpf + outras - despesas };
      });
    const entradas = soma(movs, (m) => m.entrada);
    const saidas = soma(movs, (m) => m.saida);
    return {
      indicadores: [
        { rotulo: 'Saldo anterior', valor: moeda(anterior) },
        { rotulo: 'Entradas', valor: moeda(entradas), tom: 'positivo' },
        { rotulo: 'Saídas', valor: moeda(saidas), tom: 'negativo' },
        { rotulo: 'Saldo final', valor: moeda(saldo), tom: saldo >= 0 ? 'positivo' : 'negativo' },
      ],
      avisos: [
        'Para o carnê-leão, as receitas de pessoa física precisam do CPF do pagador; confira com a contabilidade quais despesas são dedutíveis no livro-caixa.',
      ],
      secoes: [
        {
          titulo: 'Livro-caixa',
          colunas: [
            { chave: 'data', titulo: 'Data', tipo: 'data' },
            { chave: 'historico', titulo: 'Histórico' },
            { chave: 'categoria', titulo: 'Categoria' },
            { chave: 'pessoa', titulo: 'Paciente / pagador' },
            { chave: 'cpf', titulo: 'CPF' },
            { chave: 'forma', titulo: 'Forma' },
            { chave: 'entrada', titulo: 'Entrada', tipo: 'moeda' },
            { chave: 'saida', titulo: 'Saída', tipo: 'moeda' },
            { chave: 'saldo', titulo: 'Saldo', tipo: 'moeda' },
          ],
          linhas,
          totais: { historico: 'Total do período', entrada: entradas, saida: saidas, saldo },
        },
        {
          titulo: 'Resumo mensal (carnê-leão)',
          colunas: [
            { chave: 'mes', titulo: 'Mês' },
            { chave: 'pf', titulo: 'Receitas de pessoa física (com CPF)', tipo: 'moeda' },
            { chave: 'semCpf', titulo: 'Receitas de paciente sem CPF', tipo: 'moeda' },
            { chave: 'outras', titulo: 'Outras receitas', tipo: 'moeda' },
            { chave: 'despesas', titulo: 'Despesas', tipo: 'moeda' },
            { chave: 'resultado', titulo: 'Resultado', tipo: 'moeda' },
          ],
          linhas: meses,
          totais: {
            mes: 'Total',
            pf: soma(meses, (m) => m.pf),
            semCpf: soma(meses, (m) => m.semCpf),
            outras: soma(meses, (m) => m.outras),
            despesas: saidas,
            resultado: entradas - saidas,
          },
        },
      ],
    };
  },
};

interface AgendamentoRel {
  id: string;
  data: string;
  hora_inicio: string;
  duracao_minutos: number;
  paciente_id?: string | null;
  paciente_nome: string;
  procedimento: string;
  prestador: string;
  unidade: string;
  status: StatusAgendamento;
  confirmado_em?: string | null;
  confirmado_por?: string | null;
  lembrete_enviado_em?: string | null;
  lembrete_canal?: string | null;
}

const agendamentos: DefinicaoRelatorio = {
  id: 'agendamentos',
  grupo: 'Agendamentos',
  titulo: 'Agendamentos',
  descricao: 'Consultas do período filtradas por profissional, situação e motivo da consulta.',
  periodo: 'obrigatorio',
  periodoPadrao: 'mes',
  campos: ['prestador', 'statusAgenda', 'procedimento'],
  async gerar(f) {
    const { data, error } = await buscarTodos<AgendamentoRel>((de, ate) => {
      let q = supabase.from('agendamentos').select('*').gte('data', f.inicio).lte('data', f.fim);
      if (f.prestador) q = q.eq('prestador', f.prestador);
      if (f.status) q = q.eq('status', f.status);
      if (f.procedimento.trim()) q = q.ilike('procedimento', `%${f.procedimento.trim()}%`);
      return q.order('id').range(de, ate);
    });
    falhou(error, 'Agendamentos');
    const ordenados = [...data].sort(
      (a, b) => a.data.localeCompare(b.data) || a.hora_inicio.localeCompare(b.hora_inicio)
    );
    // Compromissos (curso, reunião...) bloqueiam a agenda mas não são consultas.
    const ehCompromisso = (i: AgendamentoRel) => (i.procedimento ?? '').startsWith('COMPROMISSO');
    const itens = ordenados.filter((i) => !ehCompromisso(i));
    const compromissos = ordenados.filter(ehCompromisso);
    const rotulo = (s: string) => ROTULO_STATUS_AGENDAMENTO[s as StatusAgendamento] ?? s;
    const conta = (s: StatusAgendamento) => itens.filter((i) => i.status === s).length;
    const comResultado = conta('ATENDIDO') + conta('FALTOU');
    const motivo = (i: AgendamentoRel) => i.procedimento?.trim() || 'Não informado';

    const porMotivo = contarPor(itens, motivo)
      .map(([m, ls]) => ({
        motivo: m,
        total: ls.length,
        atendidos: ls.filter((l) => l.status === 'ATENDIDO').length,
        faltas: ls.filter((l) => l.status === 'FALTOU').length,
        desmarcados: ls.filter((l) => l.status === 'DESMARCADO').length,
      }))
      .sort((a, b) => b.total - a.total);
    const porProfissional = contarPor(itens, (i) => i.prestador || 'Não informado')
      .map(([p, ls]) => ({
        profissional: p,
        total: ls.length,
        atendidos: ls.filter((l) => l.status === 'ATENDIDO').length,
        faltas: ls.filter((l) => l.status === 'FALTOU').length,
        desmarcados: ls.filter((l) => l.status === 'DESMARCADO').length,
        horas: Math.round((soma(ls.filter((l) => l.status !== 'DESMARCADO'), (l) => num(l.duracao_minutos)) / 60) * 10) / 10,
      }))
      .sort((a, b) => b.total - a.total);
    const colunasContagem: Coluna[] = [
      { chave: 'total', titulo: 'Total', tipo: 'numero' },
      { chave: 'atendidos', titulo: 'Atendidos', tipo: 'numero' },
      { chave: 'faltas', titulo: 'Faltas', tipo: 'numero' },
      { chave: 'desmarcados', titulo: 'Desmarcados', tipo: 'numero' },
    ];

    return {
      indicadores: [
        { rotulo: 'Consultas agendadas', valor: String(itens.length) },
        { rotulo: 'Atendidos', valor: String(conta('ATENDIDO')), tom: 'positivo' },
        { rotulo: 'Faltas', valor: String(conta('FALTOU')), tom: conta('FALTOU') ? 'negativo' : undefined },
        { rotulo: 'Desmarcados', valor: String(conta('DESMARCADO')), tom: 'alerta' },
        {
          rotulo: 'Taxa de faltas',
          valor: comResultado ? `${Math.round((conta('FALTOU') / comResultado) * 100)}%` : '—',
        },
      ],
      avisos: [],
      secoes: [
        {
          titulo: 'Consultas',
          colunas: [
            { chave: 'data', titulo: 'Data', tipo: 'data' },
            { chave: 'hora', titulo: 'Hora' },
            { chave: 'duracao', titulo: 'Minutos', tipo: 'numero' },
            { chave: 'paciente', titulo: 'Paciente' },
            { chave: 'motivo', titulo: 'Motivo / procedimento' },
            { chave: 'profissional', titulo: 'Profissional' },
            { chave: 'unidade', titulo: 'Unidade' },
            { chave: 'status', titulo: 'Situação' },
            { chave: 'confirmacao', titulo: 'Confirmação' },
          ],
          linhas: itens.map((i) => ({
            data: i.data,
            hora: i.hora_inicio?.slice(0, 5),
            duracao: num(i.duracao_minutos) || null,
            paciente: i.paciente_nome,
            motivo: motivo(i),
            profissional: i.prestador,
            unidade: i.unidade,
            status: rotulo(i.status),
            confirmacao: i.confirmado_em
              ? `${i.confirmado_por === 'PACIENTE' ? 'Paciente' : 'Equipe'} em ${dataHoraBR(i.confirmado_em)}`
              : i.lembrete_enviado_em
                ? `Lembrete enviado${i.lembrete_canal ? ` (${i.lembrete_canal})` : ''}`
                : '',
          })),
        },
        {
          titulo: 'Por motivo da consulta',
          colunas: [{ chave: 'motivo', titulo: 'Motivo / procedimento' }, ...colunasContagem],
          linhas: porMotivo,
        },
        {
          titulo: 'Por profissional',
          colunas: [
            { chave: 'profissional', titulo: 'Profissional' },
            ...colunasContagem,
            { chave: 'horas', titulo: 'Horas agendadas', tipo: 'numero' },
          ],
          linhas: porProfissional,
        },
        {
          titulo: 'Compromissos (agenda bloqueada)',
          colunas: [
            { chave: 'data', titulo: 'Data', tipo: 'data' },
            { chave: 'hora', titulo: 'Hora' },
            { chave: 'duracao', titulo: 'Minutos', tipo: 'numero' },
            { chave: 'motivo', titulo: 'Compromisso' },
            { chave: 'profissional', titulo: 'Profissional' },
            { chave: 'unidade', titulo: 'Unidade' },
          ],
          linhas: compromissos.map((i) => ({
            data: i.data,
            hora: i.hora_inicio?.slice(0, 5),
            duracao: num(i.duracao_minutos) || null,
            motivo: (i.procedimento ?? '').replace(/^COMPROMISSO\s*•\s*/, ''),
            profissional: i.prestador,
            unidade: i.unidade,
          })),
        },
      ],
    };
  },
};

function idade(nascimento?: string | null): number | null {
  if (!nascimento || !/^\d{4}-\d{2}-\d{2}/.test(nascimento)) return null;
  const n = new Date(`${nascimento.slice(0, 10)}T12:00:00`);
  const h = new Date();
  let i = h.getFullYear() - n.getFullYear();
  if (h.getMonth() < n.getMonth() || (h.getMonth() === n.getMonth() && h.getDate() < n.getDate())) i--;
  return i >= 0 && i < 130 ? i : null;
}

const pacientesRel: DefinicaoRelatorio = {
  id: 'pacientes',
  grupo: 'Pacientes e clínica',
  titulo: 'Pacientes (cadastro e histórico)',
  descricao: 'Dados cadastrais com histórico de consultas, faltas, tratamento realizado e pagamentos.',
  periodo: 'opcional',
  rotuloPeriodo: 'Cadastrados entre',
  periodoPadrao: 'mes',
  campos: ['convenio'],
  async gerar(f) {
    const [pacientes, convenios, ags, realizados, pags] = await Promise.all([
      carregarPacientes(),
      carregarConvenios(),
      buscarTodos<{ paciente_id: string | null; data: string; status: string }>((de, ate) =>
        supabase.from('agendamentos').select('paciente_id, data, status').not('paciente_id', 'is', null).order('id').range(de, ate)
      ),
      buscarTodos<{ paciente_id: string; valor: number }>((de, ate) =>
        supabase.from('odontograma_registros').select('paciente_id, valor').eq('status', 'REALIZADO').order('id').range(de, ate)
      ),
      carregarPagamentos(),
    ]);
    falhou(ags.error, 'Agendamentos');
    falhou(realizados.error, 'Procedimentos realizados');
    const h = hoje();
    const hist = new Map<string, { consultas: number; faltas: number; ultima: string; proxima: string; realizado: number; pago: number }>();
    const reg = (id: string) => {
      const r = hist.get(id) ?? { consultas: 0, faltas: 0, ultima: '', proxima: '', realizado: 0, pago: 0 };
      hist.set(id, r);
      return r;
    };
    for (const a of ags.data) {
      if (!a.paciente_id) continue;
      const r = reg(a.paciente_id);
      if (a.status === 'ATENDIDO') r.consultas++;
      if (a.status === 'FALTOU') r.faltas++;
      if (a.data < h && a.status === 'ATENDIDO' && a.data > r.ultima) r.ultima = a.data;
      if (a.data >= h && a.status !== 'DESMARCADO' && (!r.proxima || a.data < r.proxima)) r.proxima = a.data;
    }
    for (const x of realizados.data) reg(x.paciente_id).realizado += num(x.valor);
    for (const p of pags) reg(p.paciente_id).pago += num(p.valor);

    const filtroConv = f.convenio ? convenios.get(f.convenio) ?? f.convenio : '';
    const lista = [...pacientes.values()]
      .filter((p) => {
        if (f.usarPeriodo) {
          const c = p.criado_em ? formatarDataISO(new Date(p.criado_em)) : '';
          if (!c || c < f.inicio || c > f.fim) return false;
        }
        return !filtroConv || nomeConvenio(p, convenios) === filtroConv;
      })
      .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));

    const linhas = lista.map((p) => {
      const r = hist.get(p.id);
      return {
        nome: p.nome,
        cpf: p.cpf ?? '',
        nascimento: p.data_nascimento ?? null,
        idade: idade(p.data_nascimento),
        telefone: p.telefone ?? '',
        email: p.email ?? '',
        convenio: nomeConvenio(p, convenios),
        cadastro: p.criado_em ? formatarDataISO(new Date(p.criado_em)) : null,
        consultas: r?.consultas ?? 0,
        faltas: r?.faltas ?? 0,
        ultima: r?.ultima || null,
        proxima: r?.proxima || null,
        realizado: r?.realizado ?? 0,
        pago: r?.pago ?? 0,
      };
    });
    const semRetorno = linhas.filter((l) => !l.proxima && l.ultima && diasEntre(l.ultima, h) > 180).length;
    return {
      indicadores: [
        { rotulo: 'Pacientes', valor: String(linhas.length) },
        { rotulo: 'Com consulta marcada', valor: String(linhas.filter((l) => l.proxima).length), tom: 'positivo' },
        { rotulo: 'Sem retorno há +6 meses', valor: String(semRetorno), tom: semRetorno ? 'alerta' : undefined },
        { rotulo: 'Tratamento realizado', valor: moeda(soma(linhas, (l) => l.realizado)) },
        { rotulo: 'Pagamentos recebidos', valor: moeda(soma(linhas, (l) => l.pago)) },
      ],
      avisos: [],
      secoes: [
        {
          titulo: 'Pacientes',
          colunas: [
            { chave: 'nome', titulo: 'Nome' },
            { chave: 'cpf', titulo: 'CPF' },
            { chave: 'nascimento', titulo: 'Nascimento', tipo: 'data' },
            { chave: 'idade', titulo: 'Idade', tipo: 'numero' },
            { chave: 'telefone', titulo: 'Telefone' },
            { chave: 'email', titulo: 'E-mail' },
            { chave: 'convenio', titulo: 'Convênio' },
            { chave: 'cadastro', titulo: 'Cadastro', tipo: 'data' },
            { chave: 'consultas', titulo: 'Consultas atendidas', tipo: 'numero' },
            { chave: 'faltas', titulo: 'Faltas', tipo: 'numero' },
            { chave: 'ultima', titulo: 'Última consulta', tipo: 'data' },
            { chave: 'proxima', titulo: 'Próxima consulta', tipo: 'data' },
            { chave: 'realizado', titulo: 'Tratamento realizado', tipo: 'moeda' },
            { chave: 'pago', titulo: 'Pago', tipo: 'moeda' },
          ],
          linhas,
        },
      ],
    };
  },
};

interface ItemEstoqueRel {
  id: string;
  nome: string;
  categoria?: string | null;
  unidade: string;
  quantidade: number;
  quantidade_minima: number;
  custo_unitario?: number | null;
  fornecedor?: string | null;
  validade?: string | null;
  ativo: boolean;
}

const estoque: DefinicaoRelatorio = {
  id: 'estoque',
  grupo: 'Pacientes e clínica',
  titulo: 'Controle de estoque',
  descricao: 'Posição atual dos materiais (saldo, mínimo, valor, validade) e movimentações do período.',
  periodo: 'obrigatorio',
  rotuloPeriodo: 'Movimentações entre',
  periodoPadrao: 'mes',
  async gerar(f) {
    const [itensRes, movsRes] = await Promise.all([
      supabase.from('estoque_itens').select('*').eq('ativo', true).order('nome'),
      supabase
        .from('estoque_movimentos')
        .select('*')
        .gte('criado_em', inicioDoDia(f.inicio))
        .lt('criado_em', inicioDoDia(diaSeguinte(f.fim)))
        .order('criado_em'),
    ]);
    falhou(itensRes.error, 'Estoque');
    falhou(movsRes.error, 'Movimentações de estoque');
    const itens = (itensRes.data as ItemEstoqueRel[]) ?? [];
    const nomes = new Map(itens.map((i) => [i.id, i]));
    const h = hoje();
    const em30 = formatarDataISO(new Date(Date.now() + 30 * 86_400_000));
    const linhas = itens.map((i) => {
      const abaixo = num(i.quantidade) <= num(i.quantidade_minima);
      const vencido = i.validade && i.validade < h;
      const vence = i.validade && i.validade <= em30;
      return {
        nome: i.nome,
        categoria: i.categoria ?? '',
        unidade: i.unidade,
        quantidade: num(i.quantidade),
        minimo: num(i.quantidade_minima),
        situacao: [abaixo ? 'Repor' : '', vencido ? 'Vencido' : vence ? 'Vence em 30 dias' : ''].filter(Boolean).join(' · ') || 'OK',
        custo: i.custo_unitario == null ? null : num(i.custo_unitario),
        total: i.custo_unitario == null ? null : num(i.custo_unitario) * num(i.quantidade),
        fornecedor: i.fornecedor ?? '',
        validade: i.validade ?? null,
      };
    });
    const movs = ((movsRes.data as { item_id: string; tipo: string; quantidade: number; motivo?: string | null; criado_por?: string | null; criado_em: string }[]) ?? []).map((m) => ({
      em: m.criado_em,
      item: nomes.get(m.item_id)?.nome ?? '(item inativo)',
      tipo: m.tipo === 'ENTRADA' ? 'Entrada' : m.tipo === 'SAIDA' ? 'Saída' : 'Ajuste (novo saldo)',
      quantidade: num(m.quantidade),
      unidade: nomes.get(m.item_id)?.unidade ?? '',
      motivo: m.motivo ?? '',
      usuario: m.criado_por ?? '',
    }));
    const valorTotal = soma(linhas, (l) => l.total ?? 0);
    const repor = linhas.filter((l) => l.situacao.includes('Repor')).length;
    const validade = linhas.filter((l) => l.situacao.includes('Venc')).length;
    return {
      indicadores: [
        { rotulo: 'Itens ativos', valor: String(linhas.length) },
        { rotulo: 'Valor em estoque', valor: moeda(valorTotal) },
        { rotulo: 'Abaixo do mínimo', valor: String(repor), tom: repor ? 'negativo' : undefined },
        { rotulo: 'Vencidos / vencendo', valor: String(validade), tom: validade ? 'alerta' : undefined },
        { rotulo: 'Movimentações no período', valor: String(movs.length) },
      ],
      avisos: [],
      secoes: [
        {
          titulo: 'Posição atual',
          colunas: [
            { chave: 'nome', titulo: 'Item' },
            { chave: 'categoria', titulo: 'Categoria' },
            { chave: 'unidade', titulo: 'Unidade' },
            { chave: 'quantidade', titulo: 'Saldo', tipo: 'numero' },
            { chave: 'minimo', titulo: 'Mínimo', tipo: 'numero' },
            { chave: 'situacao', titulo: 'Situação' },
            { chave: 'custo', titulo: 'Custo unitário', tipo: 'moeda' },
            { chave: 'total', titulo: 'Valor em estoque', tipo: 'moeda' },
            { chave: 'fornecedor', titulo: 'Fornecedor' },
            { chave: 'validade', titulo: 'Validade', tipo: 'data' },
          ],
          linhas,
          totais: { nome: 'Total', total: valorTotal },
        },
        {
          titulo: 'Movimentações do período',
          colunas: [
            { chave: 'em', titulo: 'Data e hora', tipo: 'datahora' },
            { chave: 'item', titulo: 'Item' },
            { chave: 'tipo', titulo: 'Tipo' },
            { chave: 'quantidade', titulo: 'Quantidade', tipo: 'numero' },
            { chave: 'unidade', titulo: 'Unidade' },
            { chave: 'motivo', titulo: 'Motivo' },
            { chave: 'usuario', titulo: 'Usuário' },
          ],
          linhas: movs,
        },
      ],
    };
  },
};

const proteticos: DefinicaoRelatorio = {
  id: 'proteticos',
  grupo: 'Pacientes e clínica',
  titulo: 'Serviços protéticos (laboratórios)',
  descricao: 'Despesas com laboratório de prótese no período, pagas e pendentes.',
  periodo: 'obrigatorio',
  periodoPadrao: 'mes',
  async gerar(f) {
    const lancs = await carregarLancamentos({ inicio: f.inicio, fim: f.fim, tipo: 'DESPESA' });
    const ehProtetico = (l: Lancamento) => /labor|pr[oó]te/i.test(`${l.categoria} ${l.descricao}`);
    const linhas = lancs
      .filter(ehProtetico)
      .sort((a, b) => a.data_vencimento.localeCompare(b.data_vencimento))
      .map((l) => ({
        data: l.data_vencimento,
        descricao: l.descricao,
        categoria: l.categoria,
        forma: l.forma_pagamento,
        status: l.status === 'PAGO' ? 'Pago' : 'Pendente',
        valor: num(l.valor),
      }));
    const pago = soma(linhas.filter((l) => l.status === 'Pago'), (l) => l.valor);
    const pendente = soma(linhas.filter((l) => l.status !== 'Pago'), (l) => l.valor);
    return {
      indicadores: [
        { rotulo: 'Serviços', valor: String(linhas.length) },
        { rotulo: 'Pago', valor: moeda(pago), tom: 'positivo' },
        { rotulo: 'Pendente', valor: moeda(pendente), tom: pendente ? 'alerta' : undefined },
      ],
      avisos: [
        'Considera as despesas da categoria "Laboratório de Prótese" (ou com "laboratório"/"prótese" na descrição). Use a descrição para identificar o laboratório, o paciente e o trabalho.',
      ],
      secoes: [
        {
          titulo: 'Serviços protéticos',
          colunas: [
            { chave: 'data', titulo: 'Data', tipo: 'data' },
            { chave: 'descricao', titulo: 'Descrição' },
            { chave: 'categoria', titulo: 'Categoria' },
            { chave: 'forma', titulo: 'Forma' },
            { chave: 'status', titulo: 'Situação' },
            COL_VALOR,
          ],
          linhas,
          totais: { descricao: 'Total', valor: pago + pendente },
        },
      ],
    };
  },
};

export const RELATORIOS: DefinicaoRelatorio[] = [
  caixaDiario,
  fluxoCaixa,
  contasPagar,
  inadimplencia,
  recebimentosConvenios,
  comissoes,
  livroCaixa,
  agendamentos,
  pacientesRel,
  estoque,
  proteticos,
];

export const GRUPOS: Grupo[] = ['Financeiro', 'Agendamentos', 'Pacientes e clínica'];

/** Texto do período para cabeçalhos e nomes de arquivo. */
export function descreverPeriodo(def: DefinicaoRelatorio, f: Filtros): string {
  if (def.periodo === 'nenhum') return `Posição em ${dataBR(hoje())}`;
  if (def.periodo === 'ate') return `${def.rotuloPeriodo ?? 'Até'} ${dataBR(f.fim)}`;
  if (def.periodo === 'opcional' && !f.usarPeriodo) return 'Todos os registros';
  const rot = def.rotuloPeriodo ? `${def.rotuloPeriodo} ` : '';
  return f.inicio === f.fim ? `${rot}${dataBR(f.inicio)}` : `${rot}${dataBR(f.inicio)} a ${dataBR(f.fim)}`;
}
