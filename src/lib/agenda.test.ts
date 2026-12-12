import { describe, expect, it } from 'vitest';
import {
  type Agendamento,
  conflitoDeHorario,
  distribuirColunas,
  linhaOcupada,
  posicaoNaGrade,
  duracaoAteLinha,
  formatarDataISO,
  formatarTelefoneWhatsApp,
  horaParaMinutos,
  mensagemAvaliacao,
  mensagemLembrete,
  minutosParaHora,
  ocupaHorario,
} from './agenda';

const consulta = {
  paciente_nome: 'Maria Aparecida Silva',
  data: '2026-12-03',
  hora_inicio: '14:30:00',
  prestador: 'Dr. Hernani',
  unidade: 'Clínica Principal',
};

describe('horários da grade', () => {
  it('converte hora em minutos, aceitando segundos do Postgres', () => {
    expect(horaParaMinutos('08:00')).toBe(480);
    expect(horaParaMinutos('14:30:00')).toBe(870);
    expect(horaParaMinutos('00:00')).toBe(0);
  });

  it('converte minutos em hora com zero à esquerda', () => {
    expect(minutosParaHora(480)).toBe('08:00');
    expect(minutosParaHora(870)).toBe('14:30');
    expect(minutosParaHora(65)).toBe('01:05');
  });

  it('ida e volta preservam o horário', () => {
    for (const h of ['08:00', '09:30', '12:45', '19:00']) {
      expect(minutosParaHora(horaParaMinutos(h))).toBe(h);
    }
  });

  it('formata a data no fuso local, sem pular para o dia seguinte à noite', () => {
    expect(formatarDataISO(new Date(2026, 0, 5))).toBe('2026-01-05');
    // 23h em São Paulo já é dia seguinte em UTC; o ISO deve continuar no dia local
    expect(formatarDataISO(new Date(2026, 11, 31, 23, 30))).toBe('2026-12-31');
  });
});

describe('ocupaHorario', () => {
  it('só agendamento desmarcado libera o horário', () => {
    expect(ocupaHorario({ status: 'AGENDADO' })).toBe(true);
    expect(ocupaHorario({ status: 'CONFIRMADO' })).toBe(true);
    expect(ocupaHorario({ status: 'ATENDIDO' })).toBe(true);
    expect(ocupaHorario({ status: 'FALTOU' })).toBe(true);
    expect(ocupaHorario({ status: 'DESMARCADO' })).toBe(false);
  });
});

describe('mensagens para o paciente', () => {
  it('lembrete usa o primeiro nome, data em português e hora sem segundos', () => {
    const texto = mensagemLembrete(consulta);
    expect(texto).toBe(
      'Olá Maria, lembramos da sua consulta odontológica com Dr. Hernani no dia 03/12/2026 às 14:30 (Clínica Principal). Podemos confirmar sua presença?'
    );
  });

  it('lembrete com link pede confirmação pelo link', () => {
    const texto = mensagemLembrete(consulta, 'https://exemplo.com/confirmar/abc');
    expect(texto).toContain('Por favor, confirme ou desmarque pelo link: https://exemplo.com/confirmar/abc');
    expect(texto).not.toContain('Podemos confirmar');
  });

  it('pedido de avaliação inclui clínica e link', () => {
    const texto = mensagemAvaliacao(consulta, 'SorriGo', 'https://g.page/r/abc');
    expect(texto.startsWith('Olá Maria! Aqui é da SorriGo')).toBe(true);
    expect(texto.endsWith('https://g.page/r/abc')).toBe(true);
  });
});

describe('formatarTelefoneWhatsApp', () => {
  it('acrescenta o código do Brasil', () => {
    expect(formatarTelefoneWhatsApp('(15) 99101-5380')).toBe('5515991015380');
  });

  it('não duplica o 55 e remove zeros de discagem', () => {
    expect(formatarTelefoneWhatsApp('+55 15 99101-5380')).toBe('5515991015380');
    expect(formatarTelefoneWhatsApp('015 99101-5380')).toBe('5515991015380');
  });

  it('devolve vazio sem número', () => {
    expect(formatarTelefoneWhatsApp('')).toBe('');
    expect(formatarTelefoneWhatsApp('---')).toBe('');
  });
});

