// Regras dos boletos (parcelas, vencimentos, dados do pagador). Sem rede nem banco.
import { limparCPF, validarCPF } from '@/lib/cpf';
import { diasAte, hojeSaoPaulo, somarMeses } from '@/lib/formatar';

// Reexportados: o resto do app e os testes importam daqui.
export { diasAte, hojeSaoPaulo, somarMeses };

export const MAX_PARCELAS = 24;
/** O Mercado Pago só aceita vencimento de 1 a 30 dias; 29 deixa folga de fuso. */
export const DIAS_MAXIMOS = 29;

export const MULTA_ATRASO = 0.02;
export const JUROS_AO_MES = 0.01;
/** Espera a compensação bancária antes de considerar o boleto atrasado. */
export const CARENCIA_DIAS = 5;
export const PRAZO_SEGUNDA_VIA = 5;
export const MAX_SEGUNDAS_VIAS = 3;
export const DIAS_AVISO_EMAIL = 3;
const SUFIXO_SEGUNDA_VIA = ' (2ª via com multa e juros)';

export interface Pagador {
  nome: string;
  cpf: string;
  email: string;
  cep: string;
  rua: string;
  numero: string;
  bairro: string;
  cidade: string;
  uf: string;
}

export type StatusBoleto = 'agendado' | 'emitindo' | 'pendente' | 'pago' | 'cancelado';

export interface Boleto {
  id: string;
  grupo_id: string;
  parcela: number;
  total_parcelas: number;
  valor: number;
  vencimento: string;
  status: StatusBoleto;
  link: string | null;
  linha_digitavel: string | null;
  erro: string | null;
  segunda_via: number;
  email_enviado_em: string | null;
}

const DIA_MS = 86_400_000;
const utc = (iso: string) => Date.parse(`${iso}T00:00:00Z`);

export function dataValida(iso: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(iso) && !Number.isNaN(utc(iso)) && new Date(utc(iso)).toISOString().startsWith(iso);
}

export function somarDias(iso: string, dias: number): string {
  return new Date(utc(iso) + dias * DIA_MS).toISOString().slice(0, 10);
}

/** Multa única de 2% + juros de 1% ao mês (por dia) até o novo vencimento, sobre o valor original. */
export function valorSegundaVia(valorOriginal: number, vencimentoOriginal: string, novoVencimento: string): number {
  const dias = Math.max(0, diasAte(novoVencimento, vencimentoOriginal));
  const centavos = Math.round(valorOriginal * 100);
  return Math.round(centavos * (1 + MULTA_ATRASO + (JUROS_AO_MES * dias) / 30)) / 100;
}

export function descricaoSegundaVia(descricao: string): string {
  return descricao.replace(SUFIXO_SEGUNDA_VIA, '') + SUFIXO_SEGUNDA_VIA;
}

/** E-mail: de 3 dias antes até o vencimento; a 2ª via vai assim que sai. Vencido não vai. */
export function deveEnviarEmail(b: { vencimento: string; segunda_via: number }, hoje: string): boolean {
  const dias = diasAte(b.vencimento, hoje);
  return dias >= 0 && (b.segunda_via > 0 || dias <= DIAS_AVISO_EMAIL);
}

export function podeEmitir(vencimento: string, hoje: string): boolean {
  const dias = diasAte(vencimento, hoje);
  return dias >= 1 && dias <= DIAS_MAXIMOS;
}

/** Soma meses mantendo o dia; em mês curto, usa o último dia (31/01 → 28/02). */
/** Divide o total em parcelas mensais; os centavos que sobram vão para as primeiras. */
export function parcelar(total: number, parcelas: number, primeiroVencimento: string) {
  const centavos = Math.round(total * 100);
  const base = Math.floor(centavos / parcelas);
  const sobra = centavos - base * parcelas;
  return Array.from({ length: parcelas }, (_, i) => ({
    parcela: i + 1,
    valor: (base + (i < sobra ? 1 : 0)) / 100,
    vencimento: somarMeses(primeiroVencimento, i),
  }));
}

const texto = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

/** Confere os dados exigidos pelo Mercado Pago para boleto. */
export function lerPagador(entrada: unknown): { pagador: Pagador } | { erro: string } {
  const e = (entrada ?? {}) as Record<string, unknown>;
  const p: Pagador = {
    nome: texto(e.nome),
    cpf: limparCPF(texto(e.cpf)),
    email: texto(e.email),
    cep: texto(e.cep).replace(/\D/g, ''),
    rua: texto(e.rua),
    numero: texto(e.numero) || 'S/N',
    bairro: texto(e.bairro),
    cidade: texto(e.cidade),
    uf: texto(e.uf).toUpperCase(),
  };
  if (p.nome.split(/\s+/).length < 2) return { erro: 'Informe nome e sobrenome do pagador.' };
  if (!validarCPF(p.cpf)) return { erro: 'CPF do pagador inválido.' };
  if (!/^\S+@\S+\.\S+$/.test(p.email)) return { erro: 'E-mail do pagador inválido.' };
  if (p.cep.length !== 8) return { erro: 'CEP precisa ter 8 números.' };
  if (!p.rua || !p.bairro || !p.cidade) return { erro: 'Preencha rua, bairro e cidade.' };
  if (!/^[A-Z]{2}$/.test(p.uf)) return { erro: 'UF precisa ter 2 letras.' };
  return { pagador: p };
}

/** Corpo do POST /v1/payments do Mercado Pago para um boleto. */
export function corpoPagamentoBoleto(opts: {
  id: string;
  valor: number;
  vencimento: string;
  descricao: string;
  pagador: Pagador;
  urlNotificacao?: string;
}) {
  const [primeiro, ...resto] = opts.pagador.nome.split(/\s+/);
  const p = opts.pagador;
  return {
    transaction_amount: opts.valor,
    description: opts.descricao,
    payment_method_id: 'bolbradesco',
    external_reference: opts.id,
    date_of_expiration: `${opts.vencimento}T23:59:59.000-03:00`,
    ...(opts.urlNotificacao ? { notification_url: opts.urlNotificacao } : {}),
    payer: {
      email: p.email,
      first_name: primeiro,
      last_name: resto.join(' '),
      identification: { type: 'CPF', number: p.cpf },
      address: {
        zip_code: p.cep,
        street_name: p.rua,
        street_number: p.numero,
        neighborhood: p.bairro,
        city: p.cidade,
        federal_unit: p.uf,
      },
    },
  };
}
