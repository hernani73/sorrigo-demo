import { NextResponse } from 'next/server';
import { usuarioDaEquipe } from '@/lib/equipe';
import { supabaseServidor } from '@/lib/supabase-servidor';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Consulta o ViaCEP pelo servidor (o navegador não chama sites de terceiros por causa da CSP).
export async function GET(request: Request, { params }: { params: Promise<{ cep: string }> }) {
  const supabase = supabaseServidor();
  if (!supabase) return NextResponse.json({ erro: 'servidor mal configurado' }, { status: 500 });
  const acesso = await usuarioDaEquipe(supabase, request);
  if ('erro' in acesso) return NextResponse.json({ erro: acesso.erro }, { status: acesso.status });

  const { cep } = await params;
  if (!/^\d{8}$/.test(cep)) return NextResponse.json({ erro: 'CEP inválido' }, { status: 400 });

  try {
    const r = await fetch(`https://viacep.com.br/ws/${cep}/json/`, { signal: AbortSignal.timeout(5000) });
    if (!r.ok) return NextResponse.json({ erro: 'consulta indisponível' }, { status: 502 });
    return NextResponse.json(await r.json(), { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ erro: 'consulta indisponível' }, { status: 502 });
  }
}
