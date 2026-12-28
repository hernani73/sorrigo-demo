import 'server-only';
import { NextResponse } from 'next/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import { supabaseServidor } from '@/lib/supabase-servidor';
import { autorizar, ErroAcesso, type Autorizado, type NivelIA } from './acesso';
import { ErroIA, type ResultadoIA } from './gemini-servico';
import { conferirClinica, conferirLimite, registrarUso, type FuncaoIA } from './uso';

// Esqueleto comum das rotas /api/ia/*: acesso -> validação -> limite -> IA -> registro -> resposta.

export class ErroValidacao extends Error {}

const TAMANHO_MAXIMO_CORPO = 40_000;
export const AVISO_IA =
  'Conteúdo gerado por IA como apoio. Revise antes de usar; a decisão clínica é do cirurgião-dentista.';

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function exigirUuid(valor: unknown, campo: string): string {
  if (typeof valor !== 'string' || !UUID.test(valor)) throw new ErroValidacao(`${campo} inválido`);
  return valor;
}

export function exigirTexto(valor: unknown, campo: string, max: number, min = 1): string {
  if (typeof valor !== 'string') throw new ErroValidacao(`${campo} deve ser texto`);
  const t = valor.trim();
  if (t.length < min) throw new ErroValidacao(`${campo} é obrigatório`);
  if (t.length > max) throw new ErroValidacao(`${campo} passa de ${max} caracteres`);
  return t;
}

async function lerCorpo(request: Request): Promise<Record<string, unknown>> {
  const bruto = await request.text();
  if (bruto.length > TAMANHO_MAXIMO_CORPO) throw new ErroValidacao('pedido grande demais');
  try {
    const json = JSON.parse(bruto || '{}') as unknown;
    if (json && typeof json === 'object' && !Array.isArray(json)) return json as Record<string, unknown>;
  } catch {
    // cai no erro abaixo
  }
  throw new ErroValidacao('JSON inválido');
}

interface Configuracao<C> {
  funcao: FuncaoIA;
  nivel: NivelIA;
  corpo: (json: Record<string, unknown>) => C;
  /** Clínica dona do registro pedido (null = não existe). */
  clinicaDe: (supabase: SupabaseClient, corpo: C) => Promise<string | null>;
  executar: (supabase: SupabaseClient, corpo: C) => Promise<ResultadoIA<unknown>>;
}

export async function tratarRotaIA<C>(request: Request, cfg: Configuracao<C>): Promise<NextResponse> {
  const supabase = supabaseServidor();
  if (!supabase) return NextResponse.json({ erro: 'servidor mal configurado' }, { status: 500 });

  let acesso: Autorizado | null = null;
  const inicio = Date.now();
  try {
    const corpo = cfg.corpo(await lerCorpo(request));
    acesso = await autorizar(supabase, request, cfg.nivel, () => cfg.clinicaDe(supabase, corpo));
    await conferirClinica(supabase, acesso.clinicaId);
    await conferirLimite(supabase, acesso.user.id);

    const resultado = await cfg.executar(supabase, corpo);
    await registrarUso(supabase, {
      clinicaId: acesso.clinicaId, usuarioId: acesso.user.id, funcao: cfg.funcao,
      duracaoMs: Date.now() - inicio, uso: resultado.uso,
    });
    return NextResponse.json(
      { dados: resultado.dados, modelo: resultado.uso.modelo, aviso: AVISO_IA },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (erro) {
    if (erro instanceof ErroAcesso) return NextResponse.json({ erro: erro.message }, { status: erro.status });
    if (erro instanceof ErroValidacao) return NextResponse.json({ erro: erro.message }, { status: 400 });
    if (erro instanceof ErroIA) {
      if (acesso) {
        await registrarUso(supabase, {
          clinicaId: acesso.clinicaId, usuarioId: acesso.user.id, funcao: cfg.funcao,
          duracaoMs: Date.now() - inicio, erro,
        });
      }
      console.error(`IA ${cfg.funcao}: ${erro.codigo} após ${erro.tentativas} tentativa(s)`);
      const headers = erro.codigo === 'limite' ? { 'Retry-After': '30' } : undefined;
      return NextResponse.json({ erro: erro.message, codigo: erro.codigo }, { status: erro.status, headers });
    }
    // Só o tipo do erro vai para o log: a mensagem pode trazer trecho do prompt.
    console.error(`IA ${cfg.funcao}: erro inesperado`, erro instanceof Error ? erro.name : typeof erro);
    return NextResponse.json({ erro: 'erro interno' }, { status: 500 });
  }
}
