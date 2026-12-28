import { NextResponse } from 'next/server';
import { supabaseServidor } from '@/lib/supabase-servidor';
import { exigirDesenvolvedor } from '@/lib/desenvolvedor';
import { atalhos, servicos } from '@/lib/ferramentas';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Situação do sistema e atalhos para os painéis externos. Só para o desenvolvedor.
export async function GET(request: Request) {
  const supabase = supabaseServidor();
  if (!supabase) return NextResponse.json({ erro: 'servidor mal configurado' }, { status: 500 });

  const acesso = await exigirDesenvolvedor(supabase, request);
  if ('erro' in acesso) return NextResponse.json({ erro: acesso.erro }, { status: acesso.status });

  const inicio = Date.now();
  const { error } = await supabase.from('clinicas').select('id').limit(1);
  const banco = { ok: !error, ms: Date.now() - inicio };

  const env = process.env;
  return NextResponse.json(
    {
      banco,
      servicos: servicos(env),
      publicacao: {
        ambiente: env.VERCEL_ENV ?? 'local',
        regiao: env.VERCEL_REGION ?? null,
        commit: env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? null,
        mensagem: env.VERCEL_GIT_COMMIT_MESSAGE?.split('\n')[0] ?? null,
      },
      atalhos: atalhos(env),
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
