import { describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { legadoEDaClinica, linhasDaClinica, nomeSeguro, planilha, tabelasDoEsquema } from './backup';
import * as XLSX from 'xlsx';
import { exigirDesenvolvedor } from './desenvolvedor';
import { createDecipheriv, createHmac, pbkdf2Sync } from 'node:crypto';
import { EscritorZip, gerarSenha } from './zip';

const DEV = '11111111-1111-1111-1111-111111111111';
const ADMIN = '22222222-2222-2222-2222-222222222222';
const PAC_A = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const PAC_B = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';

const comUsuario = (id: string | null, migracaoAplicada = true) =>
  ({
    auth: { getUser: async () => ({ data: { user: id ? { id } : null }, error: null }) },
    from: () => ({
      select: () => ({
        limit: async () =>
          migracaoAplicada
            ? { data: [], error: null }
            : { data: null, error: { code: '42703', message: 'column does not exist' } },
      }),
    }),
  }) as unknown as SupabaseClient;
const pedido = (token?: string) =>
  new Request('http://x', { headers: token ? { authorization: `Bearer ${token}` } : {} });

const tokenCom = (aal: string) =>
  ['cabecalho', Buffer.from(JSON.stringify({ aal })).toString('base64url'), 'assinatura'].join('.');

describe('acesso do desenvolvedor', () => {
  it('libera só o id configurado', async () => {
    expect(await exigirDesenvolvedor(comUsuario(DEV), pedido(tokenCom('aal2')), DEV)).toHaveProperty('user');
    expect(await exigirDesenvolvedor(comUsuario(ADMIN), pedido(tokenCom('aal2')), DEV)).toMatchObject({ status: 403 });
  });
  it('exige o código do autenticador (aal2) mesmo para o id configurado', async () => {
    expect(await exigirDesenvolvedor(comUsuario(DEV), pedido(tokenCom('aal1')), DEV)).toMatchObject({ status: 403 });
  });
  it('antes da migração, não exige o código (ainda não há como cadastrá-lo)', async () => {
    expect(await exigirDesenvolvedor(comUsuario(DEV, false), pedido(tokenCom('aal1')), DEV)).toHaveProperty('user');
  });
  it('recusa sem sessão e sem a variável configurada', async () => {
    expect(await exigirDesenvolvedor(comUsuario(DEV), pedido(), DEV)).toMatchObject({ status: 401 });
    expect(await exigirDesenvolvedor(comUsuario(null), pedido('t'), DEV)).toMatchObject({ status: 401 });
    expect(await exigirDesenvolvedor(comUsuario(DEV), pedido('t'), '')).toMatchObject({ status: 403 });
  });
});

// Cliente falso que respeita eq/gt/limit, como o PostgREST.
function bancoFalso(linhas: Record<string, string>[], ignorarFiltro = false) {
  return {
    from: () => {
      let r = [...linhas].sort((a, b) => a.id.localeCompare(b.id));
      let limite = 1000;
      const q = {
        select: () => q,
        order: () => q,
        eq: (c: string, v: string) => ((r = ignorarFiltro ? r : r.filter((l) => l[c] === v)), q),
        gt: (c: string, v: string) => ((r = r.filter((l) => l[c] > v)), q),
        limit: (n: number) => ((limite = n), q),
        then: (ok: (x: unknown) => void) => ok({ data: r.slice(0, limite), error: null }),
      };
      return q;
    },
  } as unknown as SupabaseClient;
}
const tabela = { nome: 't', colunas: ['id', 'clinica_id'], chave: ['id'], ordenaveis: ['id', 'clinica_id'] };

describe('dados da clínica', () => {
  const linhas = Array.from({ length: 2500 }, (_, i) => ({
    id: String(i).padStart(5, '0'),
    clinica_id: i % 10 === 0 ? 'B' : 'A',
  }));

  it('pagina além de 1000 linhas e não traz outra clínica', async () => {
    const r = await linhasDaClinica(bancoFalso(linhas), tabela, 'A');
    expect(r).toHaveLength(2250);
    expect(new Set(r.map((l) => l.id)).size).toBe(2250);
    expect(r.every((l) => l.clinica_id === 'A')).toBe(true);
  });
  it('aborta se o banco devolver linha de outra clínica', async () => {
    await expect(linhasDaClinica(bancoFalso(linhas, true), tabela, 'A')).rejects.toThrow('outra clínica');
  });
  it('separa tabelas com e sem clinica_id', () => {
    const r = tabelasDoEsquema({
      clinicas: { properties: { id: {} } },
      user_roles: { properties: { id: {} } },
      pacientes: { properties: { id: { description: 'Note: <pk/>' }, clinica_id: {} } },
    });
    expect(r.porClinica.map((t) => [t.nome, t.chave])).toEqual([['pacientes', ['id']]]);
    expect(r.semClinica).toEqual(['user_roles']);
  });
});

describe('arquivos', () => {
  const meus = new Set([PAC_A]);
  const outros = new Set([PAC_B]);
  const texto = `"/storage/v1/object/public/exames/solto.pdf" "/exames/${PAC_B}/x.pdf"`;

  it('arquivo antigo só entra se for da clínica', () => {
    expect(legadoEDaClinica('exames', `${PAC_A}/x.pdf`, meus, outros, '')).toBe(true);
    expect(legadoEDaClinica('exames', 'solto.pdf', meus, outros, texto)).toBe(true);
    expect(legadoEDaClinica('exames', 'desconhecido.pdf', meus, outros, texto)).toBe(false);
    expect(legadoEDaClinica('exames', `${PAC_B}/x.pdf`, meus, outros, texto)).toBe(false);
  });
  it('nomes no ZIP não escapam da pasta', () => {
    expect(nomeSeguro('../a/..\\b')).toBe('_/a/.._b');
  });
});

describe('ZIP com senha', () => {
  it('gera senhas diferentes', () => {
    expect(gerarSenha()).toMatch(/^[A-Za-z2-9]{6}(-[A-Za-z2-9]{6}){3}$/);
    expect(gerarSenha()).not.toBe(gerarSenha());
  });

  it('cifra o conteúdo em AES-256 (AE-2)', () => {
    const claro = Buffer.from('dado de paciente '.repeat(10));
    const entrada = new EscritorZip('segredo').entrada('a.txt', claro, false);
    expect(entrada.includes('dado de paciente')).toBe(false);

    const dados = entrada.subarray(30 + 'a.txt'.length + 11);
    const chaves = pbkdf2Sync('segredo', dados.subarray(0, 16), 1000, 66, 'sha1');
    expect(dados.subarray(16, 18)).toEqual(chaves.subarray(64));
    const cifrado = dados.subarray(18, -10);
    const selo = createHmac('sha1', chaves.subarray(32, 64)).update(cifrado).digest().subarray(0, 10);
    expect(dados.subarray(-10)).toEqual(selo);

    // Decifra bloco a bloco com o contador little-endian.
    const abertos = Buffer.alloc(cifrado.length);
    for (let i = 0; i < cifrado.length; i += 16) {
      const contador = Buffer.alloc(16);
      contador.writeUInt32LE(i / 16 + 1);
      const d = createDecipheriv('aes-256-ctr', chaves.subarray(0, 32), contador);
      d.update(cifrado.subarray(i, i + 16)).copy(abertos, i);
    }
    expect(abertos).toEqual(claro);
  });
});

describe('planilhas', () => {
  const abrir = (b: Buffer) => XLSX.read(b, { type: 'buffer' }).Sheets.dados;

  it('mantém zeros à esquerda, não cria fórmula e corta texto longo', () => {
    const aba = abrir(
      planilha([{ cpf: '00123', obs: '=1+1', n: 5, j: { a: 1 }, longo: 'x'.repeat(40000) }], [])
    );
    expect(aba.A2).toMatchObject({ t: 's', v: '00123' });
    expect(aba.B2).toMatchObject({ t: 's', v: '=1+1' });
    expect(aba.B2.f).toBeUndefined();
    expect(aba.C2).toMatchObject({ t: 'n', v: 5 });
    expect(aba.D2.v).toBe('{"a":1}');
    expect(aba.E2.v).toHaveLength(32767);
  });
  it('tabela vazia sai só com o cabeçalho', () => {
    expect(XLSX.utils.sheet_to_json(abrir(planilha([], ['id', 'clinica_id'])), { header: 1 })).toEqual([
      ['id', 'clinica_id'],
    ]);
  });
});
