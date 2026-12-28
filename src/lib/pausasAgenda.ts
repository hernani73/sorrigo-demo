// Pausas e fechamentos da agenda (tabela agenda_pausas, migração 20261215).
// Funções puras: usadas pela agenda (faixas e aviso ao marcar), pela tela de cadastro e pela
// API externa (o robô não oferece horários em pausa).

import { feriadosDoAno } from '@/lib/feriados';

export const DIAS_CURTOS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

/** Motivos prontos: escolher um já preenche o resto do formulário com o mais comum. */
export const MOTIVOS: { motivo: string; tipo: TipoPausa; diaTodo: boolean }[] = [
  { motivo: 'Almoço', tipo: 'semanal', diaTodo: false },
  { motivo: 'Reunião', tipo: 'semanal', diaTodo: false },
  { motivo: 'Férias', tipo: 'datas', diaTodo: true },
  { motivo: 'Doença', tipo: 'datas', diaTodo: true },
  { motivo: 'Viagem', tipo: 'datas', diaTodo: true },
  { motivo: 'Curso ou congresso', tipo: 'datas', diaTodo: true },
  { motivo: 'Feriado', tipo: 'datas', diaTodo: true },
];

export type TipoPausa = 'semanal' | 'datas';

export interface Pausa {
  id: string;
  profissional_id: string | null; // null = a clínica toda
  motivo: string;
  tipo: TipoPausa;
  dias_semana: number[] | null;
  data_inicio: string | null; // AAAA-MM-DD
  data_fim: string | null;
  inicio: string | null; // HH:MM[:SS]; null = o dia todo
  fim: string | null;
  observacao?: string | null;
}

/** Trecho de um dia em pausa. diaTodo = a agenda fica fechada o dia inteiro. */
export interface TrechoPausa {
  id: string;
  motivo: string;
  profissional_id: string | null;
  inicio: string; // HH:MM
  fim: string; // HH:MM
  diaTodo: boolean;
}

const hm = (t: string) => t.slice(0, 5);
const min = (t: string) => {
  const [h, m] = hm(t).split(':').map(Number);
  return h * 60 + m;
};
const paraHora = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

function diaDaSemana(data: string): number {
  return new Date(`${data}T12:00:00Z`).getUTCDay();
}

/**
 * Soma às pausas cadastradas os feriados nacionais (dia todo, clínica toda) dos anos pedidos.
 * Um feriado que a clínica já cadastrou (fechamento do dia todo da clínica toda) não se repete.
 */
export function comFeriados(pausas: Pausa[], anos: number[]): Pausa[] {
  const jaFechado = (data: string) =>
    pausas.some(
      (p) =>
        p.profissional_id === null && p.tipo === 'datas' && !p.inicio && !p.fim &&
        !!p.data_inicio && !!p.data_fim && data >= p.data_inicio && data <= p.data_fim
    );
  const extras: Pausa[] = [];
  for (const ano of anos) {
    for (const f of feriadosDoAno(ano)) {
      if (jaFechado(f.data)) continue;
      extras.push({
        id: `feriado-${f.data}`,
        profissional_id: null,
        motivo: `Feriado: ${f.nome}`,
        tipo: 'datas',
        dias_semana: null,
        data_inicio: f.data,
        data_fim: f.data,
        inicio: null,
        fim: null,
      });
    }
  }
  return [...pausas, ...extras];
}

/** Anos que a agenda precisa conhecer para uma data: o do dia e os vizinhos (semana na virada do ano). */
export const anosAoRedor = (data: string): number[] => {
  const a = Number(data.slice(0, 4));
  return [a - 1, a, a + 1];
};

/** A pausa vale para este dentista? (as da clínica toda valem para todos) */
export function valeParaProfissional(p: Pick<Pausa, 'profissional_id'>, profissionalId: string | null): boolean {
  return p.profissional_id === null || (profissionalId !== null && p.profissional_id === profissionalId);
}

