import { describe, expect, it } from 'vitest';
import { filaDeAvaliacoes, filaDeLembretes, normalizarLinkGoogle } from '@/lib/filaWhatsApp';
import type { StatusAgendamento } from '@/lib/agenda';

const ag = (hora: string, status: StatusAgendamento, tel: string | null, extra: object = {}) => ({
  hora_inicio: hora,
  status,
  pacientes: tel === null ? null : { telefone: tel },
  ...extra,
});

describe('filaDeLembretes', () => {
  it('pega só os agendados, em ordem de horário, separando quem não tem telefone', () => {
    const f = filaDeLembretes([
      ag('14:00', 'AGENDADO', '(15) 99999-0002'),
      ag('09:00', 'AGENDADO', '(15) 99999-0001', { lembrete_enviado_em: '2027-01-01T10:00:00Z' }),
      ag('10:00', 'CONFIRMADO', '(15) 99999-0003'),
      ag('11:00', 'AGENDADO', null),
      ag('12:00', 'DESMARCADO', '(15) 99999-0004'),
    ]);
    expect(f.itens.map((i) => i.hora_inicio)).toEqual(['09:00', '14:00']);
    expect(f.enviados).toBe(1);
    expect(f.semTelefone.map((i) => i.hora_inicio)).toEqual(['11:00']);
  });
});

describe('filaDeAvaliacoes', () => {
  it('pega só os atendidos e conta os já pedidos', () => {
    const f = filaDeAvaliacoes([
      ag('09:00', 'ATENDIDO', '15 99999-0001', { avaliacao_pedida_em: '2027-01-01T18:00:00Z' }),
      ag('10:00', 'ATENDIDO', '15 99999-0002'),
      ag('11:00', 'AGENDADO', '15 99999-0003'),
    ]);
    expect(f.itens).toHaveLength(2);
    expect(f.enviados).toBe(1);
  });
});

describe('normalizarLinkGoogle', () => {
  it('aceita links do Google e completa o https', () => {
    expect(normalizarLinkGoogle('https://g.page/r/AbCdEf/review')).toBe('https://g.page/r/AbCdEf/review');
    expect(normalizarLinkGoogle('g.page/r/AbCdEf/review')).toBe('https://g.page/r/AbCdEf/review');
    expect(normalizarLinkGoogle('https://search.google.com/local/writereview?placeid=XYZ')).toContain('writereview');
    expect(normalizarLinkGoogle('https://maps.app.goo.gl/abc123')).toBe('https://maps.app.goo.gl/abc123');
  });
  it('recusa outros domínios, http e lixo', () => {
    expect(normalizarLinkGoogle('https://exemplo.com/avaliar')).toBeNull();
    expect(normalizarLinkGoogle('http://g.page/r/abc')).toBeNull();
    expect(normalizarLinkGoogle('https://google.com.evil.com/x')).toBeNull();
    expect(normalizarLinkGoogle('https://g.page')).toBeNull();
    expect(normalizarLinkGoogle('')).toBeNull();
    expect(normalizarLinkGoogle('javascript:alert(1)')).toBeNull();
  });
});
