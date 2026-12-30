import { describe, expect, it } from 'vitest';
import { rotaInicial } from './demo';

describe('rotaInicial', () => {
  it('abre a demonstração na agenda durante a semana e no CRM no fim de semana', () => {
    expect(rotaInicial(new Date('2026-12-30T12:00:00Z'), true)).toBe('/agenda'); // quarta
    expect(rotaInicial(new Date('2027-01-02T12:00:00Z'), true)).toBe('/crm'); // sábado
    // Segunda às 2h UTC ainda é domingo em São Paulo.
    expect(rotaInicial(new Date('2027-01-04T02:00:00Z'), true)).toBe('/crm');
  });

  it('fora da demonstração abre sempre na agenda', () => {
    expect(rotaInicial(new Date('2027-01-02T12:00:00Z'), false)).toBe('/agenda');
  });
});
