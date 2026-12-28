import { NextResponse } from 'next/server';
import type { SupabaseClient, User } from '@supabase/supabase-js';
import { supabaseServidor } from '@/lib/supabase-servidor';
import { exigirDesenvolvedor } from '@/lib/desenvolvedor';
import { buscarAssinatura, cancelarAssinatura } from '@/lib/mercadopago';
import { BUCKETS_BACKUP, listarPasta, type Arquivo } from '@/lib/backup';
import {
  bloqueioExclusao,
  idValido,
  novoFimDoTeste,
  resumirUsoIA,
  validarAcao,
  type AcaoClinica,
} from '@/lib/adminClinicas';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

type Contexto = { params: Promise<{ id: string }> };

async function autorizar(request: Request, id: string) {
  const supabase = supabaseServidor();
  if (!supabase) return { resposta: NextResponse.json({ erro: 'servidor mal configurado' }, { status: 500 }) };
  const acesso = await exigirDesenvolvedor(supabase, request);
  if ('erro' in acesso) return { resposta: NextResponse.json({ erro: acesso.erro }, { status: acesso.status }) };
  if (!idValido(id)) return { resposta: NextResponse.json({ erro: 'clínica inválida' }, { status: 400 }) };
  return { supabase, user: acesso.user };
}

async function registrar(
  supabase: SupabaseClient,
  user: User,
  clinicaId: string,
  acao: string,
  detalhes: Record<string, unknown>
) {
  await supabase.from('acoes_desenvolvedor').insert({
    clinica_id: clinicaId,
    acao,
    detalhes,
    usuario_id: user.id,
    usuario_email: user.email ?? null,
  });
}

