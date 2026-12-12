import { describe, expect, it } from 'vitest';
import {
  campo,
  descreverItem,
  formatarCpfDoc,
  idadeEmAnos,
  montarContrato,
  montarTcle,
  planoDoOrcamento,
  resumoPagamento,
  textoPlano,
  type DadosPacienteDoc,
  type DadosProfissional,
} from './documentos-contratuais';

const prof: DadosProfissional = {
  nome: 'Dra. Ana Souza', cro: 'CRO-SP 12345', rg: '', cpf: '12345678909',
  endereco: 'Rua A, 10', cidade: 'Campinas', uf: 'SP', cep: '13000-000',
};
const pac: DadosPacienteDoc = { nome: 'João Silva', cpf: '52998224725', rg: '', endereco: 'Rua B, 20', cidade: '', uf: '', cep: '' };
const plano = planoDoOrcamento({
  itens: [{ procedimento: 'Restauração', dente: 16, face: 'O', valor: 300 }, { procedimento: 'Limpeza', valor: 100 }],
  total: 400, entrada: 100, parcelas: 3, forma_pagamento: 'PIX',
});
const data = new Date(2026, 11, 9);

describe('auxiliares', () => {
  it('campo usa linha em branco quando vazio', () => {
    expect(campo('  ')).toMatch(/^_+$/);
    expect(campo(' x ')).toBe('x');
  });
  it('formata CPF e mantém linha em branco se inválido', () => {
    expect(formatarCpfDoc('52998224725')).toBe('529.982.247-25');
    expect(formatarCpfDoc('')).toMatch(/^_+$/);
  });
  it('descreve item com dente e face', () => {
    expect(descreverItem(plano.itens[0])).toBe('Restauração (dente 16, face O)');
    expect(descreverItem(plano.itens[1])).toBe('Limpeza');
  });
  it('resume pagamento com entrada e parcelas', () => {
    const r = resumoPagamento(plano);
    expect(r).toContain('entrada');
    expect(r).toContain('3 parcelas');
    expect(r).toContain('PIX');
  });
  it('calcula idade', () => {
    expect(idadeEmAnos('2010-12-10', new Date(2026, 11, 9))).toBe(15);
    expect(idadeEmAnos('2010-12-09', new Date(2026, 11, 9))).toBe(16);
    expect(idadeEmAnos(null, data)).toBeNull();
  });
});

describe('contrato', () => {
  const c = montarContrato({ profissional: prof, paciente: pac, area: 'Clínica geral', prazo: '3 meses', plano, foro: '', cobrarFaltaSemAviso: true, data });
  it('preenche partes, valor, anexos e foro', () => {
    expect(c.abertura).toContain('Dra. Ana Souza');
    expect(c.abertura).toContain('João Silva');
    expect(c.abertura).toContain('529.982.247-25');
    expect(c.abertura).not.toContain('/__');
    const tudo = textoPlano(c);
    expect(tudo).toContain('Comarca de Campinas');
    expect(tudo).toContain('Anexo I');
    expect(tudo).toContain('Restauração (dente 16, face O)');
    expect(c.testemunhas).toBe(true);
    expect(c.fecho).toContain('Campinas');
  });
  it('sem plano deixa o valor em branco e sem anexos', () => {
    const v = montarContrato({ profissional: prof, paciente: pac, area: '', prazo: '', plano: planoDoOrcamento({}), foro: '', cobrarFaltaSemAviso: false, data });
    expect(v.anexos).toHaveLength(0);
    expect(textoPlano(v)).toContain('R$ _______________');
    expect(textoPlano(v)).not.toContain('perdão');
  });
  it('responsável legal assina pelo menor', () => {
    const m = montarContrato({ profissional: prof, paciente: { ...pac, responsavel: { nome: 'Maria Silva', rg: '', cpf: '' } }, area: '', prazo: '', plano, foro: '', cobrarFaltaSemAviso: true, data });
    expect(m.abertura).toContain('responsável legal');
    expect(m.rotuloPaciente).toContain('Responsável');
  });
});

describe('tcle', () => {
  const base = { profissional: prof, paciente: pac, prazo: '', plano, condicoes: 'Gengivite', cuidados: '', riscos: 'Sensibilidade', anestesista: null, usoProntuario: '' as const, data };
  it('numera os itens e preenche campos livres', () => {
    const t = montarTcle(base);
    const itens = t.secoes[0].itens;
    expect(itens[0].startsWith('1. ')).toBe(true);
    expect(itens.some((i) => i.includes('Gengivite'))).toBe(true);
    expect(itens.some((i) => i.includes('Sensibilidade'))).toBe(true);
    expect(t.testemunhas).toBe(false);
  });
  it('inclui anestesista só quando informado', () => {
    const sem = montarTcle(base).secoes[0].itens.length;
    const com = montarTcle({ ...base, anestesista: { nome: 'Dr. Paulo', crm: '999' } }).secoes[0].itens.length;
    expect(com).toBe(sem + 1);
  });
  it('marca autorização de uso do prontuário', () => {
    const ultimo = (u: 'sim' | 'nao' | '') => { const i = montarTcle({ ...base, usoProntuario: u }).secoes[0].itens; return i[i.length - 1]; };
    expect(ultimo('sim')).toContain('(X) Sim');
    expect(ultimo('nao')).toContain('(X) Não');
    expect(ultimo('')).toContain('( ) Sim   ( ) Não');
  });
});
