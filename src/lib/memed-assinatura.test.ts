import { describe, expect, it } from 'vitest';
import { textoReceitaMemed } from './memed-assinatura';

const ctx = { paciente: 'Maria', profissional: 'Dr. João', cro: '123', clinica: 'Clínica X' };

describe('textoReceitaMemed', () => {
  it('lista os medicamentos e a posologia', () => {
    const t = textoReceitaMemed(
      { prescricao: { id: 9, medicamentos: [{ nome: 'Amoxicilina 500 mg', posologia: '1 cápsula a cada 8 horas por 7 dias' }] } },
      ctx
    );
    expect(t).toContain('RECEITA Nº 9 (Memed) - Clínica X');
    expect(t).toContain('Paciente: Maria');
    expect(t).toContain('Prescritor: Dr. João - CRO 123');
    expect(t).toContain('- Amoxicilina 500 mg\n  1 cápsula a cada 8 horas por 7 dias');
  });

  it('sem itens reconhecíveis, devolve um texto genérico em vez de falhar', () => {
    expect(textoReceitaMemed({ qualquer: true }, ctx)).toContain('Receita emitida pela Memed');
    expect(textoReceitaMemed(null, ctx)).toContain('Paciente: Maria');
  });
});
