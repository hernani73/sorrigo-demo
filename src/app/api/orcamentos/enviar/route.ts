import { enviarEmail } from '@/lib/enviar-email';
import { NextResponse } from 'next/server';
import { supabaseServidor } from '@/lib/supabase-servidor';
import { usuarioDaEquipe } from '@/lib/equipe';
import { escaparHtml, explicarErroEmail, identidadeDoEmail } from '@/lib/lembretes';
import { lerOrcamento } from '@/lib/orcamentos-servidor';
import { TOKEN_UUID, linkOrcamento } from '@/lib/publico';
import { moeda } from '@/lib/formatar';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Envia ao paciente, por e-mail, o link do orçamento (só a equipe).
export async function POST(request: Request) {
  const supabase = supabaseServidor();
  if (!supabase) return NextResponse.json({ erro: 'servidor mal configurado' }, { status: 500 });

  const acesso = await usuarioDaEquipe(supabase, request);
  if ('erro' in acesso) return NextResponse.json({ erro: acesso.erro }, { status: acesso.status });

  let orcamentoId: unknown;
  try {
    ({ orcamentoId } = await request.json());
  } catch {
    return NextResponse.json({ erro: 'JSON inválido' }, { status: 400 });
  }
  if (typeof orcamentoId !== 'string' || !TOKEN_UUID.test(orcamentoId)) {
    return NextResponse.json({ erro: 'orcamentoId inválido' }, { status: 400 });
  }

  // Isolamento multi-tenant: o orçamento precisa ser da clínica do usuário
  // (as rotas de servidor usam service_role e passam por cima da RLS).
  const { data: dono } = await supabase.from('orcamentos').select('clinica_id').eq('id', orcamentoId).maybeSingle();
  if (!dono) return NextResponse.json({ erro: 'orçamento não encontrado' }, { status: 404 });
  const { data: daClinica } = await supabase.rpc('is_membro', {
    _user_id: acesso.user.id,
    _clinica_id: dono.clinica_id,
  });
  if (!daClinica) return NextResponse.json({ erro: 'orçamento de outra clínica' }, { status: 403 });

  const o = await lerOrcamento(supabase, { id: orcamentoId });
  if (!o) return NextResponse.json({ erro: 'orçamento não encontrado' }, { status: 404 });
  const email = o.paciente?.email?.trim();
  if (!email || !email.includes('@')) {
    return NextResponse.json({ erro: 'paciente sem e-mail cadastrado' }, { status: 400 });
  }

  const link = linkOrcamento(o.token);
  const quem = await identidadeDoEmail(supabase, dono.clinica_id);
  const primeiroNome = escaparHtml((o.paciente?.nome ?? '').split(' ')[0]);
  const parcelamento =
    o.parcelas > 1
      ? `<br/>Pagamento: ${o.entrada > 0 ? `entrada de ${moeda(o.entrada)} + ` : ''}${o.parcelas}x de ${moeda(
          Math.max(0, o.total - o.entrada) / o.parcelas
        )}`
      : '';
  const html = `
    <div style="font-family: Arial, sans-serif; font-size: 14px; color: #333; line-height: 1.6; max-width: 520px;">
      <p style="font-size: 16px; font-weight: bold; color: #4048d8; margin: 0 0 12px;">${escaparHtml(quem.nome)}</p>
      <p>Olá ${primeiroNome}, segue o orçamento nº ${o.numero} do seu tratamento.</p>
      <p><strong>Total: ${moeda(o.total)}</strong>${parcelamento}</p>
      <p style="margin: 24px 0;">
        <a href="${link}" style="background: #4048d8; color: #fff; text-decoration: none; padding: 12px 20px; border-radius: 8px; font-weight: bold;">
          Ver orçamento completo
        </a>
      </p>
      <p style="font-size: 12px; color: #777;">Pelo link você pode ver os itens, imprimir e aprovar o orçamento.<br/>${link}</p>
    </div>`;

  try {
    const { error } = await enviarEmail({
      from: quem.from,
      replyTo: quem.replyTo,
      to: email,
      subject: `Orçamento nº ${o.numero} - ${quem.nome}`,
      html,
      text: `Olá, segue o orçamento nº ${o.numero} (total ${moeda(o.total)}). Veja e aprove: ${link}`,
    });
    if (error) throw new Error(error.message);
  } catch (error) {
    console.error('Erro ao enviar orçamento:', error);
    return NextResponse.json({ erro: explicarErroEmail(error) }, { status: 500 });
  }

  const agora = new Date().toISOString();
  await supabase
    .from('orcamentos')
    .update(o.status === 'RASCUNHO' ? { status: 'ENVIADO', enviado_em: agora } : { enviado_em: agora })
    .eq('id', o.id);

  return NextResponse.json({ sucesso: true });
}