/** Trechos em pausa num dia. Com profissionalId, só os que valem para ele; com null, todos. */
export function pausasDoDia(pausas: Pausa[], data: string, profissionalId?: string | null): TrechoPausa[] {
  const dia = diaDaSemana(data);
  const saida: TrechoPausa[] = [];
  for (const p of pausas) {
    if (profissionalId !== undefined && !valeParaProfissional(p, profissionalId)) continue;
    const vale =
      p.tipo === 'semanal'
        ? (p.dias_semana ?? []).includes(dia)
        : !!p.data_inicio && !!p.data_fim && data >= p.data_inicio && data <= p.data_fim;
    if (!vale) continue;
    const diaTodo = !p.inicio || !p.fim;
    saida.push({
      id: p.id,
      motivo: p.motivo,
      profissional_id: p.profissional_id,
      inicio: diaTodo ? '00:00' : hm(p.inicio!),
      fim: diaTodo ? '23:59' : hm(p.fim!),
      diaTodo,
    });
  }
  // Dia fechado para a clínica toda (feriado, recesso): não sobram faixas de almoço e reunião por cima.
  const fechadoTodos = saida.some((t) => t.diaTodo && t.profissional_id === null);
  const visiveis = fechadoTodos ? saida.filter((t) => t.diaTodo) : saida;
  return visiveis.sort((a, b) => a.inicio.localeCompare(b.inicio));
}

/** Tira os trechos em pausa do expediente (lista de intervalos HH:MM). */
export function tirarPausas<T extends { inicio: string; fim: string }>(
  expediente: T[],
  trechos: Pick<TrechoPausa, 'inicio' | 'fim'>[]
): { inicio: string; fim: string }[] {
  let partes = expediente.map((e) => [min(e.inicio), min(e.fim)] as [number, number]);
  for (const t of trechos) {
    const [pi, pf] = [min(t.inicio), t.fim === '23:59' ? 24 * 60 : min(t.fim)];
    partes = partes.flatMap(([a, b]) => {
      if (pf <= a || pi >= b) return [[a, b] as [number, number]];
      const resto: [number, number][] = [];
      if (pi > a) resto.push([a, pi]);
      if (pf < b) resto.push([pf, b]);
      return resto;
    });
  }
  return partes.filter(([a, b]) => b > a).map(([a, b]) => ({ inicio: paraHora(a), fim: paraHora(b) }));
}

/** Primeiro trecho de pausa que se sobrepõe a uma consulta (início HH:MM e duração em minutos). */
export function pausaNoHorario(trechos: TrechoPausa[], inicio: string, duracao: number): TrechoPausa | null {
  const a = min(inicio);
  const b = a + duracao;
  return trechos.find((t) => a < (t.fim === '23:59' ? 24 * 60 : min(t.fim)) && b > min(t.inicio)) ?? null;
}

// ---------------------------------------------------------------- texto e formulário

const dataBR = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

/** Lista dias como "seg a sex", "seg, qua e sex", "todos os dias". */
export function descreverDias(dias: number[]): string {
  const d = [...new Set(dias)].sort((a, b) => a - b);
  if (d.length === 7) return 'todos os dias';
  const nomes = d.map((x) => DIAS_CURTOS[x].toLowerCase());
  const seguidos = d.length >= 3 && d.every((x, i) => i === 0 || x === d[i - 1] + 1);
  if (seguidos) return `${nomes[0]} a ${nomes[nomes.length - 1]}`;
  return nomes.length === 1 ? nomes[0] : `${nomes.slice(0, -1).join(', ')} e ${nomes[nomes.length - 1]}`;
}

