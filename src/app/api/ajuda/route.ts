// Formulário de Ajuda: envia a dúvida, o comentário ou a crítica ao e-mail do responsável.
import { NextResponse } from 'next/server';
import { Resend } from 'resend';
import { validarMensagem } from '@/lib/ajuda';
import { usuarioDaEquipe } from '@/lib/equipe';
import { CONTATO_PRIVACIDADE } from '@/lib/legal';
import { escaparHtml, remetentePaciente } from '@/lib/lembretes';
import { remetenteDoSistema } from '@/lib/remetente';
import { supabaseServidor } from '@/lib/supabase-servidor';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Limite simples por pessoa (vale para cada instância do servidor).
const POR_HORA = 5;
const envios = new Map<string, number[]>();

export async function POST(request: Request) {
  const supabase = supabaseServidor();
  if (!supabase) return NextResponse.json({ erro: 'servidor mal configurado' }, { status: 500 });
  const acesso = await usuarioDaEquipe(supabase, request);
  if ('erro' in acesso) return NextResponse.json({ erro: acesso.erro }, { status: acesso.status });

  const corpo = (await request.json().catch(() => null)) as { tipo?: unknown; mensagem?: unknown } | null;
  const dados = validarMensagem(corpo?.tipo, corpo?.mensagem);
  if ('erro' in dados) return NextResponse.json({ erro: dados.erro }, { status: 400 });

  const agora = Date.now();
  const recentes = (envios.get(acesso.user.id) ?? []).filter((t) => agora - t < 3_600_000);
  if (recentes.length >= POR_HORA) {
    return NextResponse.json({ erro: 'muitas mensagens em pouco tempo; tente daqui a uma hora' }, { status: 429 });
  }

  const chave = process.env.RESEND_API_KEY;
  if (!chave) return NextResponse.json({ erro: 'o envio de e-mail não está configurado' }, { status: 503 });

  const { data: vinculo } = await supabase
    .from('clinica_usuarios')
    .select('clinicas(nome)')
    .eq('user_id', acesso.user.id)
    .eq('ativo', true)
    .order('criado_em')
    .limit(1)
    .maybeSingle();
  const clinica = (vinculo as { clinicas?: { nome?: string } | null } | null)?.clinicas?.nome ?? '';
  const email = acesso.user.email ?? '';
  const assunto = `SorriGo Ajuda: ${dados.tipo}${clinica ? ` (${clinica})` : ''}`;
  const texto = `${dados.tipo}\nClínica: ${clinica}\nDe: ${email}\n\n${dados.mensagem}`;

  const resend = new Resend(chave);
  const { error } = await resend.emails.send({
    from: remetenteDoSistema(remetentePaciente()),
    to: CONTATO_PRIVACIDADE,
    replyTo: email || undefined,
    subject: assunto,
    html: `<div style="font-family:Arial,sans-serif;font-size:14px;white-space:pre-wrap">${escaparHtml(texto)}</div>`,
    text: texto,
  });
  if (error) {
    console.error('ajuda: falha no envio', error.message);
    return NextResponse.json({ erro: 'não foi possível enviar agora' }, { status: 502 });
  }
  envios.set(acesso.user.id, [...recentes, agora]);
  return NextResponse.json({ ok: true });
}
