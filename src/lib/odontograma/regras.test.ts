import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabase', () => ({ supabase: {} }));
import type { OdontogramaRegistro } from '@/types/database';
import { MARCAS, casa, mapearProteses, materialDaCoroa, restauracaoIndireta, retentorDoProcedimento } from './regras';
import { montarRegistrosProcedimento } from './registros';
import { analisarRegistros } from './analise';

const ONLAY_CATALOGO = 'Onlay / Inlay / Overlay em Porcelana ou Cerômero';

describe('materialDaCoroa', () => {
  it.each([
    ['Coroa Total em Porcelana / E-max (Metal-Free)', 'porcelana'],
    ['Coroa Total em Zircônia', 'porcelana'],
    ['Coroa Metalocerâmica', 'metaloceramica'],
    ['Coroa Provisória em Resina Acrílica', 'provisoria'],
    ['Coroa de Ouro', 'ouro'],
    ['Prótese Fixa Adesiva / Ponte Fixa', 'porcelana'],
  ])('%s → %s', (nome, material) => {
    expect(materialDaCoroa(nome)).toBe(material);
  });
});

describe('retentorDoProcedimento', () => {
  it('núcleo metálico fundido é uma peça só (pino + núcleo)', () => {
    expect(retentorDoProcedimento('Núcleo Metálico Fundido')).toEqual({ tipo: 'metalico', nucleo: true });
  });
  it('pino de fibra com preenchimento leva núcleo de resina', () => {
    expect(retentorDoProcedimento('Pino de Fibra de Vidro + Preenchimento')).toEqual({ tipo: 'fibra', nucleo: true });
  });
  it('pino de fibra sozinho', () => {
    expect(retentorDoProcedimento('Pino de Fibra de Vidro')).toEqual({ tipo: 'fibra', nucleo: false });
  });
});

describe('restauracaoIndireta', () => {
  it('só oclusal/proximais é inlay, mesmo com o nome do catálogo que cita os dois', () => {
    expect(restauracaoIndireta(ONLAY_CATALOGO, ['Oclusal', 'Mesial'])).toMatchObject({ tipo: 'inlay', mesial: false, distal: false });
  });
  it('chegar à vestibular é recobrir cúspide: onlay na cúspide do lado proximal gravado', () => {
    expect(restauracaoIndireta(ONLAY_CATALOGO, ['Oclusal', 'Vestibular', 'Mesial'])).toMatchObject({
      tipo: 'onlay',
      mesial: true,
      distal: false,
    });
  });
  it('onlay sem proximal recobre as duas cúspides vestibulares', () => {
    expect(restauracaoIndireta(ONLAY_CATALOGO, ['Oclusal', 'Vestibular'])).toMatchObject({ tipo: 'onlay', mesial: true, distal: true });
  });
  it('onlay só na lingual não aparece nas cúspides vestibulares', () => {
    expect(restauracaoIndireta(ONLAY_CATALOGO, ['Oclusal', 'Lingual', 'Distal'])).toMatchObject({
      tipo: 'onlay',
      mesial: false,
      distal: false,
    });
  });
  it('nome só com inlay é sempre inlay; só com onlay é sempre onlay', () => {
    expect(restauracaoIndireta('Inlay cerâmico', ['Oclusal', 'Vestibular']).tipo).toBe('inlay');
    expect(restauracaoIndireta('Onlay em resina', ['Oclusal']).tipo).toBe('onlay');
  });
  it('material: porcelana é cerâmica; cerômero/resina sem porcelana é resina', () => {
    expect(restauracaoIndireta(ONLAY_CATALOGO, ['Oclusal']).material).toBe('ceramica');
    expect(restauracaoIndireta('Onlay em resina', ['Oclusal']).material).toBe('resina');
  });
});

