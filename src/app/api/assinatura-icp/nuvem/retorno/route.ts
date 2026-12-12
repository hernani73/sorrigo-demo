import { NextResponse } from 'next/server';
import { assinarDonoTokenNuvem, configCsc, lerDonoTokenNuvem, trocarCodigo } from '@/lib/assinatura-icp/csc';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Para onde o provedor devolve o titular depois de autorizar (CSC_REDIRECT_URI).
// Guarda o token só em cookie httpOnly de curta duração; nunca vai para a página.
export async function GET(req: Request) {
  const url = new URL(req.url);
  const volta = (ok: boolean) => NextResponse.redirect(new URL(`/assinatura-digital?nuvem=${ok ? 'ok' : 'erro'}`, url.origin));

  const cfg = configCsc();
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const cookies = req.headers.get('cookie') ?? '';
  const esperado = /(?:^|;\s*)icp_state=([^;]+)/.exec(cookies)?.[1];
  const dono = cfg ? lerDonoTokenNuvem(/(?:^|;\s*)icp_owner=([^;]+)/.exec(cookies)?.[1], cfg.clientSecret) : null;
  if (!cfg || !code || !state || !esperado || state !== esperado || !dono) return volta(false);

  try {
    const token = await trocarCodigo(cfg, code);
    const res = volta(true);
    res.cookies.set('icp_token', token, { httpOnly: true, secure: true, sameSite: 'lax', path: '/api/assinatura-icp', maxAge: 900 });
    res.cookies.set('icp_owner', assinarDonoTokenNuvem(dono, cfg.clientSecret), {
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
      path: '/api/assinatura-icp',
      maxAge: 900,
    });
    res.cookies.delete({ name: 'icp_state', path: '/api/assinatura-icp' });
    return res;
  } catch {
    return volta(false);
  }
}
