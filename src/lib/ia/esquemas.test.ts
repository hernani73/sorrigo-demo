import { describe, expect, it } from 'vitest';
import { ESQUEMA_ALERTAS, ESQUEMA_AVALIACAO, paraJsonSchema, validarContraEsquema } from './esquemas';

describe('validarContraEsquema', () => {
  it('aceita resposta correta', () => {
    const ok = { alertas: [{ gravidade: 'ALTA', medicamento: 'AAS', motivo: 'm', sugestao: 's' }], sem_alertas: false, aviso: 'a' };
    expect(validarContraEsquema(ok, ESQUEMA_ALERTAS)).toEqual([]);
  });

  it('acusa campo ausente, tipo errado e enum inválido', () => {
    const ruim = { alertas: [{ gravidade: 'ENORME', medicamento: 1, motivo: 'm' }], sem_alertas: 'não' };
    const problemas = validarContraEsquema(ruim, ESQUEMA_ALERTAS);
    expect(problemas).toEqual(
      expect.arrayContaining([
        '$.aviso: ausente',
        '$.sem_alertas: esperado verdadeiro/falso',
        '$.alertas[0].gravidade: valor fora da lista',
        '$.alertas[0].medicamento: esperado texto',
        '$.alertas[0].sugestao: ausente',
      ])
    );
  });

  it('aceita null onde o esquema permite', () => {
    const av = {
      queixa_principal: null, historico_da_queixa: null, condicoes_sistemicas: [], alergias: [], medicamentos_em_uso: [],
      habitos: [], achados_clinicos: [{ dente: null, achado: 'x' }], procedimentos_sugeridos: [], urgencia: null, campos_nao_informados: [],
    };
    expect(validarContraEsquema(av, ESQUEMA_AVALIACAO)).toEqual([]);
  });
});

describe('paraJsonSchema', () => {
  it('troca nullable por type com "null"', () => {
    const js = paraJsonSchema(ESQUEMA_AVALIACAO) as { properties: Record<string, { type: unknown }> };
    expect(js.properties.queixa_principal.type).toEqual(['string', 'null']);
    expect(JSON.stringify(js)).not.toContain('nullable');
  });
});
