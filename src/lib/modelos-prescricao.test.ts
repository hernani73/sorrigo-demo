import { describe, expect, it } from 'vitest';
import { CATEGORIAS_PRESCRICAO, MODELOS_PRESCRICAO } from './modelos-prescricao';

describe('modelos de prescrição', () => {
  it('tem ids únicos e conteúdo em todos', () => {
    const ids = MODELOS_PRESCRICAO.map((m) => m.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const m of MODELOS_PRESCRICAO) {
      expect(m.titulo.length).toBeGreaterThan(3);
      expect(m.texto.length).toBeGreaterThan(5);
    }
  });
  it('oferece vários casos e categorias', () => {
    expect(MODELOS_PRESCRICAO.length).toBeGreaterThanOrEqual(20);
    expect(CATEGORIAS_PRESCRICAO.length).toBeGreaterThanOrEqual(5);
  });
  it('modelos com medicamento trazem recomendações', () => {
    const comMedicamento = MODELOS_PRESCRICAO.filter((m) => m.texto.includes('USO ORAL') && m.id !== 'em-branco');
    for (const m of comMedicamento) expect(m.texto).toContain('RECOMENDAÇÕES');
  });
});
