// Regras do cadastro de fornecedores e do pedido de compra (sem banco, para poder ser testado).
import { formatarTelefoneWhatsApp } from '@/lib/agenda';
import { unidadeDaQuantidade } from '@/lib/unidades';

export interface Fornecedor {
  id: string;
  nome: string;
  razao_social?: string | null;
  segmento?: string | null;
  documento?: string | null;
  telefone?: string | null;
  whatsapp?: string | null;
  email?: string | null;
  contato?: string | null;
  endereco?: string | null;
  cidade?: string | null;
  uf?: string | null;
  prazo_pagamento?: string | null;
  observacoes?: string | null;
  ativo: boolean;
}

export const somenteDigitos = (v: string | null | undefined) => (v ?? '').replace(/\D/g, '');

/** CNPJ válido (14 dígitos e dígitos verificadores corretos). */
export function validarCNPJ(valor: string): boolean {
  const c = somenteDigitos(valor);
  if (c.length !== 14 || /^(\d)\1{13}$/.test(c)) return false;
  const digito = (base: string, pesos: number[]) => {
    const soma = base.split('').reduce((s, n, i) => s + Number(n) * pesos[i], 0);
    const resto = soma % 11;
    return resto < 2 ? 0 : 11 - resto;
  };
  const d1 = digito(c.slice(0, 12), [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  const d2 = digito(c.slice(0, 12) + d1, [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  return c.endsWith(`${d1}${d2}`);
}

/** CNPJ "00.000.000/0000-00" ou CPF "000.000.000-00"; outros tamanhos ficam só com os dígitos. */
export function formatarDocumento(valor: string | null | undefined): string {
  const d = somenteDigitos(valor).slice(0, 14);
  if (d.length === 14) return d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');
  if (d.length === 11) return d.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4');
  return d;
}

// ---------------------------------------------------------------------------
// Pedido de compra automático

export interface ItemEstoque {
  id: string;
  nome: string;
  unidade: string;
  quantidade: number;
  quantidade_minima: number;
  ativo: boolean;
  fornecedor_id?: string | null;
  fornecedor?: string | null;
}

export interface LinhaPedido {
  itemId: string;
  nome: string;
  unidade: string;
  /** Quanto pedir (a pessoa pode ajustar na tela). */
  quantidade: number;
}

export interface GrupoPedido {
  /** null = itens sem fornecedor cadastrado. */
  fornecedor: Fornecedor | null;
  linhas: LinhaPedido[];
}

export function abaixoDoMinimo(i: Pick<ItemEstoque, 'quantidade' | 'quantidade_minima' | 'ativo'>): boolean {
  return i.ativo && Number(i.quantidade_minima) > 0 && Number(i.quantidade) <= Number(i.quantidade_minima);
}

/** Sugestão: repor até o dobro do mínimo (pelo menos 1 unidade). */
export function quantidadeSugerida(quantidade: number, minimo: number): number {
  const falta = Math.ceil(Number(minimo) * 2 - Math.max(0, Number(quantidade)));
  return Math.max(1, falta);
}

/** Itens abaixo do mínimo, agrupados por fornecedor (os sem fornecedor ficam no último grupo). */
export function montarPedidos(itens: ItemEstoque[], fornecedores: Fornecedor[]): GrupoPedido[] {
  const porId = new Map(fornecedores.map((f) => [f.id, f]));
  const grupos = new Map<string, GrupoPedido>();
  for (const i of itens.filter(abaixoDoMinimo)) {
    const f = i.fornecedor_id ? porId.get(i.fornecedor_id) ?? null : null;
    const chave = f?.id ?? '__sem__';
    if (!grupos.has(chave)) grupos.set(chave, { fornecedor: f, linhas: [] });
    grupos.get(chave)!.linhas.push({
      itemId: i.id,
      nome: i.nome,
      unidade: i.unidade,
      quantidade: quantidadeSugerida(i.quantidade, i.quantidade_minima),
    });
  }
  return [...grupos.values()]
    .map((g) => ({ ...g, linhas: g.linhas.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')) }))
    .sort((a, b) => {
      if (!a.fornecedor) return 1;
      if (!b.fornecedor) return -1;
      return a.fornecedor.nome.localeCompare(b.fornecedor.nome, 'pt-BR');
    });
}

const fmtQtd = (n: number) => Number(n).toLocaleString('pt-BR', { maximumFractionDigits: 2 });

/** Texto do pedido (sem preços): pede disponibilidade, valor e prazo de entrega. */
export function mensagemPedido(grupo: GrupoPedido, clinica: string): string {
  const linhas = grupo.linhas.filter((l) => l.quantidade > 0).map((l) => `- ${fmtQtd(l.quantidade)} ${unidadeDaQuantidade(l.quantidade, l.unidade)} de ${l.nome}`);
  const contato = grupo.fornecedor?.contato?.trim();
  return [
    contato ? `Olá, ${contato}! Aqui é da ${clinica}.` : `Olá! Aqui é da ${clinica}.`,
    'Gostaria de fazer o seguinte pedido:',
    '',
    ...linhas,
    '',
    'Pode me confirmar a disponibilidade, o valor e o prazo de entrega? Obrigado!',
  ].join('\n');
}

/** Link do WhatsApp com a mensagem pronta (vazio se o fornecedor não tem telefone). */
export function linkWhatsApp(telefone: string | null | undefined, texto: string): string {
  const numero = formatarTelefoneWhatsApp(telefone ?? '');
  return numero ? `https://wa.me/${numero}?text=${encodeURIComponent(texto)}` : '';
}

export function linkEmail(email: string | null | undefined, assunto: string, texto: string): string {
  const e = (email ?? '').trim();
  return e ? `mailto:${e}?subject=${encodeURIComponent(assunto)}&body=${encodeURIComponent(texto)}` : '';
}

/** Telefone preferido para o pedido: WhatsApp, senão o telefone. */
export function telefoneDoPedido(f: Pick<Fornecedor, 'whatsapp' | 'telefone'> | null): string {
  return f?.whatsapp?.trim() || f?.telefone?.trim() || '';
}

// ---------------------------------------------------------------------------
// Totais por fornecedor (a partir das despesas ligadas a ele)

export interface LancamentoResumo {
  valor: number | string;
  status?: string | null;
  data_vencimento?: string | null;
  tipo?: string | null;
}

export function resumoDeCompras(lancamentos: LancamentoResumo[], hoje: string): {
  pago: number;
  aPagar: number;
  vencido: number;
  quantidade: number;
} {
  let pago = 0;
  let aPagar = 0;
  let vencido = 0;
  for (const l of lancamentos) {
    if ((l.tipo ?? 'DESPESA').toUpperCase() !== 'DESPESA') continue;
    const v = Number(l.valor) || 0;
    const status = (l.status ?? '').toUpperCase();
    if (status === 'PAGO') pago += v;
    else if (status !== 'CANCELADO') {
      aPagar += v;
      if (l.data_vencimento && l.data_vencimento < hoje) vencido += v;
    }
  }
  return { pago, aPagar, vencido, quantidade: lancamentos.length };
}
