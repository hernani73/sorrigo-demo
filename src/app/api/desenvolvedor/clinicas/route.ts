import { NextResponse } from 'next/server';
import { supabaseServidor } from '@/lib/supabase-servidor';
import { exigirDesenvolvedor } from '@/lib/desenvolvedor';
import { PRECOS_PLANO } from '@/lib/mercadopago';
import { totais } from '@/lib/adminClinicas';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Lista TODAS as clínicas (as atuais e as que se cadastrarem depois) com os números
// de cada uma. Só para o desenvolvedor.
export async function GET(request: Request) {
  const supabase = supabaseServidor();
  if (!supabase) return NextResponse.json({ erro: 'servidor mal configurado' }, { status: 500 });

  const acesso = await exigirDesenvolvedor(supabase, request);
  if ('erro' in acesso) return NextResponse.json({ erro: acesso.erro }, { status: acesso.status });

  const [clinicas, resumos] = await Promise.all([
    supabase
      .from('clinicas')
      .select('id, nome, slug, plano, status, trial_ends_at, mp_preapproval_id, criado_em')
      .order('criado_em', { ascending: false })
      .limit(5000),
    supabase.rpc('resumo_clinicas'),
  ]);
  if (clinicas.error || resumos.error) {
    return NextResponse.json({ erro: 'erro ao listar clínicas' }, { status: 500 });
  }

  const porClinica = new Map<string, Record<string, unknown>>(
    (resumos.data ?? []).map((r: { clinica_id: string }) => [r.clinica_id, r])
  );
  const lista = (clinicas.data ?? []).map((c) => ({
    ...c,
    tem_assinatura: !!c.mp_preapproval_id,
    mp_preapproval_id: undefined,
    resumo: porClinica.get(c.id) ?? null,
  }));

  return NextResponse.json(
    { clinicas: lista, totais: totais(lista, PRECOS_PLANO) },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
