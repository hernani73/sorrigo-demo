import { describe, it, expect, vi, beforeEach } from 'vitest';

type Resposta = { data: unknown; error: { message: string; code?: string } | null };
let respostas: Record<string, Resposta> = {};

// Construtor de consulta mínimo: qualquer encadeamento termina na resposta da tabela.
function consulta(tabela: string) {
  const fim = () => Promise.resolve(respostas[tabela]);
  const q: Record<string, unknown> = {
    select: () => q,
    eq: () => q,
    order: () => fim(),
    single: () => fim(),
    maybeSingle: () => fim(),
    then: (ok: (r: Resposta) => unknown, falha: (e: unknown) => unknown) => fim().then(ok, falha),
  };
  return q;
}

const rpc = vi.fn<(funcao: string, args: unknown) => Promise<{ data: null; error: null }>>(() =>
  Promise.resolve({ data: null, error: null })
);

vi.mock('@/lib/supabase', () => ({
  supabase: { from: (t: string) => consulta(t), rpc: (f: string, a: unknown) => rpc(f, a) },
  aoTrocarDeUsuario: () => {},
}));

const { buscarFichaPaciente } = await import('./fichaPaciente');

beforeEach(() => {
  respostas = {
    pacientes: { data: { id: 'p1', nome: 'Ana' }, error: null },
    odontograma_registros: { data: [{ id: 'r1' }], error: null },
    exames_idoc: { data: [], error: null },
    anamneses: { data: null, error: null },
    paciente_pagamentos: { data: [{ valor: 100 }, { valor: '50.5' }], error: null },
  };
});

describe('buscarFichaPaciente', () => {
  it('junta as consultas e soma o total pago', async () => {
    const f = await buscarFichaPaciente('p1');
    expect(f.paciente?.nome).toBe('Ana');
    expect(f.registros).toHaveLength(1);
    expect(f.anamnese).toBeNull();
    expect(f.totalPago).toBe(150.5);
  });

  it('paciente inexistente vira null, sem erro', async () => {
    respostas.pacientes = { data: null, error: { message: 'sem linhas', code: 'PGRST116' } };
    const f = await buscarFichaPaciente('p1');
    expect(f.paciente).toBeNull();
  });

  it('falha de rede no paciente ou no odontograma é erro, não ficha vazia', async () => {
    respostas.pacientes = { data: null, error: { message: 'Failed to fetch' } };
    await expect(buscarFichaPaciente('p1')).rejects.toThrow('Failed to fetch');
    respostas.pacientes = { data: { id: 'p1' }, error: null };
    respostas.odontograma_registros = { data: null, error: { message: 'timeout' } };
    await expect(buscarFichaPaciente('p1')).rejects.toThrow('timeout');
  });

  it('tabela de anamnese ausente vira undefined', async () => {
    respostas.anamneses = { data: null, error: { message: 'relation does not exist' } };
    const f = await buscarFichaPaciente('p1');
    expect(f.anamnese).toBeUndefined();
  });
});

describe('registro de acesso', () => {
  it('registra a abertura da ficha pelo id do paciente, sem dados clínicos', async () => {
    rpc.mockClear();
    await buscarFichaPaciente('p1');
    expect(rpc).toHaveBeenCalledWith('registrar_acesso_prontuario', { _paciente_id: 'p1' });
  });

  it('abre a ficha mesmo se o registro falhar', async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'x', code: 'PGRST202' } } as never);
    const ficha = await buscarFichaPaciente('p1');
    expect(ficha.paciente).toMatchObject({ id: 'p1' });
  });
});
