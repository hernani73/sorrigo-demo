import { anosAoRedor, comFeriados, pausasDoDia, tirarPausas, type Pausa } from '@/lib/pausasAgenda';
import 'server-only';
// API externa v1: autenticação por chave, limite de uso, auditoria e acesso ao banco.
//
// ISOLAMENTO ENTRE CLÍNICAS: a API usa o cliente service_role (ignora a RLS). Por isso
// TODA leitura e gravação passa pela classe Dados abaixo, que sempre filtra por
// clinica_id = a clínica da chave. Nenhuma rota fala com o Supabase diretamente.
import { NextResponse } from 'next/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import { supabaseServidor } from '@/lib/supabase-servidor';
import { hojeSaoPaulo } from '@/lib/formatar';
import {
  agoraSaoPaulo,
  clinicaPodeUsarApi,
  dentroDoExpediente,
  diaDaSemana,
  ErroValidacao,
  EXPEDIENTE_PADRAO,
  extrairChave,
  horariosLivres,
  LIMITE_POR_MINUTO,
  padraoTelefone,
  mesmoTelefone,
  resumoDaChave,
  type AgendamentoBanco,
  type Intervalo,
  type PacienteBanco,
  type ProfissionalBanco,
} from './basico';

// ---------------------------------------------------------------- respostas

export const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PATCH, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, X-API-Key, Content-Type',
  'Access-Control-Max-Age': '600',
};

/** Erro no formato único da API: { error: { code, message, hint } }. */
export function erroApi(status: number, code: string, message: string, hint?: string, extra?: Record<string, unknown>) {
  return NextResponse.json({ error: { code, message, ...(hint ? { hint } : {}), ...(extra ?? {}) } }, { status, headers: CORS });
}

export function okApi(dados: unknown, status = 200) {
  return NextResponse.json(dados, { status, headers: CORS });
}

export function opcoesCors() {
  return new NextResponse(null, { status: 204, headers: CORS });
}

/** Corpo JSON do pedido, ou um erro 400 explicando o que mandar. */
export async function corpoJson(req: Request): Promise<Record<string, unknown>> {
  const corpo = await req.json().catch(() => undefined);
  if (!corpo || typeof corpo !== 'object' || Array.isArray(corpo)) {
    throw new ErroValidacao('body', 'O corpo deve ser um objeto JSON.', 'Envie Content-Type: application/json.');
  }
  return corpo as Record<string, unknown>;
}

// ---------------------------------------------------------------- autenticação

export interface Contexto {
  dados: Dados;
  clinicaId: string;
  chaveId: string;
  /** Paciente afetado, para a auditoria (a rota preenche). */
  pacienteId?: string | null;
}

type Manipulador<P> = (ctx: Contexto, req: Request, params: P) => Promise<Response>;

/**
 * Envolve uma rota da API: confere a chave e o plano, aplica o limite por minuto,
 * trata erros de validação (400) e grava a auditoria de cada chamada.
 */
export function rotaExterna<P = Record<string, never>>(fn: Manipulador<P>) {
  return async (req: Request, segundo?: { params: Promise<P> }): Promise<Response> => {
    const supabase = supabaseServidor();
    if (!supabase) return erroApi(500, 'server_misconfigured', 'Servidor sem configuração do banco.');

    const auth = await autenticarChave(supabase, req.headers);
    if (auth instanceof Response) return auth;
    const registro = auth;

    const { data: total, error: erroUso } = await supabase.rpc('api_registrar_uso', { _chave_id: registro.id });
    if (!erroUso && typeof total === 'number' && total > LIMITE_POR_MINUTO) {
      const segundos = 60 - new Date().getSeconds();
      const r = erroApi(429, 'rate_limited', `Limite de ${LIMITE_POR_MINUTO} requisições por minuto atingido.`,
        `Espere ${segundos} segundos antes de tentar de novo e evite repetir a mesma chamada em loop.`);
      r.headers.set('Retry-After', String(segundos));
      return r;
    }

    const ctx: Contexto = { dados: new Dados(supabase, registro.clinica_id), clinicaId: registro.clinica_id, chaveId: registro.id };
    let resposta: Response;
    try {
      resposta = await fn(ctx, req, (segundo ? await segundo.params : ({} as P)));
    } catch (e) {
      if (e instanceof ErroValidacao) {
        resposta = erroApi(400, 'invalid_request', e.message, e.dica, { field: e.campo });
      } else {
        console.error('api externa:', e);
        resposta = erroApi(500, 'internal_error', 'Erro interno. Tente de novo em instantes.');
      }
    }
    await supabase
      .from('api_acessos')
      .insert({
        clinica_id: ctx.clinicaId,
        chave_id: ctx.chaveId,
        metodo: req.method,
        rota: new URL(req.url).pathname.slice(0, 200),
        status: resposta.status,
        paciente_id: ctx.pacienteId ?? null,
      })
      .then(({ error }) => {
        if (error) console.error('api externa: auditoria não gravada', error.message);
      });
    return resposta;
  };
}

