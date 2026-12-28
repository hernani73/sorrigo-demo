import { describe, expect, it } from 'vitest';
import { bloqueioExclusao, novoFimDoTeste, totais, validarAcao } from './adminClinicas';

const ID = '123e4567-e89b-12d3-a456-426614174000';

describe('validarAcao', () => {
  it('aceita ações válidas', () => {
    expect(validarAcao({ acao: 'nome', nome: '  Clínica Nova ' })).toEqual({ ok: { acao: 'nome', nome: 'Clínica Nova' } });
    expect(validarAcao({ acao: 'plano', plano: 'consultorio' })).toEqual({ ok: { acao: 'plano', plano: 'consultorio' } });
    expect(validarAcao({ acao: 'status', status: 'suspensa' })).toEqual({ ok: { acao: 'status', status: 'suspensa' } });
    expect(validarAcao({ acao: 'teste', dias: 7 })).toEqual({ ok: { acao: 'teste', dias: 7 } });
    expect(validarAcao({ acao: 'membro', userId: ID, ativo: false })).toEqual({ ok: { acao: 'membro', userId: ID, ativo: false } });
  });
  it('recusa valores inválidos', () => {
    expect('erro' in validarAcao(null)).toBe(true);
    expect('erro' in validarAcao({ acao: 'nome', nome: 'a' })).toBe(true);
    expect('erro' in validarAcao({ acao: 'plano', plano: 'vip' })).toBe(true);
    expect('erro' in validarAcao({ acao: 'status', status: 'x' })).toBe(true);
    expect('erro' in validarAcao({ acao: 'teste', dias: 0 })).toBe(true);
    expect('erro' in validarAcao({ acao: 'teste', dias: 1.5 })).toBe(true);
    expect('erro' in validarAcao({ acao: 'teste', dias: 400 })).toBe(true);
    expect('erro' in validarAcao({ acao: 'membro', userId: 'abc', ativo: true })).toBe(true);
    expect('erro' in validarAcao({ acao: 'membro', userId: ID })).toBe(true);
    expect('erro' in validarAcao({ acao: 'membro', userId: ID, papel: 'dono' })).toBe(true);
    expect('erro' in validarAcao({ acao: 'apagar' })).toBe(true);
  });
});

describe('novoFimDoTeste', () => {
  const agora = new Date('2026-12-10T12:00:00Z');
  it('soma ao fim atual se ainda não venceu', () => {
    expect(novoFimDoTeste('2026-12-12T12:00:00Z', 7, agora).toISOString()).toBe('2026-12-19T12:00:00.000Z');
  });
  it('conta a partir de hoje se já venceu ou não há data', () => {
    expect(novoFimDoTeste('2026-12-01T00:00:00Z', 3, agora).toISOString()).toBe('2026-12-13T12:00:00.000Z');
    expect(novoFimDoTeste(null, 3, agora).toISOString()).toBe('2026-12-13T12:00:00.000Z');
  });
});

describe('bloqueioExclusao', () => {
  const agora = new Date('2026-12-10T12:00:00Z');
  const recente = '2026-12-10T08:00:00Z';
  it('protege a clínica principal', () => {
    expect(bloqueioExclusao({ slug: 'hgsodonto', status: 'cancelada' }, recente, agora)).toMatch(/principal/);
  });
  it('exige cancelada ou suspensa', () => {
    expect(bloqueioExclusao({ slug: 'x', status: 'ativa' }, recente, agora)).toMatch(/Cancelada ou Suspensa/);
  });
  it('exige backup nas últimas 24 horas', () => {
    expect(bloqueioExclusao({ slug: 'x', status: 'cancelada' }, null, agora)).toMatch(/backup/);
    expect(bloqueioExclusao({ slug: 'x', status: 'cancelada' }, '2026-12-08T00:00:00Z', agora)).toMatch(/backup/);
  });
  it('libera quando tudo confere, para qualquer clínica', () => {
    expect(bloqueioExclusao({ slug: 'qualquer-uma', status: 'suspensa' }, recente, agora)).toBeNull();
  });
});

