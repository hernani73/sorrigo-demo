import { describe, expect, it } from 'vitest';
import { etapasDoRegistro } from '@/lib/detalhesClinicos';

const nota = (texto: string) => ({ em: '2026-12-28T12:00:00.000Z', texto });

describe('etapasDoRegistro', () => {
  it('devolve vazio sem detalhes', () => {
    expect(etapasDoRegistro({ procedimento: 'Restauração', detalhes: null })).toEqual([]);
  });
  it('lê as etapas de um procedimento comum', () => {
    const r = { procedimento: 'Restauração', detalhes: { etapas: [nota('Anestesia')] } };
    expect(etapasDoRegistro(r as never)).toHaveLength(1);
  });
  it('na endodontia usa o histórico da própria endodontia', () => {
    const r = {
      procedimento: 'Tratamento Endodôntico Multirradicular',
      detalhes: { endodontia: { historico: [nota('A'), nota('B')] } },
    };
    expect(etapasDoRegistro(r as never)).toHaveLength(2);
  });
});
