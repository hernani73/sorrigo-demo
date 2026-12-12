import { describe, expect, it } from 'vitest';
import { horasInatividade, nivelDoToken, problemaNaSenha } from './seguranca';
import { AVISO_MS, situacaoInatividade } from './inatividade';
import { papelDoBanco, podeVerClinico, ehAdmin } from './papeis';

const tokenCom = (conteudo: object) =>
  ['cabecalho', Buffer.from(JSON.stringify(conteudo)).toString('base64url'), 'assinatura'].join('.');

describe('problemaNaSenha', () => {
  it('aceita senha com 10+ caracteres, letras e números', () => {
    expect(problemaNaSenha('Sorriso2026bom', 'clinica@exemplo.com')).toBeNull();
  });
  it('recusa senha curta, sem números ou sem letras', () => {
    expect(problemaNaSenha('abc12345')).toMatch(/10 caracteres/);
    expect(problemaNaSenha('somenteletras')).toMatch(/letras e números/);
    expect(problemaNaSenha('12345678901')).toMatch(/letras e números/);
  });
  it('recusa senha comum e senha com o e-mail', () => {
    expect(problemaNaSenha('Dentista123')).toMatch(/fácil/);
    expect(problemaNaSenha('maria2026xyz', 'maria@clinica.com')).toMatch(/e-mail/);
  });
});

describe('horasInatividade', () => {
  it('usa 4 horas quando não configurado ou inválido', () => {
    expect(horasInatividade(undefined)).toBe(4);
    expect(horasInatividade('')).toBe(4);
    expect(horasInatividade('abc')).toBe(4);
    expect(horasInatividade('-2')).toBe(4);
  });
  it('respeita o valor configurado, entre 1 e 24; 0 desliga', () => {
    expect(horasInatividade('8')).toBe(8);
    expect(horasInatividade('1,5')).toBe(1.5);
    expect(horasInatividade('0.2')).toBe(1);
    expect(horasInatividade('48')).toBe(24);
    expect(horasInatividade('0')).toBe(0);
  });
});

describe('situacaoInatividade', () => {
  const limite = 4 * 3600_000;
  it('ativo, aviso nos últimos minutos e saída no prazo', () => {
    expect(situacaoInatividade(0, 60_000, limite)).toEqual({ tipo: 'ativo' });
    expect(situacaoInatividade(0, limite - AVISO_MS + 1000, limite)).toMatchObject({ tipo: 'aviso' });
    expect(situacaoInatividade(0, limite, limite)).toEqual({ tipo: 'sair' });
  });
  it('desligado (0) ou sem registro nunca encerra', () => {
    expect(situacaoInatividade(0, 10 * limite, 0)).toEqual({ tipo: 'ativo' });
    expect(situacaoInatividade(null, 10 * limite, limite)).toEqual({ tipo: 'ativo' });
  });
});

describe('nivelDoToken', () => {
  it('lê aal1 e aal2 do conteúdo do token', () => {
    expect(nivelDoToken(tokenCom({ aal: 'aal1' }))).toBe('aal1');
    expect(nivelDoToken(tokenCom({ aal: 'aal2', sub: 'ção' }))).toBe('aal2');
  });
  it('devolve null para token malformado ou sem aal', () => {
    expect(nivelDoToken('abc')).toBeNull();
    expect(nivelDoToken('a.%%%.c')).toBeNull();
    expect(nivelDoToken(tokenCom({ aal: 'aal3' }))).toBeNull();
  });
});

describe('papéis', () => {
  it('equipe antiga vira dentista; valores desconhecidos não valem', () => {
    expect(papelDoBanco('equipe')).toBe('dentista');
    expect(papelDoBanco('recepcao')).toBe('recepcao');
    expect(papelDoBanco('dono')).toBeNull();
  });
  it('só admin e dentista veem a área clínica; só admin é admin', () => {
    expect(podeVerClinico('admin')).toBe(true);
    expect(podeVerClinico('dentista')).toBe(true);
    expect(podeVerClinico('recepcao')).toBe(false);
    expect(podeVerClinico(null)).toBe(false);
    expect(ehAdmin('dentista')).toBe(false);
  });
});
