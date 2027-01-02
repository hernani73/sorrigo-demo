import { NextResponse } from 'next/server';
import { usuarioDaEquipe } from '@/lib/equipe';
import { supabaseServidor } from '@/lib/supabase-servidor';
import { normalizarLinkGoogle } from '@/lib/filaWhatsApp';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Só o administrador da clínica define o link de avaliação do Google.
export async function PATCH(request: Request) {
  const supabase = supabaseServidor();
  if (!supabase) return NextResponse.json({ erro: 'servidor mal configurado' }, { status: 500 });
  const acesso = await usuarioDaEquipe(supabase, request);
  if ('erro' in acesso) return NextResponse.json({ erro: acesso.erro }, { status: acesso.status });

  const { data: vinculo } = await supabase
    .from('clinica_usuarios')
    .select('clinica_id, papel')
    .eq('user_id', acesso.user.id)
    .eq('ativo', true)
    .order('criado_em')
    .limit(1)
    .maybeSingle();
  if (!vinculo) return NextResponse.json({ erro: 'clínica não encontrada' }, { status: 404 });
  if (vinculo.papel !== 'admin') {
    return NextResponse.json({ erro: 'apenas o administrador altera o link de avaliação' }, { status: 403 });
  }

  const corpo = (await request.json().catch(() => null)) as { link?: unknown } | null;
  const bruto = typeof corpo?.link === 'string' ? corpo.link.trim() : null;
  if (bruto === null) return NextResponse.json({ erro: 'dados inválidos' }, { status: 400 });
  // Vazio remove o link.
  const link = bruto === '' ? null : normalizarLinkGoogle(bruto);
  if (bruto !== '' && !link) {
    return NextResponse.json(
      { erro: 'Use o link de avaliação do seu perfil no Google (começa com g.page, search.google.com ou maps.app.goo.gl).' },
      { status: 400 }
    );
  }

  const { error } = await supabase.from('clinicas').update({ link_avaliacao_google: link }).eq('id', vinculo.clinica_id);
  if (error) {
    console.error('Erro ao salvar o link de avaliação', error);
    return NextResponse.json({ erro: 'não foi possível salvar (a migration 20270108 foi aplicada?)' }, { status: 500 });
  }
  return NextResponse.json({ ok: true, link: link ?? '' }, { headers: { 'Cache-Control': 'no-store' } });
}
