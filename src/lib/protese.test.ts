import { describe, expect, it } from 'vitest';
import { alertaProtese, etapaVizinha, mudancaDeEtapa } from './protese';

const hoje = '2026-12-08';

describe('etapas da prótese', () => {
  it('anda para frente e para trás, parando nas pontas', () => {
    expect(etapaVizinha('A_ENVIAR', 1)).toBe('NO_LABORATORIO');
    expect(etapaVizinha('RECEBIDO', -1)).toBe('NO_LABORATORIO');
    expect(etapaVizinha('A_ENVIAR', -1)).toBeNull();
    expect(etapaVizinha('INSTALADO', 1)).toBeNull();
    expect(etapaVizinha('CANCELADO', 1)).toBeNull();
  });

  it('marca o envio uma vez só e a instalação quando instala', () => {
    expect(mudancaDeEtapa({}, 'NO_LABORATORIO', hoje)).toMatchObject({ enviado_em: hoje, instalado_em: null });
    expect(mudancaDeEtapa({ enviado_em: '2026-12-01' }, 'INSTALADO', hoje)).toMatchObject({
      enviado_em: '2026-12-01',
      instalado_em: hoje,
    });
    expect(mudancaDeEtapa({ enviado_em: '2026-12-01' }, 'A_ENVIAR', hoje)).toMatchObject({ enviado_em: null });
  });
});

describe('alertaProtese', () => {
  const noLab = { status: 'NO_LABORATORIO' as const, previsto_para: '2026-12-15' };

  it('avisa atraso e consulta antes da entrega', () => {
    expect(alertaProtese({ ...noLab, previsto_para: '2026-12-07' }, hoje)).toBe('atrasado');
    expect(alertaProtese(noLab, hoje, '2026-12-10')).toBe('consulta_antes');
    expect(alertaProtese(noLab, hoje, '2026-12-15')).toBeNull();
    expect(alertaProtese(noLab, hoje)).toBeNull();
  });

  it('não avisa depois que o trabalho chegou', () => {
    expect(alertaProtese({ status: 'RECEBIDO', previsto_para: '2026-12-01' }, hoje, '2026-12-09')).toBeNull();
  });
});