/** Frase da pausa, para a lista: "toda semana, seg a sex, das 12:00 às 14:00". */
export function descreverQuando(p: Pick<Pausa, 'tipo' | 'dias_semana' | 'data_inicio' | 'data_fim' | 'inicio' | 'fim'>): string {
  const horas = p.inicio && p.fim ? `das ${hm(p.inicio)} às ${hm(p.fim)}` : 'o dia todo';
  if (p.tipo === 'semanal') return `toda semana, ${descreverDias(p.dias_semana ?? [])}, ${horas}`;
  const datas =
    p.data_inicio === p.data_fim ? `em ${dataBR(p.data_inicio!)}` : `de ${dataBR(p.data_inicio!)} até ${dataBR(p.data_fim!)}`;
  return `${datas}, ${horas}`;
}

export interface FormPausa {
  motivo: string;
  profissional_id: string; // '' = a clínica toda
  tipo: TipoPausa;
  dias_semana: number[];
  data_inicio: string;
  data_fim: string;
  diaTodo: boolean;
  inicio: string;
  fim: string;
  observacao: string;
}

export function formVazio(hoje: string): FormPausa {
  return {
    motivo: 'Almoço',
    profissional_id: '',
    tipo: 'semanal',
    dias_semana: [1, 2, 3, 4, 5],
    data_inicio: hoje,
    data_fim: hoje,
    diaTodo: false,
    inicio: '12:00',
    fim: '14:00',
    observacao: '',
  };
}

/** Confere o formulário e devolve a linha para gravar, ou o erro em português simples. */
export function formParaLinha(f: FormPausa): { linha: Omit<Pausa, 'id'> } | { erro: string } {
  const motivo = f.motivo.trim();
  if (!motivo) return { erro: 'Escreva o motivo (ex.: Almoço, Férias).' };
  if (motivo.length > 80) return { erro: 'O motivo pode ter no máximo 80 letras.' };
  const semHora = f.tipo === 'datas' && f.diaTodo;
  if (!semHora) {
    if (!f.inicio || !f.fim) return { erro: 'Preencha a hora de início e a hora de fim.' };
    if (f.fim <= f.inicio) return { erro: 'A hora de fim precisa ser depois da hora de início.' };
  }
  if (f.tipo === 'semanal') {
    if (f.dias_semana.length === 0) return { erro: 'Marque pelo menos um dia da semana.' };
  } else {
    if (!f.data_inicio || !f.data_fim) return { erro: 'Preencha as datas.' };
    if (f.data_fim < f.data_inicio) return { erro: 'A data final precisa ser igual ou depois da data inicial.' };
    const dias = (Date.parse(f.data_fim) - Date.parse(f.data_inicio)) / 86_400_000;
    if (dias > 366) return { erro: 'O período pode ter no máximo 1 ano.' };
  }
  return {
    linha: {
      motivo,
      profissional_id: f.profissional_id || null,
      tipo: f.tipo,
      dias_semana: f.tipo === 'semanal' ? [...new Set(f.dias_semana)].sort((a, b) => a - b) : null,
      data_inicio: f.tipo === 'datas' ? f.data_inicio : null,
      data_fim: f.tipo === 'datas' ? f.data_fim : null,
      inicio: semHora ? null : f.inicio,
      fim: semHora ? null : f.fim,
      observacao: f.observacao.trim() || null,
    },
  };
}

export function pausaParaForm(p: Pausa, hoje: string): FormPausa {
  return {
    motivo: p.motivo,
    profissional_id: p.profissional_id ?? '',
    tipo: p.tipo,
    dias_semana: p.dias_semana ?? [1, 2, 3, 4, 5],
    data_inicio: p.data_inicio ?? hoje,
    data_fim: p.data_fim ?? hoje,
    diaTodo: !p.inicio,
    inicio: p.inicio ? hm(p.inicio) : '12:00',
    fim: p.fim ? hm(p.fim) : '14:00',
    observacao: p.observacao ?? '',
  };
}

/** Já terminou? (fechamento por datas que ficou no passado) */
export function pausaPassada(p: Pick<Pausa, 'tipo' | 'data_fim'>, hoje: string): boolean {
  return p.tipo === 'datas' && !!p.data_fim && p.data_fim < hoje;
}
