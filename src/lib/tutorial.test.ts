import { describe, expect, it } from 'vitest';
import { passosParaPlano } from './tutorial';
import { CENAS, alvosDaTela, textoDoAparelho } from './tutorialCenas';

describe('passosParaPlano', () => {
  it('esconde o que o plano não libera e renumera sem pular', () => {
    const passos = passosParaPlano('essencial');
    expect(passos.some((p) => p.recurso)).toBe(false);
    const numeros = passos.map((p) => p.titulo.match(/^(\d+)\./)?.[1]).filter(Boolean);
    expect(numeros).toEqual(numeros.map((_, i) => String(i + 1)));
  });

  it('inclui CRM e financeiro no plano consultório', () => {
    const telas = passosParaPlano('consultorio').map((p) => p.href);
    expect(telas).toContain('/crm');
    expect(telas).toContain('/financeiro');
  });
});

describe('cenas animadas', () => {
  it('a seta sempre aponta para algo que está na tela', () => {
    for (const [nome, quadros] of Object.entries(CENAS)) {
      for (const q of quadros) {
        if (q.alvo) expect(alvosDaTela(q.tela), `${nome}: ${q.legenda}`).toContain(q.alvo);
      }
    }
  });
});

describe('textoDoAparelho', () => {
  it('troca tocar por clicar só no computador', () => {
    expect(textoDoAparelho('Toque em Novo (+)', 'computador')).toBe('Clique em + Novo');
    expect(textoDoAparelho('Toque em Novo (+)', 'celular')).toBe('Toque em Novo (+)');
  });
});
