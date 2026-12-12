import { describe, expect, it } from 'vitest';
import { diasRestantes } from './FaixaAssinatura';

describe('diasRestantes', () => {
  const agora = new Date('2026-12-12T12:00:00Z');
  it('arredonda para cima e nunca fica negativo', () => {
    expect(diasRestantes('2026-12-13T11:00:00Z', agora)).toBe(1);
    expect(diasRestantes('2026-12-26T12:00:00Z', agora)).toBe(14);
    expect(diasRestantes('2026-12-10T12:00:00Z', agora)).toBe(0);
    expect(diasRestantes(null, agora)).toBeNull();
  });
});
