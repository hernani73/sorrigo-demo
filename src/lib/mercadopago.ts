import 'server-only';
import { createHmac, timingSafeEqual } from 'crypto';
import { urlBase } from '@/lib/publico';

// Preço mensal (BRL) de cada plano — precisa bater com o CHECK de clinicas.plano
// e com o que a landing (hernanisouza.com.br/sorrigo) anuncia.
export const PRECOS_PLANO: Record<string, number> = {
  essencial: 69,
  consultorio: 129,
  sistema_site: 249,
};

// Valores de tabelas anteriores: quem já assina continua pagando o valor antigo,
// e o webhook precisa continuar reconhecendo o plano dessas assinaturas.
const PRECOS_ANTIGOS: Record<number, string> = {
  89: 'essencial',
  149: 'consultorio',
};

const NOMES_PLANO: Record<string, string> = {
  essencial: 'SorriGo Essencial',
  consultorio: 'SorriGo Consultório',
  sistema_site: 'SorriGo Sistema + Site',
};

function tokenAcesso(): string | null {
  return process.env.MERCADOPAGO_ACCESS_TOKEN?.trim() || null;
}

type PreapprovalMP = {
  id: string;
  status: string; // pending | authorized | paused | cancelled
  init_point?: string;
  payer_id?: number;
  external_reference?: string;
  reason?: string;
  auto_recurring?: { transaction_amount?: number };
};

/**
 * Cria uma assinatura recorrente (preapproval) no Mercado Pago para uma clínica.
 * `external_reference` = clinica_id, para o webhook saber qual clínica atualizar.
 * Devolve o link de checkout (init_point) para redirecionar o dono.
 */
export async function criarAssinatura(opts: {
  clinicaId: string;
  plano: string;
  email: string;
}): Promise<{ id: string; initPoint: string } | { erro: string }> {
  const token = tokenAcesso();
  if (!token) return { erro: 'MERCADOPAGO_ACCESS_TOKEN não configurado' };

  const preco = PRECOS_PLANO[opts.plano];
  if (!preco) return { erro: 'plano inválido' };

  const resposta = await fetch('https://api.mercadopago.com/preapproval', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      reason: NOMES_PLANO[opts.plano] ?? 'SorriGo',
      external_reference: opts.clinicaId,
      payer_email: opts.email,
      back_url: `${urlBase()}/assinatura`,
      auto_recurring: {
        frequency: 1,
        frequency_type: 'months',
        transaction_amount: preco,
        currency_id: 'BRL',
      },
    }),
  });

  if (!resposta.ok) {
    const corpo = await resposta.text().catch(() => '');
    console.error('mercadopago: erro ao criar assinatura', resposta.status, corpo);
    return { erro: 'falha ao criar assinatura no Mercado Pago' };
  }

  const dados = (await resposta.json()) as PreapprovalMP;
  if (!dados.init_point) return { erro: 'Mercado Pago não devolveu link de checkout' };
  return { id: dados.id, initPoint: dados.init_point };
}

export async function buscarAssinatura(id: string): Promise<PreapprovalMP | null> {
  const token = tokenAcesso();
  if (!token) return null;
  const resposta = await fetch(`https://api.mercadopago.com/preapproval/${id}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!resposta.ok) return null;
  return (await resposta.json()) as PreapprovalMP;
}

/** Cancela a cobrança recorrente no Mercado Pago (antes de excluir uma clínica). */
export async function cancelarAssinatura(id: string): Promise<{ ok: true } | { erro: string }> {
  const token = tokenAcesso();
  if (!token) return { erro: 'MERCADOPAGO_ACCESS_TOKEN não configurado' };
  const resposta = await fetch(`https://api.mercadopago.com/preapproval/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ status: 'cancelled' }),
  });
  if (!resposta.ok) return { erro: 'falha ao cancelar a assinatura no Mercado Pago' };
  return { ok: true };
}

/**
 * Valida a assinatura HMAC do webhook do Mercado Pago (header x-signature),
 * conforme https://www.mercadopago.com.br/developers — evita que qualquer um
 * poste notificações falsas que mudem o status de cobrança de uma clínica.
 */
export function validarAssinaturaWebhook(request: Request, dataId: string): boolean {
  const segredo = process.env.MERCADOPAGO_WEBHOOK_SECRET?.trim();
  if (!segredo) return false;

  const assinatura = request.headers.get('x-signature');
  const requestId = request.headers.get('x-request-id');
  if (!assinatura || !requestId) return false;

  const partes = Object.fromEntries(
    assinatura.split(',').map((p) => {
      const [k, v] = p.split('=');
      return [k?.trim(), v?.trim()];
    })
  );
  const ts = partes.ts;
  const v1Recebido = partes.v1;
  if (!ts || !v1Recebido) return false;

  const manifest = `id:${dataId.toLowerCase()};request-id:${requestId};ts:${ts};`;
  const v1Esperado = createHmac('sha256', segredo).update(manifest).digest('hex');

  const a = Buffer.from(v1Recebido);
  const b = Buffer.from(v1Esperado);
  return a.length === b.length && timingSafeEqual(a, b);
}

// Status do Mercado Pago -> status interno de clinicas.
export function statusClinicaParaPreapproval(statusMp: string): string | null {
  if (statusMp === 'authorized') return 'ativa';
  if (statusMp === 'paused') return 'atrasada';
  if (statusMp === 'cancelled') return 'cancelada';
  return null; // "pending" ainda não é cobrança confirmada — não muda nada
}

/**
 * Plano que o Mercado Pago realmente cobra, pelo valor mensal da assinatura.
 * O plano só pode mudar a partir daqui (webhook confirmado), nunca pelo que o
 * navegador pediu ao criar o link de checkout.
 */
export function planoDoPreapproval(p: Pick<PreapprovalMP, 'auto_recurring'>): string | null {
  const valor = p.auto_recurring?.transaction_amount;
  if (typeof valor !== 'number') return null;
  const achado = Object.entries(PRECOS_PLANO).find(([, preco]) => preco === valor);
  return achado ? achado[0] : (PRECOS_ANTIGOS[valor] ?? null);
}