describe('totais', () => {
  it('conta por situação, receita e testes vencendo', () => {
    const agora = new Date('2026-12-10T12:00:00Z');
    const r = totais(
      [
        { status: 'ativa', plano: 'essencial', trial_ends_at: null, tem_assinatura: true },
        { status: 'ativa', plano: 'sistema_site', trial_ends_at: null, tem_assinatura: false },
        { status: 'trial', plano: 'essencial', trial_ends_at: '2026-12-11T12:00:00Z' },
        { status: 'trial', plano: 'essencial', trial_ends_at: '2026-12-30T12:00:00Z' },
      ],
      { essencial: 89, consultorio: 149, sistema_site: 249 },
      agora
    );
    expect(r).toEqual({ total: 4, porStatus: { ativa: 2, trial: 2 }, pagantes: 1, receitaMensal: 89, testesVencendo: 1 });
  });
});

describe('ia: validarAcao e resumirUsoIA', () => {
  it('aceita ligar/desligar e limite; limite null volta ao padrão', async () => {
    const { validarAcao } = await import('./adminClinicas');
    expect(validarAcao({ acao: 'ia', ativa: false })).toEqual({ ok: { acao: 'ia', ativa: false } });
    expect(validarAcao({ acao: 'ia', limite: 50 })).toEqual({ ok: { acao: 'ia', limite: 50 } });
    expect(validarAcao({ acao: 'ia', limite: null })).toEqual({ ok: { acao: 'ia', limite: null } });
  });
  it('recusa corpo vazio, limite negativo e ativa não booleana', async () => {
    const { validarAcao } = await import('./adminClinicas');
    expect('erro' in validarAcao({ acao: 'ia' })).toBe(true);
    expect('erro' in validarAcao({ acao: 'ia', limite: -1 })).toBe(true);
    expect('erro' in validarAcao({ acao: 'ia', ativa: 'sim' })).toBe(true);
  });
  it('resume 24h, 30 dias, tokens e função', async () => {
    const { resumirUsoIA } = await import('./adminClinicas');
    const agora = new Date('2026-12-15T12:00:00Z');
    const r = resumirUsoIA(
      [
        { funcao: 'clinico_alertas', status: 'ok', tokens_entrada: 10, tokens_saida: 5, criado_em: '2026-12-15T10:00:00Z' },
        { funcao: 'clinico_alertas', status: 'requisicao', tokens_entrada: 0, tokens_saida: 0, criado_em: '2026-12-15T09:00:00Z' },
        { funcao: 'recepcao_mensagem', status: 'ok', tokens_entrada: 20, tokens_saida: 1, criado_em: '2026-12-01T09:00:00Z' },
      ],
      agora
    );
    expect(r.ultimas24h).toEqual({ ok: 1, erros: 1 });
    expect(r.ultimos30dias).toEqual({ ok: 2, erros: 1, tokensEntrada: 30, tokensSaida: 6 });
    expect(r.porFuncao).toEqual({ clinico_alertas: 1, recepcao_mensagem: 1 });
  });
});

describe('dados: validarAcao', () => {
  it('aceita endereço parcial e normaliza UF', async () => {
    const { validarAcao } = await import('./adminClinicas');
    expect(validarAcao({ acao: 'dados', dados: { cidade: ' Santos ', uf: 'sp', cep: '11010-000' } })).toEqual({
      ok: { acao: 'dados', dados: { cidade: 'Santos', uf: 'SP', cep: '11010-000' } },
    });
  });
  it('recusa UF, CEP e corpo inválidos', async () => {
    const { validarAcao } = await import('./adminClinicas');
    expect('erro' in validarAcao({ acao: 'dados', dados: { uf: 'SPP' } })).toBe(true);
    expect('erro' in validarAcao({ acao: 'dados', dados: { cep: '123' } })).toBe(true);
    expect('erro' in validarAcao({ acao: 'dados', dados: {} })).toBe(true);
    expect('erro' in validarAcao({ acao: 'dados', dados: { cidade: 5 } })).toBe(true);
  });
});

describe('validarMotivoSuporte', () => {
  it('exige motivo escrito', async () => {
    const { validarMotivoSuporte } = await import('./adminClinicas');
    expect('erro' in validarMotivoSuporte('')).toBe(true);
    expect('erro' in validarMotivoSuporte('curto')).toBe(true);
    expect('erro' in validarMotivoSuporte(5)).toBe(true);
    expect(validarMotivoSuporte('  chamado 123: agenda vazia  ')).toEqual({ ok: 'chamado 123: agenda vazia' });
  });
});
