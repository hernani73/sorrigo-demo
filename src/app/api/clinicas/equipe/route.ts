// Equipe da clínica, gerida pelo admin: lista, cadastra (com login e senha provisória)
// e muda papel ou bloqueia o acesso. Só o admin ativo da clínica usa; service_role.
import { NextResponse } from 'next/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import { usuarioDaEquipe } from '@/lib/equipe';
import { supabaseServidor } from '@/lib/supabase-servidor';
import { papelDoBanco } from '@/lib/papeis';
import {
  bloqueioAlteracao,
  papelParaGravar,
  validarAlteracaoMembro,
  validarMembroNovo,
} from '@/lib/membrosClinica';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const SEM_CACHE = { 'Cache-Control': 'no-store' };
const RECEPCAO_INDISPONIVEL =
  'O papel Recepção passa a existir depois da atualização do banco (migração 20261229). Por enquanto, cadastre como Dentista ou Admin.';

type Acesso = { supabase: SupabaseClient; eu: string; clinicaId: string };

async function adminDaClinica(request: Request): Promise<Acesso | NextResponse> {
  const supabase = supabaseServidor();
  if (!supabase) return NextResponse.json({ erro: 'servidor mal configurado' }, { status: 500 });
  const acesso = await usuarioDaEquipe(supabase, request);
  if ('erro' in acesso) return NextResponse.json({ erro: acesso.erro }, { status: acesso.status });

  const { data } = await supabase
    .from('clinica_usuarios')
    .select('clinica_id, papel')
    .eq('user_id', acesso.user.id)
    .eq('ativo', true)
    .order('criado_em')
    .limit(1)
    .maybeSingle();
  if (!data) return NextResponse.json({ erro: 'clínica não encontrada' }, { status: 404 });
  if (data.papel !== 'admin') {
    return NextResponse.json({ erro: 'só o admin da clínica cadastra a equipe' }, { status: 403 });
  }
  return { supabase, eu: acesso.user.id, clinicaId: data.clinica_id };
}

// A migração 20261229 (papéis admin/dentista/recepção) já foi aplicada?
async function migracaoAplicada(supabase: SupabaseClient, eu: string, clinicaId: string): Promise<boolean> {
  const { error } = await supabase.rpc('pode_ver_clinico', { _user_id: eu, _clinica_id: clinicaId });
  return error?.code !== 'PGRST202';
}

async function equipeDaClinica(supabase: SupabaseClient, clinicaId: string) {
  const { data, error } = await supabase
    .from('clinica_usuarios')
    .select('user_id, papel, ativo, criado_em')
    .eq('clinica_id', clinicaId)
    .order('criado_em');
  if (error) throw new Error(error.message);
  return (data ?? []).map((m) => ({ ...m, papel: papelDoBanco(m.papel) }));
}

export async function GET(request: Request) {
  const acesso = await adminDaClinica(request);
  if (acesso instanceof NextResponse) return acesso;
  const { supabase, eu, clinicaId } = acesso;

  const membros = await equipeDaClinica(supabase, clinicaId);
  const equipe = await Promise.all(
    membros.map(async (m) => {
      const { data } = await supabase.auth.admin.getUserById(m.user_id);
      const meta = (data.user?.user_metadata ?? {}) as { nome_completo?: string; trocar_senha?: boolean };
      return {
        user_id: m.user_id,
        nome: meta.nome_completo ?? null,
        email: data.user?.email ?? null,
        papel: m.papel,
        ativo: m.ativo,
        voce: m.user_id === eu,
        primeiro_acesso_pendente: meta.trocar_senha === true,
        ultimo_acesso: data.user?.last_sign_in_at ?? null,
      };
    })
  );
  const recepcaoDisponivel = await migracaoAplicada(supabase, eu, clinicaId);
  return NextResponse.json({ equipe, recepcaoDisponivel }, { headers: SEM_CACHE });
}

export async function POST(request: Request) {
  const acesso = await adminDaClinica(request);
  if (acesso instanceof NextResponse) return acesso;
  const { supabase, eu, clinicaId } = acesso;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ erro: 'JSON inválido' }, { status: 400 });
  }
  const v = validarMembroNovo(body);
  if ('erro' in v) return NextResponse.json({ erro: v.erro }, { status: 400 });
  const { nome, email, papel, senha } = v.ok;

  const papelBanco = papelParaGravar(papel, await migracaoAplicada(supabase, eu, clinicaId));
  if (!papelBanco) return NextResponse.json({ erro: RECEPCAO_INDISPONIVEL }, { status: 409 });

  // Conta nova, com e-mail já confirmado. No primeiro acesso a pessoa troca a senha
  // provisória (trocar_senha) e cadastra o aplicativo autenticador.
  const { data: criado, error: erroUser } = await supabase.auth.admin.createUser({
    email,
    password: senha,
    email_confirm: true,
    user_metadata: { nome_completo: nome, trocar_senha: true },
  });
  if (erroUser || !criado?.user) {
    const existe = /registered|already|exists/i.test(erroUser?.message ?? '');
    return NextResponse.json(
      {
        erro: existe
          ? 'Já existe uma conta com esse e-mail. Use outro e-mail ou fale com o suporte da SorriGo.'
          : 'Não foi possível criar a conta.',
      },
      { status: existe ? 409 : 500 }
    );
  }

  const { error: erroMembro } = await supabase
    .from('clinica_usuarios')
    .insert({ clinica_id: clinicaId, user_id: criado.user.id, papel: papelBanco, ativo: true });
  if (erroMembro) {
    // Sem o vínculo, a conta não serve para nada: desfaz para o e-mail ficar livre.
    await supabase.auth.admin.deleteUser(criado.user.id);
    console.error('Erro ao vincular membro à clínica', erroMembro);
    return NextResponse.json({ erro: 'Não foi possível cadastrar na equipe.' }, { status: 500 });
  }

  return NextResponse.json({ ok: true, user_id: criado.user.id }, { status: 201, headers: SEM_CACHE });
}

export async function PATCH(request: Request) {
  const acesso = await adminDaClinica(request);
  if (acesso instanceof NextResponse) return acesso;
  const { supabase, eu, clinicaId } = acesso;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ erro: 'JSON inválido' }, { status: 400 });
  }
  const v = validarAlteracaoMembro(body);
  if ('erro' in v) return NextResponse.json({ erro: v.erro }, { status: 400 });

  const equipe = await equipeDaClinica(supabase, clinicaId);
  const bloqueio = bloqueioAlteracao(v.ok, eu, equipe);
  if (bloqueio) return NextResponse.json({ erro: bloqueio }, { status: 409 });

  const mudanca: { papel?: string; ativo?: boolean } = {};
  if (v.ok.papel) {
    const papelBanco = papelParaGravar(v.ok.papel, await migracaoAplicada(supabase, eu, clinicaId));
    if (!papelBanco) return NextResponse.json({ erro: RECEPCAO_INDISPONIVEL }, { status: 409 });
    mudanca.papel = papelBanco;
  }
  if (v.ok.ativo !== undefined) mudanca.ativo = v.ok.ativo;

  const { error } = await supabase
    .from('clinica_usuarios')
    .update(mudanca)
    .eq('clinica_id', clinicaId)
    .eq('user_id', v.ok.userId);
  if (error) {
    console.error('Erro ao alterar membro', error);
    return NextResponse.json({ erro: 'Não foi possível salvar.' }, { status: 500 });
  }
  return NextResponse.json({ ok: true }, { headers: SEM_CACHE });
}
