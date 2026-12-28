import { describe, expect, it } from 'vitest';
import { montarChamada, responderMcp, type Chamador } from './mcp';
import { especificacaoOpenApi, ferramentas } from './openapi';

const nada: Chamador = async () => ({ status: 200, json: {} });

describe('especificação e ferramentas', () => {
  it('cada operação tem operationId único, descrição e respostas', () => {
    const spec = especificacaoOpenApi('https://app.test');
    const ops = Object.values(spec.paths).flatMap((m) => Object.values(m as Record<string, { operationId: string; description: string; responses: object }>));
    const ids = ops.map((o) => o.operationId);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toEqual(['searchPatients', 'createPatient', 'getPatient', 'updatePatient', 'listProfessionals', 'getAvailability', 'listAppointments', 'createAppointment', 'updateAppointmentStatus']);
    for (const o of ops) {
      expect(o.description.length).toBeGreaterThan(20);
      expect(Object.keys(o.responses)).toContain('200');
    }
    expect(spec.servers[0].url).toBe('https://app.test/api/v1/external');
  });

  it('ferramentas para Gemini sem campos que ele recusa', () => {
    const t = ferramentas('https://app.test');
    expect(t.gemini.function_declarations).toHaveLength(9);
    const texto = JSON.stringify(t.gemini);
    expect(texto).not.toMatch(/"format"|"nullable"|"example"/);
    const marcar = t.tools.find((x) => x.name === 'createAppointment')!;
    expect(marcar.parameters.required).toEqual(['patient_id', 'professional_id', 'date', 'start_time']);
  });
});

describe('montarChamada', () => {
  const tools = ferramentas('https://app.test').tools;
  const t = (n: string) => tools.find((x) => x.name === n)!;
  it('GET vai na query string', () => {
    expect(montarChamada(t('getAvailability'), { professional_id: 'p', date: '2027-01-15', days: 7 }).caminho).toBe('/availability?professional_id=p&date=2027-01-15&days=7');
  });
  it('id vai no caminho e o resto no corpo', () => {
    const c = montarChamada(t('updateAppointmentStatus'), { id: 'a/b', status: 'confirmed' });
    expect(c).toEqual({ metodo: 'PATCH', caminho: '/appointments/a%2Fb/status', corpo: { status: 'confirmed' } });
  });
});

describe('responderMcp', () => {
  it('initialize negocia a versão e se apresenta', async () => {
    const r = await responderMcp('https://app.test', { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26' } }, nada);
    expect(r?.result).toMatchObject({ protocolVersion: '2025-03-26', serverInfo: { name: 'sorrigo' }, capabilities: { tools: {} } });
  });
  it('notificação não tem resposta', async () => {
    expect(await responderMcp('https://app.test', { jsonrpc: '2.0', method: 'notifications/initialized' }, nada)).toBeNull();
  });
  it('tools/list e tools/call', async () => {
    const lista = await responderMcp('https://app.test', { jsonrpc: '2.0', id: 2, method: 'tools/list' }, nada);
    expect((lista?.result as { tools: unknown[] }).tools).toHaveLength(9);
    const chamadas: string[] = [];
    const chamar: Chamador = async (m, c) => {
      chamadas.push(`${m} ${c}`);
      return { status: 409, json: { error: { code: 'slot_unavailable' } } };
    };
    const r = await responderMcp('https://app.test', { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'createAppointment', arguments: { patient_id: 'p' } } }, chamar);
    expect(chamadas).toEqual(['POST /appointments']);
    expect(r?.result).toMatchObject({ isError: true });
  });
  it('erros JSON-RPC', async () => {
    expect((await responderMcp('https://app.test', { jsonrpc: '2.0', id: 4, method: 'x' }, nada))?.error?.code).toBe(-32601);
    expect((await responderMcp('https://app.test', { jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'apagarTudo' } }, nada))?.error?.code).toBe(-32602);
  });
});
