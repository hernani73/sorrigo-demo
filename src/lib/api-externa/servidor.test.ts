import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

// Supabase falso: registra cada consulta (tabela, filtros e dados gravados).
type Consulta = { tabela: string; filtros: [string, string, unknown][]; insert?: unknown; update?: unknown };
let consultas: Consulta[] = [];
let rpcs: { nome: string; args: Record<string, unknown> }[] = [];
let respostaPorTabela: Record<string, unknown> = {};
let respostaRpc: Record<string, unknown> = {};

function construtor(tabela: string) {
  const c: Consulta = { tabela, filtros: [] };
  consultas.push(c);
  const resultado = () => ({ data: respostaPorTabela[tabela] ?? null, error: null, count: 0 });
  const b: Record<string, unknown> = {
    select: () => b,
    order: () => b,
    limit: () => b,
    eq: (col: string, v: unknown) => (c.filtros.push(['eq', col, v]), b),
    in: (col: string, v: unknown) => (c.filtros.push(['in', col, v]), b),
    ilike: (col: string, v: unknown) => (c.filtros.push(['ilike', col, v]), b),
    gte: (col: string, v: unknown) => (c.filtros.push(['gte', col, v]), b),
    lte: (col: string, v: unknown) => (c.filtros.push(['lte', col, v]), b),
    insert: (v: unknown) => ((c.insert = v), b),
    update: (v: unknown) => ((c.update = v), b),
    maybeSingle: async () => resultado(),
    single: async () => resultado(),
    then: (ok: (r: unknown) => unknown) => Promise.resolve(resultado()).then(ok),
  };
  return b;
}

const falso = {
  from: (t: string) => construtor(t),
  rpc: async (nome: string, args: Record<string, unknown>) => {
    rpcs.push({ nome, args });
    return { data: respostaRpc[nome] ?? null, error: null };
  },
};

vi.mock('@/lib/supabase-servidor', () => ({ supabaseServidor: () => falso }));

const { Dados, rotaExterna } = await import('./servidor');
const { ErroValidacao, gerarChave } = await import('./basico');

beforeEach(() => {
  consultas = [];
  rpcs = [];
  respostaPorTabela = {};
  respostaRpc = {};
});

describe('isolamento entre clínicas', () => {
  it('toda leitura e gravação de Dados fica presa à clínica da chave', async () => {
    const d = new Dados(falso as never, 'clinica-A');
    await d.pacientePorId('p');
    await d.pacientesPorCpf('52998224725');
    await d.pacientesPorTelefone('15991234567');
    await d.pacientesPorNome('Ana');
    await d.criarPaciente({ nome: 'X', clinica_id: 'clinica-B' });
    await d.atualizarPaciente('p', { nome: 'Y' });
    await d.profissionais();
    await d.mapaProfissionais();
    await d.expediente('prof', '2027-01-15');
    await d.dataTemExpedienteCadastrado('prof');
    await d.ocupadosDoDia('Dr. X', '2027-01-15');
    await d.agendamento('a');
    await d.agendamentos({ de: '2027-01-01', ate: '2027-01-31' });
    await d.unidadePadrao();
    await d.reservar({ prestador: 'Dr. X' });
    await d.remarcar('a', {});
    await d.mudarStatus('a', 'CONFIRMADO', {});

    expect(consultas.length).toBeGreaterThan(10);
    for (const c of consultas) {
      if (c.insert) {
        // Gravação: a clínica do corpo é sempre a da chave, mesmo que o pedido tente outra.
        expect((c.insert as Record<string, unknown>).clinica_id, c.tabela).toBe('clinica-A');
      } else {
        expect(c.filtros, `${c.tabela} sem filtro de clínica`).toContainEqual(['eq', 'clinica_id', 'clinica-A']);
      }
    }
    for (const r of rpcs) expect(r.args._clinica_id, r.nome).toBe('clinica-A');
  });
});

