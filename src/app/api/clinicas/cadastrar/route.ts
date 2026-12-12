// Cadastro de clínica nova (SaaS): cria o usuário admin (e-mail já confirmado) e a
// clínica em trial de 14 dias, de forma atômica. Usa service_role; chamado pela
// página /cadastro. Não habilita signup público no Supabase — tudo passa por aqui.
import { avisarSuporte } from '@/lib/aviso-suporte';
import { NextResponse } from 'next/server';
import { supabaseServidor } from '@/lib/supabase-servidor';
import { VERSAO_TERMOS } from '@/lib/legal';
import { problemaNaSenha } from '@/lib/seguranca';
import { ipDaRequisicao, mensagemLimite, registrarTentativaCadastro } from '@/lib/limiteCadastro';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const PLANOS = ['essencial', 'consultorio', 'sistema_site'];

function gerarSlug(nome: string): string {
  const s = nome
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return s || 'clinica';
}

export async function POST(req: Request) {
  const supabase = supabaseServidor();
  if (!supabase) {
    return NextResponse.json({ erro: 'servidor mal configurado' }, { status: 500 });
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ erro: 'JSON inválido' }, { status: 400 });
  }

  const nome = String(body?.nome ?? '').trim();
  const responsavel = String(body?.responsavel ?? '').trim();
  const email = String(body?.email ?? '').trim().toLowerCase();
  const senha = String(body?.senha ?? '');
  const plano = String(body?.plano ?? 'consultorio');

  if (body?.aceiteTermos !== true) {
    return NextResponse.json({ erro: 'É preciso aceitar os Termos de Uso e a Política de Privacidade.' }, { status: 400 });
  }
  if (nome.length < 2) return NextResponse.json({ erro: 'Informe o nome da clínica.' }, { status: 400 });
  if (nome.length > 120 || responsavel.length > 120) {
    return NextResponse.json({ erro: 'Nome muito longo.' }, { status: 400 });
  }
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json({ erro: 'E-mail inválido.' }, { status: 400 });
  }
  const senhaFraca = problemaNaSenha(senha, email);
  if (senhaFraca) return NextResponse.json({ erro: senhaFraca }, { status: 400 });
  if (!PLANOS.includes(plano)) return NextResponse.json({ erro: 'Plano inválido.' }, { status: 400 });

  // 0) Limite por IP contra criação de contas em massa (src/lib/limiteCadastro.ts).
  const ip = ipDaRequisicao(req);
  const limite = await registrarTentativaCadastro(supabase, ip);
  if (!limite.liberado) {
    return NextResponse.json(
      { erro: mensagemLimite(limite) },
      { status: 429, headers: { 'Retry-After': String(limite.esperarSegundos) } }
    );
  }

  // 1) Cria o usuário admin (e-mail já confirmado, sem precisar de link).
  const { data: criado, error: erroUser } = await supabase.auth.admin.createUser({
    email,
    password: senha,
    email_confirm: true,
    user_metadata: { nome_completo: responsavel || nome },
  });
  if (erroUser || !criado?.user) {
    const msg = erroUser?.message ?? '';
    console.error('cadastrar clínica: erro ao criar usuário', erroUser?.status, (erroUser as { code?: string } | null)?.code, msg);
    const existe = /registered|already|exists/i.test(msg);
    const senha = /password|weak|pwned|leaked/i.test(msg);
    if (!existe) {
      await avisarSuporte('cadastro de clínica falhou', {
        Clínica: nome, Responsável: responsavel, 'E-mail': email, Plano: plano,
        Motivo: msg || 'sem mensagem do Supabase',
      });
    }
    return NextResponse.json(
      {
        erro: existe
          ? 'Já existe uma conta com esse e-mail. Use "Esqueci a senha" na tela de login.'
          : senha
            ? 'Essa senha foi recusada por segurança. Escolha outra, que você não use em outros sites.'
            : 'Não foi possível criar a conta. Tente de novo em alguns minutos ou fale com o suporte pelo WhatsApp.',
      },
      { status: 400 }
    );
  }
  const adminId = criado.user.id;

  // 2) Slug único a partir do nome.
  const base = gerarSlug(nome);
  let slug = base;
  for (let i = 0; i < 20; i++) {
    const { data: existe } = await supabase.from('clinicas').select('id').eq('slug', slug).maybeSingle();
    if (!existe) break;
    slug = `${base}-${Math.random().toString(36).slice(2, 6)}`;
  }

  // 3) Cria a clínica (trial) + o vínculo admin, atômico.
  const { data: cid, error: erroClinica } = await supabase.rpc('criar_clinica_com_admin', {
    _nome: nome,
    _slug: slug,
    _plano: plano,
    _admin_id: adminId,
  });
  if (erroClinica || !cid) {
    // Desfaz o usuário recém-criado para não deixar órfão.
    await supabase.auth.admin.deleteUser(adminId);
    console.error('cadastrar clínica: erro ao criar clínica', erroClinica);
    await avisarSuporte('cadastro de clínica falhou', {
      Clínica: nome, Responsável: responsavel, 'E-mail': email, Plano: plano,
      Motivo: erroClinica?.message ?? 'clínica não criada',
    });
    return NextResponse.json({ erro: 'Não foi possível criar a clínica.' }, { status: 500 });
  }

  // 4) Prova do aceite (LGPD art. 6º, X): versão, momento e IP. Falha aqui não desfaz o cadastro.
  const { error: erroAceite } = await supabase
    .from('clinicas')
    .update({ termos_versao: VERSAO_TERMOS, termos_aceitos_em: new Date().toISOString(), termos_aceitos_ip: ip })
    .eq('id', cid as string);
  if (erroAceite) console.error('cadastrar clínica: aceite dos termos não gravado', erroAceite);

  return NextResponse.json({ ok: true });
}