type ChaveValida = { id: string; clinica_id: string };

/** Confere a chave (formato, existência, revogação) e o plano da clínica. */
export async function autenticarChave(supabase: SupabaseClient, headers: Headers): Promise<ChaveValida | Response> {
  const chave = extrairChave(headers);
  if (!chave) {
    return erroApi(401, 'unauthorized', 'Chave de API ausente ou em formato inválido.',
      'Envie o cabeçalho "Authorization: Bearer sg_live_..." (ou "X-API-Key"). A chave é criada em Integrações, no SorriGo.');
  }
  const { data: registro } = await supabase
    .from('api_chaves')
    .select('id, clinica_id, revogada_em, clinicas(plano, status, trial_ends_at)')
    .eq('hash', resumoDaChave(chave))
    .maybeSingle();
  if (!registro || registro.revogada_em) {
    return erroApi(401, 'unauthorized', 'Chave de API inválida ou revogada.', 'Crie uma chave nova em Integrações.');
  }
  const clinica = (Array.isArray(registro.clinicas) ? registro.clinicas[0] : registro.clinicas) as
    | { plano: string | null; status: string | null; trial_ends_at: string | null }
    | null;
  if (!clinica || !clinicaPodeUsarApi(clinica)) {
    return erroApi(403, 'plan_required', 'A API está disponível nos planos Consultório e Sistema + site, com a assinatura em dia.',
      'Peça ao administrador da clínica para conferir o plano em Assinatura.');
  }

  return { id: registro.id, clinica_id: registro.clinica_id };
}

// ---------------------------------------------------------------- dados (sempre por clínica)

const COLUNAS_PACIENTE = 'id, nome, cpf, telefone, email, data_nascimento, arquivado_em';
const COLUNAS_AGENDAMENTO =
  'id, paciente_id, paciente_nome, prestador, data, hora_inicio, duracao_min, status, procedimento, unidade, observacoes, remarcado_de';

export class Dados {
  constructor(
    private sb: SupabaseClient,
    private clinicaId: string
  ) {}

  // Pacientes ----------------------------------------------------------------
  async pacientePorId(id: string): Promise<PacienteBanco | null> {
    const { data, error } = await this.sb.from('pacientes').select(COLUNAS_PACIENTE)
      .eq('clinica_id', this.clinicaId).eq('id', id).maybeSingle();
    if (error) throw new Error(error.message);
    return data as PacienteBanco | null;
  }

  async pacientesPorCpf(cpf: string): Promise<PacienteBanco[]> {
    const formatado = `${cpf.slice(0, 3)}.${cpf.slice(3, 6)}.${cpf.slice(6, 9)}-${cpf.slice(9)}`;
    const { data, error } = await this.sb.from('pacientes').select(COLUNAS_PACIENTE)
      .eq('clinica_id', this.clinicaId).in('cpf', [cpf, formatado]).limit(5);
    if (error) throw new Error(error.message);
    return (data ?? []) as PacienteBanco[];
  }

  async pacientesPorTelefone(tel: string): Promise<PacienteBanco[]> {
    const { data, error } = await this.sb.from('pacientes').select(COLUNAS_PACIENTE)
      .eq('clinica_id', this.clinicaId).ilike('telefone', padraoTelefone(tel)).limit(50);
    if (error) throw new Error(error.message);
    return ((data ?? []) as PacienteBanco[]).filter((p) => mesmoTelefone(p.telefone, tel)).slice(0, 10);
  }