describe('rotaExterna', () => {
  const chave = gerarChave();
  const pedido = (headers: Record<string, string> = { authorization: `Bearer ${chave}` }) =>
    new Request('https://app.test/api/v1/external/professionals', { headers });
  const clinicaOk = { id: 'k1', clinica_id: 'clinica-A', revogada_em: null, clinicas: { plano: 'consultorio', status: 'ativa', trial_ends_at: null } };

  it('401 sem chave, com dica de como enviar', async () => {
    const r = await rotaExterna(async () => new Response('não deveria'))(pedido({}));
    expect(r.status).toBe(401);
    expect((await r.json()).error.hint).toMatch(/Authorization: Bearer/);
  });

  it('401 com chave desconhecida ou revogada', async () => {
    respostaPorTabela.api_chaves = { ...clinicaOk, revogada_em: '2026-12-01' };
    const r = await rotaExterna(async () => new Response('não deveria'))(pedido());
    expect(r.status).toBe(401);
  });

  it('403 no plano Essencial', async () => {
    respostaPorTabela.api_chaves = { ...clinicaOk, clinicas: { plano: 'essencial', status: 'ativa', trial_ends_at: null } };
    const r = await rotaExterna(async () => new Response('não deveria'))(pedido());
    expect(r.status).toBe(403);
    expect((await r.json()).error.code).toBe('plan_required');
  });

  it('429 acima de 60 por minuto, com Retry-After', async () => {
    respostaPorTabela.api_chaves = clinicaOk;
    respostaRpc.api_registrar_uso = 61;
    const r = await rotaExterna(async () => new Response('não deveria'))(pedido());
    expect(r.status).toBe(429);
    expect(Number(r.headers.get('Retry-After'))).toBeGreaterThan(0);
  });

  it('chama a rota com a clínica da chave e grava a auditoria', async () => {
    respostaPorTabela.api_chaves = clinicaOk;
    respostaRpc.api_registrar_uso = 1;
    let vista = '';
    const r = await rotaExterna(async (ctx) => {
      vista = ctx.clinicaId;
      ctx.pacienteId = 'p9';
      return new Response('{}', { status: 200 });
    })(pedido());
    expect(r.status).toBe(200);
    expect(vista).toBe('clinica-A');
    const auditoria = consultas.find((c) => c.tabela === 'api_acessos');
    expect(auditoria?.insert).toMatchObject({ clinica_id: 'clinica-A', chave_id: 'k1', status: 200, paciente_id: 'p9', metodo: 'GET' });
  });

  it('erro de validação vira 400 com o campo e a dica', async () => {
    respostaPorTabela.api_chaves = clinicaOk;
    respostaRpc.api_registrar_uso = 1;
    const r = await rotaExterna(async () => {
      throw new ErroValidacao('date', 'date inválida', 'Use YYYY-MM-DD');
    })(pedido());
    expect(r.status).toBe(400);
    expect(await r.json()).toEqual({ error: { code: 'invalid_request', message: 'date inválida', hint: 'Use YYYY-MM-DD', field: 'date' } });
  });

  it('erro inesperado vira 500 sem vazar detalhes', async () => {
    respostaPorTabela.api_chaves = clinicaOk;
    respostaRpc.api_registrar_uso = 1;
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const r = await rotaExterna(async () => {
      throw new Error('senha do banco: xyz');
    })(pedido());
    expect(r.status).toBe(500);
    expect(JSON.stringify(await r.json())).not.toContain('xyz');
  });
});

describe('pausas da agenda no robô', () => {
  it('almoço da clínica sai dos horários e férias do dentista fecham o dia', async () => {
    respostaPorTabela.agenda_pausas = [
      { id: '1', profissional_id: null, motivo: 'Almoço', tipo: 'semanal', dias_semana: [1, 2, 3, 4, 5], data_inicio: null, data_fim: null, inicio: '12:00:00', fim: '14:00:00' },
      { id: '2', profissional_id: 'prof', motivo: 'Férias', tipo: 'datas', dias_semana: null, data_inicio: '2027-01-18', data_fim: '2027-01-22', inicio: null, fim: null },
    ];
    const d = new Dados(falso as never, 'clinica-A');
    expect(await d.expediente('prof', '2027-01-15')).toEqual([
      { inicio: '08:00', fim: '12:00' },
      { inicio: '14:00', fim: '19:30' },
    ]);
    expect(await d.expediente('prof', '2027-01-19')).toBeNull();
    expect(await d.expediente('outro', '2027-01-19')).toHaveLength(2);
  });
});
