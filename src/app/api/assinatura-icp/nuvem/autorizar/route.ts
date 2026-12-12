import { randomUUID } from 'crypto';
import { NextResponse } from 'next/server';
import { assinarDonoTokenNuvem, configCsc, urlDeAutorizacao } from '@/lib/assinatura-icp/csc';
import { exigirEquipe } from '@/lib/assinatura-icp/rota';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Começa a autorização do certificado em nuvem (BirdID ou outro serviço CSC):
// devolve o endereço do provedor, para onde o navegador deve ir.
export async function POST(req: Request) {
  const acesso = await exigirEquipe(req);
  if ('erro' in acesso) return acesso.erro;
  const cfg = configCsc();
  if (!cfg) return NextResponse.json({ error: 'assinatura em nuvem não configurada' }, { status: 501 });

  const state = randomUUID();
  const res = NextResponse.json({ url: urlDeAutorizacao(cfg, state) });
  res.cookies.set('icp_state', state, { httpOnly: true, secure: true, sameSite: 'lax', path: '/api/assinatura-icp', maxAge: 600 });
  res.cookies.set('icp_owner', assinarDonoTokenNuvem(acesso.user.id, cfg.clientSecret), {
    httpOnly: true,
    secure: true,
    sameSite: 'lax',
    path: '/api/assinatura-icp',
    maxAge: 900,
  });
  return res;
}