describe('marcas de coroa e restauração indireta', () => {
  it('inlay/onlay não pintam mais a coroa inteira', () => {
    expect(casa(ONLAY_CATALOGO, MARCAS.coroa)).toBe(false);
    expect(casa(ONLAY_CATALOGO, MARCAS.indireta)).toBe(true);
    expect(casa('Coroa Total em Zircônia', MARCAS.coroa)).toBe(true);
  });
});

describe('aparência na análise do dente', () => {
  const reg = (id: string, procedimento: string, face: string, status = 'REALIZADO') =>
    ({ id, paciente_id: 'p', numero_dente: 16, face, procedimento, status, valor: 0 }) as unknown as OdontogramaRegistro;

  it('junta material da coroa, retentor e onlay do dente', () => {
    const a = analisarRegistros([
      reg('1', 'Coroa Metalocerâmica', 'Dente Inteiro'),
      reg('2', 'Núcleo Metálico Fundido', 'Dente Inteiro'),
      reg('3', ONLAY_CATALOGO, 'Oclusal, Vestibular, Mesial'),
      reg('4', ONLAY_CATALOGO, 'Oclusal, Vestibular, Distal', 'PLANEJADO'),
    ]).get(16)!;
    expect(a.materialCoroa).toBe('metaloceramica');
    expect(a.retentor).toEqual({ tipo: 'metalico', nucleo: true });
    expect(a.indireta).toMatchObject({ tipo: 'onlay', mesial: true, distal: true });
  });

  it('coroa realizada vale mais que a planejada para o material', () => {
    const a = analisarRegistros([
      reg('1', 'Coroa Total em Zircônia', 'Dente Inteiro', 'REALIZADO'),
      reg('2', 'Coroa Provisória em Resina Acrílica', 'Dente Inteiro', 'PLANEJADO'),
    ]).get(16)!;
    expect(a.materialCoroa).toBe('porcelana');
  });

  it('dente sem esses procedimentos não tem aparência', () => {
    const a = analisarRegistros([reg('1', 'Restauração em Resina', 'Oclusal')]).get(16)!;
    expect(a.materialCoroa).toBeNull();
    expect(a.retentor).toBeNull();
    expect(a.indireta).toBeNull();
  });
});

describe('próteses removíveis', () => {
  const lancar = (nome: string, dentes: number[]) =>
    montarRegistrosProcedimento({
      pacienteId: 'p', nomeProcedimento: nome, bocaToda: false, dentes,
      faces: ['Dente Inteiro'], status: 'PLANEJADO', valor: '',
    }).map((r, i) => ({ ...r, id: `${nome}-${i}` })) as unknown as OdontogramaRegistro[];
  const dentes = (m: Map<number, unknown>) => [...m.keys()].sort((a, b) => a - b);

  it('parcial removível em grupo marca só os dentes escolhidos, não os naturais do meio', () => {
    const m = mapearProteses(lancar('Prótese Parcial Removível (PPR - Roach)', [14, 15, 16, 24, 25]));
    expect(dentes(m)).toEqual([14, 15, 16, 24, 25]);
    expect(m.get(14)!.tipo).toBe('PARCIAL');
  });

  it('parcial removível bilateral inferior (flexível)', () => {
    const m = mapearProteses(lancar('Prótese Parcial Removível Flexível', [36, 37, 46, 47]));
    expect(dentes(m)).toEqual([36, 37, 46, 47]);
  });

  it('prótese total lançada num dente cobre a arcada inteira', () => {
    const m = mapearProteses(lancar('Prótese Total Removível (Dentadura Superior/Inferior)', [11]));
    expect(m.size).toBe(16);
    expect(m.get(28)!.tipo).toBe('TOTAL');
  });

  it.each([
    'Manutenção / Ajuste Periódico de Prótese',
    'Reembasamento ou Conserto de Prótese',
    'Prótese Parcial Removível (PPR - Roach)',
    'Prótese Total Removível (Dentadura Superior/Inferior)',
  ])('"%s" não desenha coroa', (nome) => {
    expect(casa(nome, MARCAS.coroa)).toBe(false);
  });
});