// Detalhe de uma clínica: dados, equipe (com e-mail), assinatura e últimas ações.
export async function GET(request: Request, { params }: Contexto) {
  const { id } = await params;
  const a = await autorizar(request, id);
  if ('resposta' in a) return a.resposta;
  const { supabase } = a;

  const { data: clinica } = await supabase
    .from('clinicas')
    .select('id, nome, slug, plano, status, trial_ends_at, mp_preapproval_id, mp_payer_id, criado_em, atualizado_em')
    .eq('id', id)
    .maybeSingle();
  if (!clinica) return NextResponse.json({ erro: 'clínica não encontrada' }, { status: 404 });

  // IA: tolerante a erro, para o painel abrir mesmo antes da migration 20270102 ser aplicada.
  const desde30 = new Date(Date.now() - 30 * 24 * 60 * 60_000).toISOString();
  const enderecoRes = await supabase
    .from('clinicas')
    .select('cep, endereco, numero, complemento, bairro, cidade, uf')
    .eq('id', id)
    .maybeSingle();
  const [iaConfig, iaUsos] = await Promise.all([
    supabase.from('clinicas').select('ia_ativa, ia_limite_diario').eq('id', id).maybeSingle(),
    supabase
      .from('ia_usos')
      .select('funcao, status, tokens_entrada, tokens_saida, criado_em')
      .eq('clinica_id', id)
      .gte('criado_em', desde30)
      .order('criado_em', { ascending: false })
      .limit(10000),
  ]);

  const [membros, acoes, backups] = await Promise.all([
    supabase.from('clinica_usuarios').select('user_id, papel, ativo').eq('clinica_id', id),
    supabase
      .from('acoes_desenvolvedor')
      .select('acao, detalhes, usuario_email, em')
      .eq('clinica_id', id)
      .order('em', { ascending: false })
      .limit(30),
    supabase
      .from('backups_desenvolvedor')
      .select('em')
      .eq('clinica_id', id)
      .order('em', { ascending: false })
      .limit(1),
  ]);

  const equipe = await Promise.all(
    (membros.data ?? []).map(async (m) => {
      const { data } = await supabase.auth.admin.getUserById(m.user_id);
      return {
        user_id: m.user_id,
        papel: m.papel,
        ativo: m.ativo,
        email: data.user?.email ?? null,
        ultimo_acesso: data.user?.last_sign_in_at ?? null,
        criado_em: data.user?.created_at ?? null,
      };
    })
  );

  const ass = clinica.mp_preapproval_id ? await buscarAssinatura(clinica.mp_preapproval_id) : null;
  const { mp_preapproval_id, mp_payer_id, ...publico } = clinica;
  void mp_payer_id;

  return NextResponse.json(
    {
      clinica: publico,
      assinatura: mp_preapproval_id
        ? { id: mp_preapproval_id, status_mp: ass?.status ?? 'indisponível' }
        : null,
      endereco: enderecoRes.error ? null : enderecoRes.data,
      ia: {
        configurada: !iaConfig.error,
        ativa: iaConfig.data?.ia_ativa !== false,
        limite_diario: iaConfig.data?.ia_limite_diario ?? null,
        uso: resumirUsoIA(iaUsos.data ?? []),
      },
      equipe,
      acoes: acoes.data ?? [],
      ultimo_backup: backups.data?.[0]?.em ?? null,
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

// Altera nome, plano, situação, prazo do teste ou um membro da equipe.
export async function PATCH(request: Request, { params }: Contexto) {
  const { id } = await params;
  const a = await autorizar(request, id);
  if ('resposta' in a) return a.resposta;
  const { supabase, user } = a;

  const validada = validarAcao(await request.json().catch(() => null));
  if ('erro' in validada) return NextResponse.json({ erro: validada.erro }, { status: 400 });
  const acao: AcaoClinica = validada.ok;

  const { data: clinica } = await supabase
    .from('clinicas')
    .select('id, nome, plano, status, trial_ends_at')
    .eq('id', id)
    .maybeSingle();
  if (!clinica) return NextResponse.json({ erro: 'clínica não encontrada' }, { status: 404 });

  let erro: string | null = null;
  let detalhes: Record<string, unknown> = {};

  if (acao.acao === 'nome') {
    const r = await supabase.from('clinicas').update({ nome: acao.nome }).eq('id', id);
    erro = r.error?.message ?? null;
    detalhes = { de: clinica.nome, para: acao.nome };
  } else if (acao.acao === 'plano') {
    const r = await supabase.from('clinicas').update({ plano: acao.plano }).eq('id', id);
    erro = r.error?.message ?? null;
    detalhes = { de: clinica.plano, para: acao.plano };
  } else if (acao.acao === 'status') {
    const r = await supabase.from('clinicas').update({ status: acao.status }).eq('id', id);
    erro = r.error?.message ?? null;
    detalhes = { de: clinica.status, para: acao.status };
  } else if (acao.acao === 'teste') {
    const fim = novoFimDoTeste(clinica.trial_ends_at, acao.dias);
    // Estender o teste de quem já passou dele volta a clínica para "em teste".
    const mudanca: Record<string, string> = { trial_ends_at: fim.toISOString() };
    if (clinica.status === 'suspensa' || clinica.status === 'cancelada') mudanca.status = 'trial';
    const r = await supabase.from('clinicas').update(mudanca).eq('id', id);
    erro = r.error?.message ?? null;
    detalhes = { dias: acao.dias, novo_fim: fim.toISOString(), status: mudanca.status ?? clinica.status };
  } else if (acao.acao === 'dados') {
    const r = await supabase.from('clinicas').update(acao.dados).eq('id', id);
    erro = r.error?.message ?? null;
    detalhes = { campos: Object.keys(acao.dados) };
  } else if (acao.acao === 'ia') {
    const mudanca: Record<string, unknown> = {};
    if (acao.ativa !== undefined) mudanca.ia_ativa = acao.ativa;
    if (acao.limite !== undefined) mudanca.ia_limite_diario = acao.limite;
    const r = await supabase.from('clinicas').update(mudanca).eq('id', id);
    erro = r.error?.message ?? null;
    detalhes = mudanca;
  } else {
    const mudanca: Record<string, unknown> = {};
    if (acao.ativo !== undefined) mudanca.ativo = acao.ativo;
    if (acao.papel !== undefined) mudanca.papel = acao.papel;
    const r = await supabase
      .from('clinica_usuarios')
      .update(mudanca)
      .eq('clinica_id', id)
      .eq('user_id', acao.userId)
      .select('user_id');
    erro = r.error?.message ?? (r.data?.length ? null : 'usuário não pertence a esta clínica');
    detalhes = { usuario: acao.userId, ...mudanca };
  }

  if (erro) return NextResponse.json({ erro: 'não foi possível salvar: ' + erro }, { status: 400 });
  await registrar(supabase, user, id, acao.acao, detalhes);
  return NextResponse.json({ ok: true });
}

async function arquivosDaPasta(supabase: SupabaseClient, clinicaId: string): Promise<Arquivo[]> {
  const todos: Arquivo[] = [];
  for (const bucket of BUCKETS_BACKUP) await listarPasta(supabase, bucket, clinicaId, todos);
  return todos;
}

// Exclusão definitiva. Exige o nome digitado, situação cancelada/suspensa e backup recente.
export async function DELETE(request: Request, { params }: Contexto) {
  const { id } = await params;
  const a = await autorizar(request, id);
  if ('resposta' in a) return a.resposta;
  const { supabase, user } = a;

  const corpo = (await request.json().catch(() => null)) as { confirmacao?: unknown } | null;
  const { data: clinica } = await supabase
    .from('clinicas')
    .select('id, nome, slug, status, mp_preapproval_id')
    .eq('id', id)
    .maybeSingle();
  if (!clinica) return NextResponse.json({ erro: 'clínica não encontrada' }, { status: 404 });

  if (typeof corpo?.confirmacao !== 'string' || corpo.confirmacao.trim() !== clinica.nome) {
    return NextResponse.json({ erro: 'digite o nome exato da clínica para confirmar' }, { status: 400 });
  }

  const { data: backups } = await supabase
    .from('backups_desenvolvedor')
    .select('em')
    .eq('clinica_id', id)
    .order('em', { ascending: false })
    .limit(1);
  const bloqueio = bloqueioExclusao(clinica, backups?.[0]?.em ?? null);
  if (bloqueio) return NextResponse.json({ erro: bloqueio }, { status: 409 });

  // 1) Para a cobrança antes de apagar: se falhar, nada foi excluído.
  if (clinica.mp_preapproval_id) {
    const ass = await buscarAssinatura(clinica.mp_preapproval_id);
    if (ass && ass.status !== 'cancelled') {
      const r = await cancelarAssinatura(clinica.mp_preapproval_id);
      if ('erro' in r) {
        return NextResponse.json({ erro: r.erro + '. Cancele no painel do Mercado Pago e tente de novo.' }, { status: 502 });
      }
    }
  }

  // 2) Lista os arquivos antes (depois da exclusão não há como saber de quem eram).
  let arquivos: Arquivo[] = [];
  try {
    arquivos = await arquivosDaPasta(supabase, id);
  } catch {
    return NextResponse.json({ erro: 'não foi possível listar os arquivos da clínica' }, { status: 502 });
  }

  // 3) Apaga os dados (função do banco, tudo ou nada).
  const { data: orfaos, error } = await supabase.rpc('excluir_clinica', {
    p_id: id,
    p_usuario_id: user.id,
    p_usuario_email: user.email ?? null,
  });
  if (error) return NextResponse.json({ erro: 'exclusão recusada: ' + error.message }, { status: 409 });

  // 4) Limpeza fora do banco. Falhas aqui não desfazem nada e são relatadas.
  const pendencias: string[] = [];
  for (const bucket of BUCKETS_BACKUP) {
    const caminhos = arquivos.filter((f) => f.bucket === bucket).map((f) => f.caminho);
    for (let i = 0; i < caminhos.length; i += 100) {
      const { error: e } = await supabase.storage.from(bucket).remove(caminhos.slice(i, i + 100));
      if (e) pendencias.push(`arquivos em ${bucket}`);
    }
  }
  let contasRemovidas = 0;
  for (const o of (orfaos ?? []) as { usuario_sem_clinica: string }[]) {
    const { error: e } = await supabase.auth.admin.deleteUser(o.usuario_sem_clinica);
    if (e) pendencias.push('uma conta de acesso');
    else contasRemovidas++;
  }

  return NextResponse.json({
    ok: true,
    arquivos_removidos: arquivos.length,
    contas_removidas: contasRemovidas,
    pendencias: [...new Set(pendencias)],
  });
}
