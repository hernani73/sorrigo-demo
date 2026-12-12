import { describe, it, expect, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';

vi.mock('server-only', () => ({}));

const { avaliarLimite, ipDaRequisicao, mensagemLimite, registrarTentativaCadastro } = await import('./limiteCadastro');

const MIN = 60 * 1000;
const HORA = 60 * MIN;
const AGORA = Date.parse('2026-12-10T12:00:00Z');

describe('avaliarLimite', () => {
  it('libera até 4 tentativas na hora', () => {
    expect(avaliarLimite([AGORA - 50 * MIN, AGORA - 30 * MIN, AGORA - 10 * MIN, AGORA - MIN], AGORA)).toEqual({ liberado: true });
  });

  it('bloqueia a 6ª na mesma hora até a mais antiga das 5 sair da janela', () => {
    const t = [50, 40, 30, 20, 10].map((m) => AGORA - m * MIN);
    const av = avaliarLimite(t, AGORA);
    expect(av).toEqual({ liberado: false, esperarSegundos: 10 * 60, texto: 'na última hora' });
  });

  it('tentativas antigas não contam', () => {
    const t = [5, 4, 3, 2, 1].map((h) => AGORA - h * HORA - MIN);
    expect(avaliarLimite(t, AGORA).liberado).toBe(true);
  });

  it('10 no dia bloqueiam mesmo espaçadas, e vale a espera maior', () => {
    const t = Array.from({ length: 10 }, (_, i) => AGORA - (20 - i * 2) * HORA);
    const av = avaliarLimite(t, AGORA);
    expect(av.liberado).toBe(false);
    if (!av.liberado) {
      expect(av.texto).toBe('nas últimas 24 horas');
      expect(av.esperarSegundos).toBe(4 * 60 * 60);
    }
  });
});

describe('ipDaRequisicao', () => {
  it('usa o primeiro IP do x-forwarded-for, depois x-real-ip', () => {
    expect(ipDaRequisicao(new Request('http://x', { headers: { 'x-forwarded-for': '1.2.3.4, 10.0.0.1' } }))).toBe('1.2.3.4');
    expect(ipDaRequisicao(new Request('http://x', { headers: { 'x-real-ip': '5.6.7.8' } }))).toBe('5.6.7.8');
    expect(ipDaRequisicao(new Request('http://x'))).toBeNull();
  });
});

describe('mensagemLimite', () => {
  it('fala em minutos ou horas', () => {
    expect(mensagemLimite({ liberado: false, esperarSegundos: 600, texto: 'na última hora' })).toContain('10 minutos');
    expect(mensagemLimite({ liberado: false, esperarSegundos: 4 * 3600, texto: 'nas últimas 24 horas' })).toContain('4 horas');
  });
});

/** Supabase falso: guarda as linhas de tentativas_cadastro, ou finge que a tabela não existe. */
function supabaseFalso(tabelaExiste = true) {
  const linhas: { ip_hash: string; criado_em: string }[] = [];
  const ausente = { data: null, error: { code: '42P01', message: 'relation does not exist' } };
  const from = () => ({
    select: () => ({
      eq: (_c: string, hash: string) => ({
        gte: async (_c2: string, desde: string) =>
          tabelaExiste
            ? { data: linhas.filter((l) => l.ip_hash === hash && l.criado_em >= desde), error: null }
            : ausente,
      }),
    }),
    insert: async (l: { ip_hash: string }) => {
      linhas.push({ ip_hash: l.ip_hash, criado_em: new Date().toISOString() });
      return { error: null };
    },
    delete: () => ({ lt: () => Promise.resolve({ error: null }) }),
  });
  return { cliente: { from } as unknown as SupabaseClient, linhas };
}

describe('registrarTentativaCadastro', () => {
  it('registra cada tentativa sem guardar o IP e bloqueia a 6ª', async () => {
    const { cliente, linhas } = supabaseFalso();
    for (let i = 0; i < 5; i++) expect((await registrarTentativaCadastro(cliente, '9.9.9.9')).liberado).toBe(true);
    expect(linhas).toHaveLength(5);
    expect(linhas[0].ip_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(linhas)).not.toContain('9.9.9.9');
    expect((await registrarTentativaCadastro(cliente, '9.9.9.9')).liberado).toBe(false);
    expect(linhas).toHaveLength(5);
    // Outra rede não é afetada.
    expect((await registrarTentativaCadastro(cliente, '8.8.8.8')).liberado).toBe(true);
  });

  it('sem IP não limita', async () => {
    const { cliente, linhas } = supabaseFalso();
    expect((await registrarTentativaCadastro(cliente, null)).liberado).toBe(true);
    expect(linhas).toHaveLength(0);
  });

  it('sem a tabela (migration não rodada) ainda limita, em memória', async () => {
    const { cliente } = supabaseFalso(false);
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    for (let i = 0; i < 5; i++) expect((await registrarTentativaCadastro(cliente, '7.7.7.7')).liberado).toBe(true);
    expect((await registrarTentativaCadastro(cliente, '7.7.7.7')).liberado).toBe(false);
  });
});
