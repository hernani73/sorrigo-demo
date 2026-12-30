import { describe, expect, it } from 'vitest';
import {
  formatarDocumento,
  linkEmail,
  linkWhatsApp,
  mensagemPedido,
  montarPedidos,
  quantidadeSugerida,
  resumoDeCompras,
  telefoneDoPedido,
  validarCNPJ,
  type Fornecedor,
  type ItemEstoque,
} from '@/lib/fornecedores';

const forn = (id: string, nome: string, extra: Partial<Fornecedor> = {}): Fornecedor => ({ id, nome, ativo: true, ...extra });
const item = (id: string, nome: string, q: number, min: number, extra: Partial<ItemEstoque> = {}): ItemEstoque => ({
  id,
  nome,
  unidade: 'cx',
  quantidade: q,
  quantidade_minima: min,
  ativo: true,
  ...extra,
});

describe('CNPJ e documento', () => {
  it('valida CNPJ pelos dígitos verificadores', () => {
    expect(validarCNPJ('11.222.333/0001-81')).toBe(true);
    expect(validarCNPJ('11222333000181')).toBe(true);
    expect(validarCNPJ('11.222.333/0001-82')).toBe(false);
    expect(validarCNPJ('00000000000000')).toBe(false);
    expect(validarCNPJ('123')).toBe(false);
  });
  it('formata CNPJ e CPF', () => {
    expect(formatarDocumento('11222333000181')).toBe('11.222.333/0001-81');
    expect(formatarDocumento('12345678909')).toBe('123.456.789-09');
    expect(formatarDocumento('123')).toBe('123');
    expect(formatarDocumento(null)).toBe('');
  });
});

describe('pedido de compra', () => {
  it('sugere repor até o dobro do mínimo, no mínimo 1', () => {
    expect(quantidadeSugerida(1, 5)).toBe(9);
    expect(quantidadeSugerida(0, 3)).toBe(6);
    expect(quantidadeSugerida(5, 5)).toBe(5);
    expect(quantidadeSugerida(10, 5)).toBe(1);
  });

  it('agrupa só o que está abaixo do mínimo, por fornecedor, e deixa os sem fornecedor por último', () => {
    const fornecedores = [forn('a', 'Dental Sul'), forn('b', 'Alfa Odonto')];
    const itens = [
      item('1', 'Luva M', 1, 5, { fornecedor_id: 'a' }),
      item('2', 'Resina A2', 0, 2, { fornecedor_id: 'b' }),
      item('3', 'Anestésico', 2, 4, { fornecedor_id: 'a' }),
      item('4', 'Sugador', 1, 3),
      item('5', 'Babador', 50, 10, { fornecedor_id: 'a' }), // acima do mínimo
      item('6', 'Antigo', 0, 3, { fornecedor_id: 'a', ativo: false }), // inativo
      item('7', 'Sem mínimo', 0, 0, { fornecedor_id: 'a' }), // mínimo 0 não gera pedido
    ];
    const g = montarPedidos(itens, fornecedores);
    expect(g.map((x) => x.fornecedor?.nome ?? null)).toEqual(['Alfa Odonto', 'Dental Sul', null]);
    expect(g[1].linhas.map((l) => l.nome)).toEqual(['Anestésico', 'Luva M']);
    expect(g[2].linhas.map((l) => l.nome)).toEqual(['Sugador']);
  });

  it('monta a mensagem sem preços e usa o contato quando existe', () => {
    const g = { fornecedor: forn('a', 'Dental Sul', { contato: 'Marcos' }), linhas: [
      { itemId: '1', nome: 'Luva M', unidade: 'cx', quantidade: 9 },
      { itemId: '2', nome: 'Resina A2', unidade: 'un', quantidade: 0 },
    ] };
    const t = mensagemPedido(g, 'Consultório X');
    expect(t).toContain('Olá, Marcos! Aqui é da Consultório X.');
    expect(t).toContain('- 9 cx de Luva M');
    expect(t).not.toContain('Resina A2');
    expect(t).not.toMatch(/R\$/);
  });

  it('gera links de WhatsApp e e-mail, vazios sem contato', () => {
    expect(linkWhatsApp('(15) 99101-5380', 'Oi mundo')).toBe('https://wa.me/5515991015380?text=Oi%20mundo');
    expect(linkWhatsApp('', 'x')).toBe('');
    expect(linkEmail('a@b.com', 'Pedido', 'linha 1\nlinha 2')).toBe('mailto:a@b.com?subject=Pedido&body=linha%201%0Alinha%202');
    expect(linkEmail(null, 'x', 'y')).toBe('');
    expect(telefoneDoPedido(forn('a', 'X', { whatsapp: '15 99999-0000', telefone: '15 3333-0000' }))).toBe('15 99999-0000');
    expect(telefoneDoPedido(forn('a', 'X', { telefone: '15 3333-0000' }))).toBe('15 3333-0000');
    expect(telefoneDoPedido(null)).toBe('');
  });
});

describe('resumoDeCompras', () => {
  it('soma pago, a pagar e vencido só das despesas', () => {
    const r = resumoDeCompras(
      [
        { tipo: 'DESPESA', status: 'PAGO', valor: '100.50' },
        { tipo: 'DESPESA', status: 'PENDENTE', valor: 200, data_vencimento: '2027-01-10' },
        { tipo: 'DESPESA', status: 'PENDENTE', valor: 50, data_vencimento: '2027-03-01' },
        { tipo: 'RECEITA', status: 'PAGO', valor: 999 },
      ],
      '2027-02-01'
    );
    expect(r).toEqual({ pago: 100.5, aPagar: 250, vencido: 200, quantidade: 4 });
  });
});

import { dadosDoCnpj, nomeProprio } from '@/lib/cnpj';

describe('dadosDoCnpj', () => {
  it('reduz a resposta da BrasilAPI ao que o cadastro usa', () => {
    const d = dadosDoCnpj({
      razao_social: 'DENTAL SUL COMERCIO DE PRODUTOS ODONTOLOGICOS LTDA',
      nome_fantasia: 'DENTAL SUL',
      cnae_fiscal_descricao: 'Comércio atacadista de instrumentos odontológicos',
      ddd_telefone_1: '1533334444',
      email: 'CONTATO@DENTALSUL.COM.BR',
      descricao_tipo_de_logradouro: 'RUA',
      logradouro: 'DAS FLORES',
      numero: '100',
      bairro: 'CENTRO',
      municipio: 'SOROCABA',
      uf: 'sp',
      descricao_situacao_cadastral: 'ATIVA',
    });
    expect(d).toMatchObject({
      nome: 'Dental Sul',
      razao_social: 'Dental Sul Comercio de Produtos Odontologicos LTDA',
      email: 'contato@dentalsul.com.br',
      endereco: 'Rua das Flores, 100, Centro',
      cidade: 'Sorocaba',
      uf: 'SP',
      situacao: 'ATIVA',
    });
  });
  it('sem razão social ou com lixo devolve null', () => {
    expect(dadosDoCnpj({})).toBeNull();
    expect(dadosDoCnpj(null)).toBeNull();
    expect(dadosDoCnpj('x')).toBeNull();
  });
  it('usa a razão social quando não há nome fantasia', () => {
    expect(dadosDoCnpj({ razao_social: 'JOAO DA SILVA ME' })?.nome).toBe('Joao da Silva ME');
  });
  it('nomeProprio mantém preposições em minúscula', () => {
    expect(nomeProprio('CASA DOS DENTES E CIA')).toBe('Casa dos Dentes e Cia');
  });
});
