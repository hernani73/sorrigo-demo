// Novo aceite dos Termos quando a versão muda. Só o administrador da clínica vê o aviso
// e aceita; a versão, o momento e o IP ficam gravados como no cadastro.
import { NextResponse } from 'next/server';
import { usuarioDaEquipe } from '@/lib/equipe';
import { VERSAO_TERMOS } from '@/lib/legal';
import { ipDaRequisicao } from '@/lib/limiteCadastro';
import { supabaseServidor } from '@/lib/supabase-servidor';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const SEM_CACHE = { 'Cache-Control': 'no-store' };

async function clinicaDoAdmin(request: Request) {
  const supabase = supabaseServidor();
  if (!supabase) return { erro: 'servidor mal configurado', status: 500 as const };
  const acesso = await usuarioDaEquipe(supabase, request);
  if ('erro' in acesso) return acesso;
  const { data } = await supabase
    .from('clinica_usuarios')
    .select('clinica_id, papel')
    .eq('user_id', acesso.user.id)
    .eq('ativo', true)
    .order('criado_em')
    .limit(1)
    .maybeSingle();
  const vinculo = data as { clinica_id: string; papel: string } | null;
  return { supabase, clinicaId: vinculo?.papel === 'admin' ? vinculo.clinica_id : null };
}

export async function GET(request: Request) {
  const c = await clinicaDoAdmin(request);
  if ('erro' in c) return NextResponse.json({ erro: c.erro }, { status: c.status });
  if (!c.clinicaId) return NextResponse.json({ pendente: false }, { headers: SEM_CACHE });
  const { data, error } = await c.supabase.from('clinicas').select('termos_versao').eq('id', c.clinicaId).maybeSingle();
  // Na dúvida (erro ou coluna ausente), não mostra o aviso.
  const pendente = !error && !!data && data.termos_versao !== VERSAO_TERMOS;
  return NextResponse.json({ pendente }, { headers: SEM_CACHE });
}

export async function POST(request: Request) {
  const c = await clinicaDoAdmin(request);
  if ('erro' in c) return NextResponse.json({ erro: c.erro }, { status: c.status });
  if (!c.clinicaId) return NextResponse.json({ erro: 'apenas o administrador aceita os termos' }, { status: 403 });
  // Aceita só a versão que a tela mostrou.
  const corpo = (await request.json().catch(() => null)) as { versao?: unknown } | null;
  if (corpo?.versao !== VERSAO_TERMOS) {
    return NextResponse.json({ erro: 'os termos mudaram; recarregue a página' }, { status: 409 });
  }
  const { error } = await c.supabase
    .from('clinicas')
    .update({
      termos_versao: VERSAO_TERMOS,
      termos_aceitos_em: new Date().toISOString(),
      termos_aceitos_ip: ipDaRequisicao(request),
    })
    .eq('id', c.clinicaId);
  if (error) {
    console.error('Erro ao gravar o aceite dos termos', error);
    return NextResponse.json({ erro: 'não foi possível gravar o aceite' }, { status: 500 });
  }
  return NextResponse.json({ ok: true }, { headers: SEM_CACHE });
}
