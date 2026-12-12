import { describe, expect, it } from 'vitest';
import { bloqueioAlteracao, papelParaGravar, validarAlteracaoMembro, validarMembroNovo } from './membrosClinica';

const A = '11111111-1111-1111-1111-111111111111';
const B = '22222222-2222-2222-2222-222222222222';
const C = '33333333-3333-3333-3333-333333333333';

describe('validarMembroNovo', () => {
  it('aceita nome, e-mail, papel e senha provisória forte', () => {
    expect(
      validarMembroNovo({ nome: ' Ana ', email: 'Ana@Clinica.com.br', papel: 'recepcao', senha: 'Provisoria2026' })
    ).toEqual({ ok: { nome: 'Ana', email: 'ana@clinica.com.br', papel: 'recepcao', senha: 'Provisoria2026' } });
  });
  it('recusa dados inválidos', () => {
    expect(validarMembroNovo({ nome: 'A', email: 'a@b.com', papel: 'dentista', senha: 'Provisoria2026' })).toHaveProperty('erro');
    expect(validarMembroNovo({ nome: 'Ana', email: 'ana', papel: 'dentista', senha: 'Provisoria2026' })).toHaveProperty('erro');
    expect(validarMembroNovo({ nome: 'Ana', email: 'a@b.com', papel: 'equipe', senha: 'Provisoria2026' })).toHaveProperty('erro');
    expect(validarMembroNovo({ nome: 'Ana', email: 'a@b.com', papel: 'dentista', senha: '123' })).toMatchObject({
      erro: expect.stringMatching(/provisória/),
    });
  });
});

describe('validarAlteracaoMembro', () => {
  it('aceita papel e/ou ativo', () => {
    expect(validarAlteracaoMembro({ userId: A, papel: 'dentista' })).toEqual({ ok: { userId: A, papel: 'dentista' } });
    expect(validarAlteracaoMembro({ userId: A, ativo: false })).toEqual({ ok: { userId: A, ativo: false } });
  });
  it('recusa id, papel ou valor inválido e pedido vazio', () => {
    expect(validarAlteracaoMembro({ userId: 'x', ativo: true })).toHaveProperty('erro');
    expect(validarAlteracaoMembro({ userId: A, papel: 'dono' })).toHaveProperty('erro');
    expect(validarAlteracaoMembro({ userId: A, ativo: 'sim' })).toHaveProperty('erro');
    expect(validarAlteracaoMembro({ userId: A })).toHaveProperty('erro');
  });
});

describe('bloqueioAlteracao', () => {
  const equipe = [
    { user_id: A, papel: 'admin' as const, ativo: true },
    { user_id: B, papel: 'admin' as const, ativo: true },
    { user_id: C, papel: 'recepcao' as const, ativo: true },
  ];
  it('libera mudar papel ou bloquear outra pessoa', () => {
    expect(bloqueioAlteracao({ userId: C, papel: 'dentista' }, A, equipe)).toBeNull();
    expect(bloqueioAlteracao({ userId: B, ativo: false }, A, equipe)).toBeNull();
  });
  it('não deixa mexer em si mesmo nem em quem não é da clínica', () => {
    expect(bloqueioAlteracao({ userId: A, papel: 'dentista' }, A, equipe)).toMatch(/próprio/);
    expect(bloqueioAlteracao({ userId: '44444444-4444-4444-4444-444444444444', ativo: false }, A, equipe)).toMatch(/não é da equipe/);
  });
  it('não deixa a clínica sem admin ativo', () => {
    const umAdmin = [equipe[0], { ...equipe[1], papel: 'dentista' as const }, equipe[2]];
    expect(bloqueioAlteracao({ userId: A, ativo: false }, B, umAdmin)).toMatch(/pelo menos um admin/);
    expect(bloqueioAlteracao({ userId: A, papel: 'recepcao' }, B, umAdmin)).toMatch(/pelo menos um admin/);
  });
});

describe('papelParaGravar', () => {
  it('depois da migração grava o próprio papel', () => {
    expect(papelParaGravar('recepcao', true)).toBe('recepcao');
  });
  it('antes da migração, dentista vira equipe e recepção ainda não existe', () => {
    expect(papelParaGravar('admin', false)).toBe('admin');
    expect(papelParaGravar('dentista', false)).toBe('equipe');
    expect(papelParaGravar('recepcao', false)).toBeNull();
  });
});

describe('precisaTrocarSenha', () => {
  it('só quando o cadastro marcou a senha como provisória', async () => {
    const { precisaTrocarSenha } = await import('./primeiroAcesso');
    expect(precisaTrocarSenha({ user_metadata: { trocar_senha: true } })).toBe(true);
    expect(precisaTrocarSenha({ user_metadata: { trocar_senha: false } })).toBe(false);
    expect(precisaTrocarSenha({ user_metadata: {} })).toBe(false);
    expect(precisaTrocarSenha(null)).toBe(false);
  });
});
