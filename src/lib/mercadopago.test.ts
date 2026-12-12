import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { planoDoPreapproval, PRECOS_PLANO } from './mercadopago';

describe('planoDoPreapproval', () => {
  it('descobre o plano pelo valor mensal confirmado', () => {
    for (const [plano, preco] of Object.entries(PRECOS_PLANO)) {
      expect(planoDoPreapproval({ auto_recurring: { transaction_amount: preco } })).toBe(plano);
    }
  });

  it('continua reconhecendo assinaturas com os preços antigos', () => {
    expect(planoDoPreapproval({ auto_recurring: { transaction_amount: 89 } })).toBe('essencial');
    expect(planoDoPreapproval({ auto_recurring: { transaction_amount: 149 } })).toBe('consultorio');
  });

  it('não muda o plano com valor desconhecido ou ausente', () => {
    expect(planoDoPreapproval({ auto_recurring: { transaction_amount: 1 } })).toBeNull();
    expect(planoDoPreapproval({ auto_recurring: {} })).toBeNull();
    expect(planoDoPreapproval({})).toBeNull();
  });
});
