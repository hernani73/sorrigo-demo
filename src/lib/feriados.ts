// Feriados nacionais do Brasil (fixos e móveis), que a agenda marca como fechados sozinha.
// Feriados estaduais e municipais a clínica cadastra em Cadastros → Pausas e fechamentos.

export interface Feriado {
  data: string; // AAAA-MM-DD
  nome: string;
}

const iso = (d: Date) => d.toISOString().slice(0, 10);

/** Domingo de Páscoa (algoritmo de Meeus/Jones/Butcher), em UTC ao meio-dia. */
function pascoa(ano: number): Date {
  const a = ano % 19;
  const b = Math.floor(ano / 100);
  const c = ano % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31);
  const dia = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(ano, mes - 1, dia, 12));
}

function somar(d: Date, dias: number): Date {
  return new Date(d.getTime() + dias * 86_400_000);
}

/** Feriados nacionais do ano, em ordem de data. Inclui Carnaval e Corpus Christi (pontos facultativos). */
export function feriadosDoAno(ano: number): Feriado[] {
  const p = pascoa(ano);
  const fixo = (mmdd: string, nome: string): Feriado => ({ data: `${ano}-${mmdd}`, nome });
  const lista: Feriado[] = [
    fixo('01-01', 'Confraternização Universal'),
    { data: iso(somar(p, -48)), nome: 'Carnaval' },
    { data: iso(somar(p, -47)), nome: 'Carnaval' },
    { data: iso(somar(p, -2)), nome: 'Sexta-feira Santa' },
    fixo('04-21', 'Tiradentes'),
    fixo('05-01', 'Dia do Trabalho'),
    { data: iso(somar(p, 60)), nome: 'Corpus Christi' },
    fixo('09-07', 'Independência do Brasil'),
    fixo('10-12', 'Nossa Senhora Aparecida'),
    fixo('11-02', 'Finados'),
    fixo('11-15', 'Proclamação da República'),
  ];
  if (ano >= 2024) lista.push(fixo('11-20', 'Dia da Consciência Negra'));
  lista.push(fixo('12-25', 'Natal'));
  return lista.sort((a, b) => a.data.localeCompare(b.data));
}
