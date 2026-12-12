import { NextResponse } from 'next/server';
import { assinarNaNuvem, certificadosDaNuvem, configCsc, lerDonoTokenNuvem } from '@/lib/assinatura-icp/csc';
import { assinarPdf, gerarPdf } from '@/lib/assinatura-icp/pdf';
import { exigirEquipe, lerDocumento, respostaPdf } from '@/lib/assinatura-icp/rota';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Assina com o certificado em nuvem já autorizado (cookie de /nuvem/retorno).
export async function POST(req: Request) {
  const acesso = await exigirEquipe(req);
  if ('erro' in acesso) return acesso.erro;
  const cfg = configCsc();
  if (!cfg) return NextResponse.json({ error: 'assinatura em nuvem não configurada' }, { status: 501 });

  const token = /(?:^|;\s*)icp_token=([^;]+)/.exec(req.headers.get('cookie') ?? '')?.[1];
  if (!token) return NextResponse.json({ error: 'autorize o certificado em nuvem primeiro' }, { status: 401 });
  const dono = lerDonoTokenNuvem(/(?:^|;\s*)icp_owner=([^;]+)/.exec(req.headers.get('cookie') ?? '')?.[1], cfg.clientSecret);
  if (dono !== acesso.user.id) {
    return NextResponse.json({ error: 'autorize novamente o certificado nesta conta' }, { status: 403 });
  }

  const corpo = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const doc = lerDocumento(corpo?.titulo, corpo?.texto, corpo?.cabecalho);
  if (typeof doc === 'string') return NextResponse.json({ error: doc }, { status: 400 });
  const otp = typeof corpo?.otp === 'string' && corpo.otp.length <= 20 ? corpo.otp : undefined;

  try {
    const { credentialId, cadeia } = await certificadosDaNuvem(cfg, token);
    const pdf = await gerarPdf(doc);
    const assinado = await assinarPdf(pdf, cadeia, (d) => assinarNaNuvem(cfg, token, credentialId, d, otp), doc.titulo);
    return respostaPdf(assinado, `${doc.titulo.replace(/[^\w-]+/g, '_')}-assinado.pdf`);
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'não foi possível assinar' }, { status: 422 });
  }
}
