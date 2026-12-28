import { describe, expect, it } from 'vitest';
import { criarAnonimizador, mapearTextos, sobrenomesDe } from './anonimizador';

describe('anonimizador', () => {
  const nome = 'Maria Aparecida da Silva Santos';

  it('mascara CPF, telefone, e-mail e CEP', () => {
    const a = criarAnonimizador();
    const out = a.mascarar('CPF 123.456.789-09, tel (11) 91234-5678, maria@exemplo.com.br, CEP 01310-100.');
    expect(out).not.toMatch(/123\.456|91234|maria@|01310/);
    expect(out).toContain('[CPF_1]');
    expect(out).toContain('[TEL_1]');
    expect(out).toContain('[EMAIL_1]');
    expect(out).toContain('[CEP_1]');
  });

  it('mascara telefone sem formatação e com +55', () => {
    const out = criarAnonimizador().mascarar('Ligar 11912345678 ou +55 11 3333-4444');
    expect(out).not.toMatch(/912345678|3333-4444/);
  });

  it('mantém o primeiro nome e remove os sobrenomes', () => {
    const a = criarAnonimizador({ nomes: [nome] });
    const out = a.mascarar(`Paciente ${nome} relata dor. A Sra. Silva alega alergia; Santos confirma.`);
    expect(out).toContain('Maria');
    expect(out).not.toMatch(/Silva|Santos|Aparecida/);
  });

  it('ignora partículas ao achar sobrenomes', () => {
    expect(sobrenomesDe(nome)).toEqual(['Aparecida', 'Silva', 'Santos']);
  });

  it('não confunde datas e valores com telefone', () => {
    const out = criarAnonimizador().mascarar('Consulta em 12/03/2026, total R$ 1.500,00, dente 36.');
    expect(out).toBe('Consulta em 12/03/2026, total R$ 1.500,00, dente 36.');
  });

  it('preserva links (números do token não viram telefone)', () => {
    const link = 'https://sorrigo.com.br/confirmar/1a2b3c4d-1234-5678-9abc-def012345678';
    const a = criarAnonimizador();
    const mascarado = a.mascarar(`Confirme: ${link}`);
    expect(mascarado).not.toContain('1234-5678');
    expect(a.restaurar(mascarado)).toContain(link);
  });

  it('restaura marcadores e descarta o sobrenome na resposta', () => {
    const a = criarAnonimizador({ nomes: [nome] });
    const enviado = a.mascarar(`${nome}, CPF 123.456.789-09`);
    const volta = a.restaurar(`Olá ${enviado.split(',')[0]}! Documento ${'[CPF_1]'}.`);
    expect(volta).toBe('Olá Maria! Documento 123.456.789-09.');
  });

  it('reusa o mesmo marcador para o mesmo valor e restaura dentro de objetos', () => {
    const a = criarAnonimizador();
    const out = a.mascarar('a@b.com e a@b.com');
    expect(out).toBe('[EMAIL_1] e [EMAIL_1]');
    expect(mapearTextos({ x: ['[EMAIL_1]'], n: 3 }, a.restaurar)).toEqual({ x: ['a@b.com'], n: 3 });
  });
});
