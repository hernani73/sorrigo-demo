// Equipe de qualquer clínica, só para o desenvolvedor (2FA exigido por exigirDesenvolvedor):
// criar membro, definir senha provisória, zerar o 2FA e remover da clínica.
// Papel e bloqueio continuam no PATCH da clínica. Tudo vai para acoes_desenvolvedor, sem senhas.
import { NextResponse } from 'next/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import { supabaseServidor } from '@/lib/supabase-servidor';
import { exigirDesenvolvedor } from '@/lib/desenvolvedor';
import { idValido } from '@/lib/adminClinicas';
import { validarMembroNovo } from '@/lib/membrosClinica';
import { problemaNaSenha } from '@/lib/seguranca';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Contexto = { params: Promise<{ id: string }> };

const NOVA_SENHA = { 'Cache-Control': 'no-store' };

async function registrar(supabase: SupabaseClient, user: { id: string; email?: string | null }, clinicaId: string, acao: string, detalhes: Record<string, unknown>) {
  await supabase.from('acoes_desenvolvedor').insert({
    clinica_id: clinicaId,
    acao,
    detalhes,
    usuario_id: user.id,
    usuario_email: user.email ?? null,
  });
}

export async function POST(request: Request, { params }: Contexto) {
  const { id } = await params;
  const supabase = supabaseServidor();
  if (!supabase) return NextResponse.json({ erro: 'servidor mal configurado' }, { status: 500 });
  const acesso = await exigirDesenvolvedor(supabase, request);
  if ('erro' in acesso) return NextResponse.json({ erro: acesso.erro }, { status: acesso.status });
  if (!idValido(id)) return NextResponse.json({ erro: 'clínica inválida' }, { status: 400 });
  const { user } = acesso;

  const corpo = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!corpo || typeof corpo !== 'object') return NextResponse.json({ erro: 'corpo inválido' }, { status: 400 });

  const { data: clinica } = await supabase.from('clinicas').select('id').eq('id', id).maybeSingle();
  if (!clinica) return NextResponse.json({ erro: 'clínica não encontrada' }, { status: 404 });

  if (corpo.acao === 'criar') {
    const v = validarMembroNovo(corpo);
    if ('erro' in v) return NextResponse.json({ erro: v.erro }, { status: 400 });
    const { nome, email, papel, senha } = v.ok;
    const { data: criado, error: erroUser } = await supabase.auth.admin.createUser({
      email,
      password: senha,
      email_confirm: true,
      user_metadata: { nome_completo: nome, trocar_senha: true },
    });
    if (erroUser || !criado?.user) {
      const existe = /registered|already|exists/i.test(erroUser?.message ?? '');
      return NextResponse.json(
        { erro: existe ? 'Já existe uma conta com esse e-mail.' : 'Não foi possível criar a conta.' },
        { status: existe ? 409 : 500 }
      );
    }
    const { error: erroMembro } = await supabase
      .from('clinica_usuarios')
      .insert({ clinica_id: id, user_id: criado.user.id, papel, ativo: true });
    if (erroMembro) {
      await supabase.auth.admin.deleteUser(criado.user.id);
      return NextResponse.json({ erro: 'Não foi possível cadastrar na equipe: ' + erroMembro.message }, { status: 500 });
    }
    await registrar(supabase, user, id, 'equipe_criar', { usuario: criado.user.id, email, papel });
    return NextResponse.json({ ok: true, user_id: criado.user.id }, { status: 201, headers: NOVA_SENHA });
  }

  // As demais ações são sobre alguém que já é da clínica.
  const alvo = typeof corpo.userId === 'string' ? corpo.userId.toLowerCase() : '';
  if (!idValido(alvo)) return NextResponse.json({ erro: 'usuário inválido' }, { status: 400 });
  const { data: membros } = await supabase.from('clinica_usuarios').select('user_id, papel, ativo').eq('clinica_id', id);
  const membro = (membros ?? []).find((m) => m.user_id === alvo);
  if (!membro) return NextResponse.json({ erro: 'usuário não pertence a esta clínica' }, { status: 404 });
  if (alvo === user.id) {
    return NextResponse.json({ erro: 'use o fluxo normal para a sua própria conta' }, { status: 409 });
  }

  if (corpo.acao === 'senha') {
    const senha = String(corpo.senha ?? '');
    const { data: u } = await supabase.auth.admin.getUserById(alvo);
    const fraca = problemaNaSenha(senha, u.user?.email ?? '');
    if (fraca) return NextResponse.json({ erro: fraca.replace('A senha', 'A senha provisória') }, { status: 400 });
    const meta = { ...(u.user?.user_metadata ?? {}), trocar_senha: true };
    const { error } = await supabase.auth.admin.updateUserById(alvo, { password: senha, user_metadata: meta });
    if (error) return NextResponse.json({ erro: 'Não foi possível trocar a senha.' }, { status: 500 });
    await registrar(supabase, user, id, 'equipe_senha', { usuario: alvo });
    return NextResponse.json({ ok: true }, { headers: NOVA_SENHA });
  }

  if (corpo.acao === 'fator') {
    const { data, error } = await supabase.auth.admin.mfa.listFactors({ userId: alvo });
    if (error) return NextResponse.json({ erro: 'Não foi possível ler os fatores.' }, { status: 500 });
    const fatores = data?.factors ?? [];
    for (const f of fatores) {
      const r = await supabase.auth.admin.mfa.deleteFactor({ id: f.id, userId: alvo });
      if (r.error) return NextResponse.json({ erro: 'Não foi possível remover o 2FA.' }, { status: 500 });
    }
    await registrar(supabase, user, id, 'equipe_2fa', { usuario: alvo, removidos: fatores.length });
    return NextResponse.json({ ok: true, removidos: fatores.length }, { headers: NOVA_SENHA });
  }

  if (corpo.acao === 'remover') {
    const admins = (membros ?? []).filter((m) => m.papel === 'admin' && m.ativo && m.user_id !== alvo);
    if (membro.papel === 'admin' && membro.ativo && admins.length === 0) {
      return NextResponse.json({ erro: 'a clínica ficaria sem admin ativo' }, { status: 409 });
    }
    // Só desfaz o vínculo; a conta de login continua existindo (pode estar em outra clínica).
    const { error } = await supabase.from('clinica_usuarios').delete().eq('clinica_id', id).eq('user_id', alvo);
    if (error) return NextResponse.json({ erro: 'Não foi possível remover: ' + error.message }, { status: 500 });
    await registrar(supabase, user, id, 'equipe_remover', { usuario: alvo, papel: membro.papel });
    return NextResponse.json({ ok: true }, { headers: NOVA_SENHA });
  }

  return NextResponse.json({ erro: 'ação desconhecida' }, { status: 400 });
}
