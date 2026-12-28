import { describe, expect, it } from 'vitest';
import { ehBocaToda, rotuloRegiaoRegistro } from '@/lib/prontuario';
import { CONDICOES_BOCA, ehCondicaoBoca, montarRegistroCondicao, nomeDaCondicao } from './condicoes';

describe('condições da boca toda', () => {
  it('monta o registro como observado, sem valor e sem dente', () => {
    const r = montarRegistroCondicao('p', CONDICOES_BOCA[0]);
    expect(r).toMatchObject({ numero_dente: null, face: 'Dente Inteiro', procedimento: 'Condição da boca toda: Bruxismo', status: 'OBSERVADO', valor: 0 });
    expect(ehCondicaoBoca(r.procedimento)).toBe(true);
    expect(nomeDaCondicao(r.procedimento)).toBe('Bruxismo');
    expect(nomeDaCondicao('Restauração')).toBeNull();
  });

  it('conta como boca toda: não desenha em dente e o histórico mostra "Boca toda"', () => {
    const nome = montarRegistroCondicao('p', CONDICOES_BOCA[1]).procedimento;
    expect(ehBocaToda(nome)).toBe(true);
    expect(rotuloRegiaoRegistro(nome)).toBe('Boca toda');
  });

  it('nomes não se repetem', () => {
    expect(new Set(CONDICOES_BOCA.map((c) => c.nome)).size).toBe(CONDICOES_BOCA.length);
  });
});

describe('receitas importadas contam como boca toda', () => {
  it('"Receitado: ..." não é de um dente', async () => {
    const { ehBocaToda, rotuloRegiaoRegistro } = await import('@/lib/prontuario');
    expect(ehBocaToda('Receitado: Amoxicilina 500 mg, Decadron 4 mg')).toBe(true);
    expect(rotuloRegiaoRegistro('Receitado: Bi-Profenid 150 mg')).toBe('Boca toda');
    expect(ehBocaToda('Restauração em Resina Fotopolimerizável')).toBe(false);
  });
});

describe('clareamento', () => {
  it('de consultório e caseiro são de boca toda; o interno é de um dente', () => {
    for (const nome of ['Clareamento Dental de Consultório (Laser/LED)', 'Clareamento Dental Caseiro (Moldeiras + Gel)']) {
      expect(ehBocaToda(nome)).toBe(true);
      expect(ehBocaToda(`${nome} (11/05/2026 15:58 - Dr. A)`)).toBe(true);
      expect(rotuloRegiaoRegistro(nome)).toBe('Boca toda');
    }
    expect(ehBocaToda('Clareamento Interno de Dente Desvitalizado')).toBe(false);
  });
});

describe('anotações de agenda importadas', () => {
  it('"Paciente desmarcou" e semelhantes não marcam o dente 11', () => {
    for (const nome of ['Paciente desmarcou', 'Faltou (11/05/2026 15:58 - Dr. A)', 'Remarcou consulta', 'Paciente não compareceu']) {
      expect(ehBocaToda(nome)).toBe(true);
    }
    expect(ehBocaToda('Restauração em Resina Fotopolimerizável (1 Face)')).toBe(false);
    expect(ehBocaToda('Extração Simples de Dente Permanente')).toBe(false);
  });
});
