// Integrações da clínica (só o admin): chaves da API, webhook e registros de uso.
// A chave e o segredo do webhook aparecem uma única vez, na resposta que os cria.
import { NextResponse } from 'next/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import { exigirDesenvolvedor } from '@/lib/desenvolvedor';
import { usuarioDaEquipe } from '@/lib/equipe';
import { supabaseServidor } from '@/lib/supabase-servidor';
import {
  clinicaPodeUsarApi,
  gerarChave,
  gerarSegredoWebhook,
  prefixoVisivel,
  resumoDaChave,
  urlWebhookValida,
} from '@/lib/api-externa/basico';
import { TOKEN_UUID, urlBase } from '@/lib/publico';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const SEM_CACHE = { 'Cache-Control': 'no-store' };
const EVENTOS = ['appointment.created', 'appointment.updated', 'appointment.canceled'] as const;
const MAX_CHAVES = 10;

// `desenvolvedor` = o painel do desenvolvedor abriu as integrações de outra clínica (?clinica=<id>).
type Acesso = { supabase: SupabaseClient; eu: string; email: string | null; clinicaId: string; desenvolvedor: boolean };

const erro = (mensagem: string, status: number) => NextResponse.json({ erro: mensagem }, { status, headers: SEM_CACHE });

async function adminDaClinica(request: Request): Promise<Acesso | NextResponse> {
  const supabase = supabaseServidor();
  if (!supabase) return erro('servidor mal configurado', 500);

  // Desenvolvedor do sistema (DESENVOLVEDOR_USER_ID, com segundo fator): gerencia as integrações de
  // qualquer clínica. Para os demais usuários o parâmetro é recusado, nunca ignorado.
  const alvo = new URL(request.url).searchParams.get('clinica');
  if (alvo) {
    if (!TOKEN_UUID.test(alvo)) return erro('clínica inválida', 400);
    const dev = await exigirDesenvolvedor(supabase, request);
    if ('erro' in dev) return erro(dev.erro, dev.status);
    const { data: existe } = await supabase.from('clinicas').select('id').eq('id', alvo).maybeSingle();
    if (!existe) return erro('clínica não encontrada', 404);
    return { supabase, eu: dev.user.id, email: dev.user.email ?? null, clinicaId: alvo, desenvolvedor: true };
  }

  const acesso = await usuarioDaEquipe(supabase, request);
  if ('erro' in acesso) return erro(acesso.erro, acesso.status);
  const { data } = await supabase
    .from('clinica_usuarios')
    .select('clinica_id, papel')
    .eq('user_id', acesso.user.id)
    .eq('ativo', true)
    .order('criado_em')
    .limit(1)
    .maybeSingle();
  if (!data) return erro('clínica não encontrada', 404);
  if (data.papel !== 'admin') return erro('só o admin da clínica gerencia as integrações', 403);
  return { supabase, eu: acesso.user.id, email: acesso.user.email ?? null, clinicaId: data.clinica_id, desenvolvedor: false };
}

// Ação do desenvolvedor em outra clínica fica no histórico do painel (sem chave nem segredo).
async function registrarDesenvolvedor(a: Acesso, acao: unknown) {
  if (!a.desenvolvedor) return;
  await a.supabase.from('acoes_desenvolvedor').insert({
    clinica_id: a.clinicaId,
    acao: 'integracoes',
    detalhes: { acao: typeof acao === 'string' ? acao.slice(0, 40) : 'desconhecida' },
    usuario_id: a.eu,
    usuario_email: a.email,
  });
}

export async function GET(request: Request) {
  const acesso = await adminDaClinica(request);
  if (acesso instanceof NextResponse) return acesso;
  const { supabase, clinicaId } = acesso;

  const [clinica, chaves, webhook, entregas, acessos, dentistas, horarios] = await Promise.all([
    supabase.from('clinicas').select('nome, plano, status, trial_ends_at').eq('id', clinicaId).maybeSingle(),
    supabase.from('api_chaves').select('id, nome, prefixo, criado_em, ultimo_uso_em, revogada_em').eq('clinica_id', clinicaId).order('criado_em', { ascending: false }),
    supabase.from('webhooks').select('url, eventos, ativo, atualizado_em').eq('clinica_id', clinicaId).maybeSingle(),
    supabase.rpc('api_entregas_recentes', { _clinica_id: clinicaId }),
    supabase.from('api_acessos').select('metodo, rota, status, criado_em, chave_id').eq('clinica_id', clinicaId).order('criado_em', { ascending: false }).limit(30),
    supabase.from('profissionais').select('id').eq('clinica_id', clinicaId).eq('ativo', true),
    supabase.from('profissional_horarios').select('profissional_id').eq('clinica_id', clinicaId),
  ]);
  const idsDentistas = new Set((dentistas.data ?? []).map((d) => d.id as string));
  const comHorario = new Set((horarios.data ?? []).map((h) => h.profissional_id as string).filter((id) => idsDentistas.has(id)));
  if (chaves.error) {
    return erro('As integrações passam a existir depois da atualização do banco (migração 20261231).', 503);
  }
  return NextResponse.json(
    {
      liberado: clinica.data ? clinicaPodeUsarApi(clinica.data) : false,
      nome: (clinica.data?.nome as string | undefined) ?? 'Clínica',
      dentistas: idsDentistas.size,
      dentistas_com_horario: comHorario.size,
      base: urlBase(),
      chaves: chaves.data ?? [],
      webhook: webhook.data ?? null,
      eventos: EVENTOS,
      entregas: entregas.data ?? [],
      acessos: acessos.data ?? [],
    },
    { headers: SEM_CACHE }
  );
}

