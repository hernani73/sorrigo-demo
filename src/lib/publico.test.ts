import { describe, expect, it } from 'vitest';
import { ehRotaPublica } from './publico';

describe('ehRotaPublica', () => {
  it('abre sem login as páginas do paciente, legais e de recuperação de senha', () => {
    for (const rota of [
      '/confirmar/abc',
      '/orcamento/abc',
      '/termos',
      '/privacidade',
      '/recuperar-senha',
      '/redefinir-senha',
    ]) {
      expect(ehRotaPublica(rota)).toBe(true);
    }
  });

  it('mantém o gerenciador protegido', () => {
    for (const rota of ['/', '/pacientes', '/pacientes/1', '/termos/x', '/privacidade-interna', null, undefined]) {
      expect(ehRotaPublica(rota)).toBe(false);
    }
  });
});
