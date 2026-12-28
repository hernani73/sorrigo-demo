// Horários de atendimento por profissional (tabela profissional_horarios, migração 20261231).
// Usados pela API externa para calcular horários livres. Sem nenhum horário: grade padrão.

export const DIAS_SEMANA = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];

export interface DiaAtendimento {
  atende: boolean;
  inicio1: string;
  fim1: string;
  /** Segundo turno (depois do almoço); vazio = só um turno. */
  inicio2: string;
  fim2: string;
}

export interface LinhaHorario {
  dia_semana: number;
  inicio: string;
  fim: string;
}

const PADRAO_UTIL: DiaAtendimento = { atende: true, inicio1: '08:00', fim1: '12:00', inicio2: '13:30', fim2: '18:00' };
const FOLGA: DiaAtendimento = { atende: false, inicio1: '08:00', fim1: '12:00', inicio2: '', fim2: '' };

/** Semana sugerida quando ainda não há nada cadastrado: segunda a sexta, com almoço. */
export function semanaSugerida(): DiaAtendimento[] {
  return DIAS_SEMANA.map((_, d) => (d >= 1 && d <= 5 ? { ...PADRAO_UTIL } : { ...FOLGA }));
}

export function linhasParaSemana(linhas: LinhaHorario[]): DiaAtendimento[] {
  if (linhas.length === 0) return semanaSugerida();
  return DIAS_SEMANA.map((_, d) => {
    const doDia = linhas.filter((l) => l.dia_semana === d).sort((a, b) => a.inicio.localeCompare(b.inicio));
    if (doDia.length === 0) return { ...FOLGA };
    return {
      atende: true,
      inicio1: doDia[0].inicio.slice(0, 5),
      fim1: doDia[0].fim.slice(0, 5),
      inicio2: doDia[1]?.inicio.slice(0, 5) ?? '',
      fim2: doDia[1]?.fim.slice(0, 5) ?? '',
    };
  });
}

/** Valida e converte a semana em linhas; devolve o erro em português se houver. */
export function semanaParaLinhas(semana: DiaAtendimento[]): { linhas: LinhaHorario[] } | { erro: string } {
  const linhas: LinhaHorario[] = [];
  for (let d = 0; d < 7; d++) {
    const s = semana[d];
    if (!s?.atende) continue;
    const nome = DIAS_SEMANA[d];
    if (!s.inicio1 || !s.fim1 || s.fim1 <= s.inicio1) return { erro: `${nome}: o fim do 1º turno precisa ser depois do início.` };
    linhas.push({ dia_semana: d, inicio: s.inicio1, fim: s.fim1 });
    if (s.inicio2 || s.fim2) {
      if (!s.inicio2 || !s.fim2 || s.fim2 <= s.inicio2) return { erro: `${nome}: preencha início e fim do 2º turno (fim depois do início).` };
      if (s.inicio2 < s.fim1) return { erro: `${nome}: o 2º turno precisa começar depois do fim do 1º.` };
      linhas.push({ dia_semana: d, inicio: s.inicio2, fim: s.fim2 });
    }
  }
  if (linhas.length === 0) return { erro: 'Marque ao menos um dia de atendimento.' };
  return { linhas };
}