  async pacientesPorNome(nome: string): Promise<PacienteBanco[]> {
    const termo = nome.replace(/[%_,()]/g, ' ').trim();
    const { data, error } = await this.sb.from('pacientes').select(COLUNAS_PACIENTE)
      .eq('clinica_id', this.clinicaId).ilike('nome', `%${termo}%`).order('nome').limit(10);
    if (error) throw new Error(error.message);
    return (data ?? []) as PacienteBanco[];
  }

  async criarPaciente(campos: Record<string, unknown>): Promise<PacienteBanco> {
    const { data, error } = await this.sb.from('pacientes')
      .insert({ ...campos, clinica_id: this.clinicaId, origem: 'api' })
      .select(COLUNAS_PACIENTE).single();
    if (error) throw new Error(error.message);
    return data as PacienteBanco;
  }

  async atualizarPaciente(id: string, campos: Record<string, unknown>): Promise<PacienteBanco | null> {
    const { data, error } = await this.sb.from('pacientes').update(campos)
      .eq('clinica_id', this.clinicaId).eq('id', id).select(COLUNAS_PACIENTE).maybeSingle();
    if (error) throw new Error(error.message);
    return data as PacienteBanco | null;
  }

  // Profissionais ------------------------------------------------------------
  async profissionais(): Promise<(ProfissionalBanco & { cor: string | null })[]> {
    const { data, error } = await this.sb.from('profissionais')
      .select('id, nome, nome_completo, especialidade, cor')
      .eq('clinica_id', this.clinicaId).eq('ativo', true).order('nome');
    if (error) throw new Error(error.message);
    return (data ?? []) as (ProfissionalBanco & { cor: string | null })[];
  }

  async profissional(id: string) {
    return (await this.profissionais()).find((p) => p.id === id) ?? null;
  }

  async mapaProfissionais(): Promise<Map<string, string>> {
    const { data } = await this.sb.from('profissionais').select('id, nome').eq('clinica_id', this.clinicaId);
    return new Map((data ?? []).map((p) => [p.nome as string, p.id as string]));
  }

  /** Expediente do profissional naquele dia; null = não atende nesse dia. */
  async expediente(profissionalId: string, data: string): Promise<Intervalo[] | null> {
    const { data: linhas, error } = await this.sb.from('profissional_horarios')
      .select('dia_semana, inicio, fim')
      .eq('clinica_id', this.clinicaId).eq('profissional_id', profissionalId);
    if (error && error.code !== '42P01' && error.code !== 'PGRST205') throw new Error(error.message);
    const todas = (linhas ?? []) as { dia_semana: number; inicio: string; fim: string }[];
    const doDia = todas.length === 0
      ? EXPEDIENTE_PADRAO // nenhum horário cadastrado: grade padrão
      : todas
        .filter((l) => l.dia_semana === diaDaSemana(data))
        .map((l) => ({ inicio: l.inicio.slice(0, 5), fim: l.fim.slice(0, 5) }))
        .sort((a, b) => a.inicio.localeCompare(b.inicio));
    if (doDia.length === 0) return null;
    // Pausas e fechamentos (almoço, férias, feriado...): o robô não oferece esses horários.
    const livre = tirarPausas(doDia, pausasDoDia(await this.pausas(), data, profissionalId));
    return livre.length ? livre : null;
  }

  private _pausas: Pausa[] | null = null;
  /** Pausas da clínica (uma busca por requisição). Antes da migração 20261215: nenhuma. */
  async pausas(): Promise<Pausa[]> {
    if (this._pausas) return this._pausas;
    const { data, error } = await this.sb.from('agenda_pausas')
      .select('id, profissional_id, motivo, tipo, dias_semana, data_inicio, data_fim, inicio, fim')
      .eq('clinica_id', this.clinicaId);
    if (error && error.code !== '42P01' && error.code !== 'PGRST205') throw new Error(error.message);
    // Feriados nacionais fecham a agenda sozinhos.
    this._pausas = comFeriados((data ?? []) as Pausa[], anosAoRedor(new Date().toISOString().slice(0, 10)));
    return this._pausas;
  }