export async function POST(request: Request) {
  const acesso = await adminDaClinica(request);
  if (acesso instanceof NextResponse) return acesso;
  const { supabase, eu, clinicaId } = acesso;
  const corpo = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const acao = corpo?.acao;
  await registrarDesenvolvedor(acesso, acao);

  if (acao === 'criar_chave') {
    const nome = typeof corpo?.nome === 'string' ? corpo.nome.trim().slice(0, 80) : '';
    if (!nome) return erro('Dê um nome à chave (ex.: OpenBot WhatsApp).', 400);
    // "Baixar de novo" no botão simples troca a chave: a anterior com o mesmo nome para de valer.
    if (corpo?.substituir === true) {
      await supabase.from('api_chaves').update({ revogada_em: new Date().toISOString() })
        .eq('clinica_id', clinicaId).eq('nome', nome).is('revogada_em', null);
    }
    const { count } = await supabase.from('api_chaves').select('id', { count: 'exact', head: true })
      .eq('clinica_id', clinicaId).is('revogada_em', null);
    if ((count ?? 0) >= MAX_CHAVES) return erro(`Limite de ${MAX_CHAVES} chaves ativas. Revogue alguma antes.`, 400);
    const chave = gerarChave();
    const { error } = await supabase.from('api_chaves').insert({
      clinica_id: clinicaId, nome, prefixo: prefixoVisivel(chave), hash: resumoDaChave(chave), criado_por: eu,
    });
    if (error) return erro('Não foi possível criar a chave.', 500);
    return NextResponse.json({ chave }, { headers: SEM_CACHE });
  }

  if (acao === 'revogar_chave') {
    const id = typeof corpo?.id === 'string' ? corpo.id : '';
    const { data } = await supabase.from('api_chaves').update({ revogada_em: new Date().toISOString() })
      .eq('clinica_id', clinicaId).eq('id', id).is('revogada_em', null).select('id').maybeSingle();
    if (!data) return erro('Chave não encontrada.', 404);
    return NextResponse.json({ ok: true }, { headers: SEM_CACHE });
  }

  if (acao === 'salvar_webhook') {
    const url = typeof corpo?.url === 'string' ? corpo.url.trim() : '';
    if (!urlWebhookValida(url)) return erro('Use um endereço https público (ex.: https://seu-n8n.com/webhook/...).', 400);
    const eventos = Array.isArray(corpo?.eventos) ? corpo.eventos.filter((e): e is string => (EVENTOS as readonly string[]).includes(e as string)) : [...EVENTOS];
    if (eventos.length === 0) return erro('Escolha ao menos um evento.', 400);
    const ativo = corpo?.ativo !== false;
    const { data: atual } = await supabase.from('webhooks').select('id').eq('clinica_id', clinicaId).maybeSingle();
    const novoSegredo = !atual || corpo?.novo_segredo === true ? gerarSegredoWebhook() : null;
    const dados = { url, eventos, ativo, atualizado_em: new Date().toISOString(), ...(novoSegredo ? { segredo: novoSegredo } : {}) };
    const { error } = atual
      ? await supabase.from('webhooks').update(dados).eq('clinica_id', clinicaId)
      : await supabase.from('webhooks').insert({ ...dados, clinica_id: clinicaId });
    if (error) return erro('Não foi possível salvar o webhook.', 500);
    return NextResponse.json({ ok: true, segredo: novoSegredo }, { headers: SEM_CACHE });
  }

  if (acao === 'remover_webhook') {
    await supabase.from('webhooks').delete().eq('clinica_id', clinicaId);
    return NextResponse.json({ ok: true }, { headers: SEM_CACHE });
  }

  if (acao === 'testar_webhook') {
    const { data, error } = await supabase.rpc('api_enviar_webhook', {
      _clinica_id: clinicaId, _evento: 'ping', _dados: { message: 'Teste do SorriGo' }, _agendamento_id: null,
    });
    if (error) return erro('Não foi possível enviar o teste.', 500);
    if (data === null) return erro('Cadastre e ative o webhook antes de testar.', 400);
    return NextResponse.json({ ok: true }, { headers: SEM_CACHE });
  }

  return erro('ação desconhecida', 400);
}
