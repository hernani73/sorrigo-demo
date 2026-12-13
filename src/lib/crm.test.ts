import { describe, expect, it } from 'vitest';
import { acharEtapaAberta, type EtapaCrm } from './crm';

const etapa = (p: Partial<EtapaCrm>): EtapaCrm => ({
  id: p.nome ?? '', nome: '', ordem: 1, cor: '', tipo: 'ABERTA', ...p,
});

describe('acharEtapaAberta', () => {
  it('usa a chave mesmo com a etapa renomeada', () => {
    const etapas = [etapa({ nome: 'Retorno agendado', ordem: 1 }), etapa({ nome: 'Triagem', ordem: 2, chave: 'AVALIACAO' })];
    expect(acharEtapaAberta(etapas, 'AVALIACAO', /agend/i)?.nome).toBe('Triagem');
  });

  it('sem chave, cai no nome e ignora etapas fechadas', () => {
    const etapas = [etapa({ nome: 'Agendado e ganho', tipo: 'GANHO' }), etapa({ nome: 'Avaliação agendada', ordem: 2 })];
    expect(acharEtapaAberta(etapas, 'AVALIACAO', /agend/i)?.nome).toBe('Avaliação agendada');
  });
});