describe('redimensionar arrastando a borda', () => {
  it('termina no fim da linha onde a borda foi solta', () => {
    expect(duracaoAteLinha('08:00:00', '08:00')).toBe(30);
    expect(duracaoAteLinha('08:00:00', '09:30')).toBe(120);
    expect(duracaoAteLinha('14:30', '15:00')).toBe(60);
  });

  it('não deixa terminar antes do fim da primeira linha', () => {
    expect(duracaoAteLinha('10:00', '08:00')).toBe(30);
    expect(duracaoAteLinha('10:15', '09:30')).toBe(15);
    expect(duracaoAteLinha('10:15', '11:00')).toBe(75);
  });

  const base = {
    id: 'a',
    data: '2026-12-03',
    hora_inicio: '09:00:00',
    prestador: 'Dr. Hernani',
  };
  const outro = (o: Partial<Agendamento>) =>
    ({ ...base, id: 'b', duracao_minutos: 30, status: 'AGENDADO', ...o }) as Agendamento;

  it('acha a consulta seguinte do mesmo prestador que ficaria sobreposta', () => {
    const seguinte = outro({ hora_inicio: '10:00:00' });
    expect(conflitoDeHorario(base, 60, [seguinte])).toBeUndefined();
    expect(conflitoDeHorario(base, 90, [seguinte])).toBe(seguinte);
  });

  it('ignora o próprio agendamento, outro prestador, outro dia e desmarcados', () => {
    const lista = [
      outro({ id: 'a', hora_inicio: '09:30' }),
      outro({ prestador: 'Dra. Ana', hora_inicio: '09:30' }),
      outro({ data: '2026-12-04', hora_inicio: '09:30' }),
      outro({ status: 'DESMARCADO', hora_inicio: '09:30' }),
    ];
    expect(conflitoDeHorario(base, 120, lista)).toBeUndefined();
  });
});

describe('posicaoNaGrade', () => {
  const base = { status: 'AGENDADO' as const };
  it('ocupa as linhas de acordo com a duração', () => {
    expect(posicaoNaGrade({ ...base, hora_inicio: '09:00', duracao_minutos: 90 })).toEqual({ topo: 2, linhas: 3 });
  });
  it('encosta na borda quando passa dos limites da grade', () => {
    expect(posicaoNaGrade({ ...base, hora_inicio: '07:00', duracao_minutos: 30 })).toEqual({ topo: 0, linhas: 1 });
    expect(posicaoNaGrade({ ...base, hora_inicio: '19:00', duracao_minutos: 120 })).toEqual({ topo: 22, linhas: 1 });
  });
  it('desmarcado vira bloco de uma linha e não ocupa o horário', () => {
    const ag = { hora_inicio: '09:00', duracao_minutos: 90, status: 'DESMARCADO' as const };
    expect(posicaoNaGrade(ag).linhas).toBe(1);
    expect(linhaOcupada(ag, '09:00')).toBe(false);
  });
  it('linhaOcupada cobre todas as linhas do bloco', () => {
    const ag = { ...base, hora_inicio: '09:00', duracao_minutos: 60 };
    expect(['08:30', '09:00', '09:30', '10:00'].map((h) => linhaOcupada(ag, h))).toEqual([false, true, true, false]);
  });
});

describe('distribuirColunas', () => {
  const mk = (id: string, hora_inicio: string, duracao_minutos: number) => ({
    id,
    hora_inicio,
    duracao_minutos,
    status: 'AGENDADO' as const,
  });
  it('blocos separados ficam em coluna única', () => {
    const r = distribuirColunas([mk('a', '09:00', 30), mk('b', '10:00', 30)]);
    expect(r.get('a')).toEqual({ coluna: 0, colunas: 1 });
    expect(r.get('b')).toEqual({ coluna: 0, colunas: 1 });
  });
  it('sobrepostos ficam lado a lado e reaproveitam coluna livre', () => {
    const r = distribuirColunas([mk('a', '09:00', 90), mk('b', '09:30', 30), mk('c', '10:00', 30)]);
    expect(r.get('a')).toEqual({ coluna: 0, colunas: 2 });
    expect(r.get('b')).toEqual({ coluna: 1, colunas: 2 });
    expect(r.get('c')).toEqual({ coluna: 1, colunas: 2 });
  });
});