  async dataTemExpedienteCadastrado(profissionalId: string): Promise<boolean> {
    const { count } = await this.sb.from('profissional_horarios').select('id', { count: 'exact', head: true })
      .eq('clinica_id', this.clinicaId).eq('profissional_id', profissionalId);
    return (count ?? 0) > 0;
  }

  // Agendamentos -------------------------------------------------------------
  async ocupadosDoDia(prestador: string, data: string) {
    const { data: linhas, error } = await this.sb.from('agendamentos').select('hora_inicio, duracao_min, status')
      .eq('clinica_id', this.clinicaId).eq('data', data).eq('prestador', prestador);
    if (error) throw new Error(error.message);
    return (linhas ?? [])
      .filter((l) => l.status !== 'DESMARCADO' && l.hora_inicio)
      .map((l) => ({ hora_inicio: l.hora_inicio as string, duracao_min: l.duracao_min as number | null }));
  }

  /** Horários livres do profissional no dia (já sem horários passados, se for hoje). */
  async livres(prof: { id: string; nome: string }, data: string, duracao: number) {
    const expediente = await this.expediente(prof.id, data);
    if (!expediente) return { expediente: [] as Intervalo[], livres: [] as string[] };
    const hoje = hojeSaoPaulo();
    const aPartirDe = data === hoje ? agoraSaoPaulo() : null;
    const livres = data < hoje ? [] : horariosLivres({
      expediente, ocupados: await this.ocupadosDoDia(prof.nome, data), duracao, aPartirDe,
    });
    return { expediente, livres };
  }

  noExpediente(expediente: Intervalo[], inicio: string, duracao: number) {
    return dentroDoExpediente(expediente, inicio, duracao);
  }

  async agendamento(id: string): Promise<AgendamentoBanco | null> {
    const { data, error } = await this.sb.from('agendamentos').select(COLUNAS_AGENDAMENTO)
      .eq('clinica_id', this.clinicaId).eq('id', id).maybeSingle();
    if (error) throw new Error(error.message);
    return data as AgendamentoBanco | null;
  }

  async agendamentos(f: { pacienteId?: string; prestador?: string; de: string; ate: string }): Promise<AgendamentoBanco[]> {
    let q = this.sb.from('agendamentos').select(COLUNAS_AGENDAMENTO)
      .eq('clinica_id', this.clinicaId).gte('data', f.de).lte('data', f.ate)
      .order('data').order('hora_inicio').limit(200);
    if (f.pacienteId) q = q.eq('paciente_id', f.pacienteId);
    if (f.prestador) q = q.eq('prestador', f.prestador);
    const { data, error } = await q;
    if (error) throw new Error(error.message);
    return (data ?? []) as AgendamentoBanco[];
  }

  async unidadePadrao(): Promise<string> {
    const { data } = await this.sb.from('unidades').select('nome')
      .eq('clinica_id', this.clinicaId).eq('ativo', true).order('criado_em').limit(1).maybeSingle();
    return (data?.nome as string | undefined) ?? 'Clínica Principal';
  }

  /** Grava sem corrida (trava o dia do profissional no banco). null = horário ocupado. */
  async reservar(dados: Record<string, unknown>): Promise<string | null> {
    const { data, error } = await this.sb.rpc('api_reservar_horario', { _clinica_id: this.clinicaId, _dados: dados });
    if (error) throw new Error(error.message);
    return (data as string | null) ?? null;
  }

  async remarcar(id: string, dados: Record<string, unknown>): Promise<string | null> {
    const { data, error } = await this.sb.rpc('api_remarcar', { _clinica_id: this.clinicaId, _agendamento_id: id, _dados: dados });
    if (error) throw new Error(error.message);
    return (data as string | null) ?? null;
  }

  async mudarStatus(id: string, status: string, extra: Record<string, unknown>): Promise<boolean> {
    const { data, error } = await this.sb.from('agendamentos').update({ status, ...extra })
      .eq('clinica_id', this.clinicaId).eq('id', id).select('id').maybeSingle();
    if (error) throw new Error(error.message);
    return Boolean(data);
  }
}
