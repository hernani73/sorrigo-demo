import { avisarSuporte } from '@/lib/aviso-suporte';
import { NextResponse } from 'next/server';
import { supabaseServidor } from '@/lib/supabase-servidor';
import { usuarioAutenticado } from '@/lib/equipe';
import { criarAssinatura, PRECOS_PLANO } from '@/lib/mercadopago';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Cria (ou retoma) a assinatura no Mercado Pago da clínica do usuário logado,
// e devolve o link de checkout. Chamado pelo botão "Assinar agora" em /assinatura.
// Não exige acesso liberado (usuarioAutenticado, não usuarioDaEquipe): é exatamente
// isso que uma clínica suspensa/trial-vencido precisa fazer para voltar a usar.
export async function POST(request: Request) {
  const supabase = supabaseServidor();
  if (!supabase) return NextResponse.json({ erro: 'servidor mal configurado' }, { status: 500 });

  const acesso = await usuarioAutenticado(supabase, request);
  if ('erro' in acesso) return NextResponse.json({ erro: acesso.erro }, { status: acesso.status });

  let plano: unknown;
  try {
    ({ plano } = await request.json());
  } catch {
    return NextResponse.json({ erro: 'JSON inválido' }, { status: 400 });
  }
  if (typeof plano !== 'string' || !(plano in PRECOS_PLANO)) {
    return NextResponse.json({ erro: 'plano inválido' }, { status: 400 });
  }

  // A clínica do usuário, seja qual for o status de cobrança (membership pura,
  // via service_role — não passa pela RLS/estado de acesso).
  const { data: membro, error: erroMembro } = await supabase
    .from('clinica_usuarios')
    .select('clinica_id, papel')
    .eq('user_id', acesso.user.id)
    .eq('ativo', true)
    .order('clinica_id')
    .limit(1)
    .maybeSingle();
  if (erroMembro || !membro) {
    return NextResponse.json({ erro: 'você não é membro de nenhuma clínica' }, { status: 403 });
  }
  if (membro.papel !== 'admin') {
    return NextResponse.json({ erro: 'só o admin da clínica pode assinar' }, { status: 403 });
  }

  const { data: clinica } = await supabase
    .from('clinicas')
    .select('id, nome')
    .eq('id', membro.clinica_id)
    .maybeSingle();
  if (!clinica) return NextResponse.json({ erro: 'clínica não encontrada' }, { status: 404 });

  const email = acesso.user.email;
  if (!email) return NextResponse.json({ erro: 'usuário sem e-mail cadastrado' }, { status: 400 });

  const resultado = await criarAssinatura({ clinicaId: clinica.id, plano, email });
  if ('erro' in resultado) {
    await avisarSuporte('assinatura não abriu o pagamento', {
      Clínica: clinica.nome, 'E-mail': email, Plano: plano, Motivo: resultado.erro,
    });
    return NextResponse.json(
      { erro: 'Não foi possível abrir o pagamento agora. Já fomos avisados e vamos entrar em contato.' },
      { status: 502 }
    );
  }

  // O plano NÃO é gravado aqui: só o webhook, depois que o Mercado Pago
  // confirma a cobrança, muda clinicas.plano (senão bastaria pedir o link
  // do plano mais caro para liberar os recursos sem pagar).
  await supabase.from('clinicas').update({ mp_preapproval_id: resultado.id }).eq('id', clinica.id);

  return NextResponse.json({ initPoint: resultado.initPoint });
}
