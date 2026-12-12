import { NextResponse } from 'next/server';
import { usuarioDaEquipe } from '@/lib/equipe';
import { supabaseServidor } from '@/lib/supabase-servidor';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const SEM_CACHE = { 'Cache-Control': 'no-store' };

async function clinicaDoUsuario(supabase: NonNullable<ReturnType<typeof supabaseServidor>>, userId: string) {
  const { data } = await supabase
    .from('clinica_usuarios')
    .select('clinica_id, papel')
    .eq('user_id', userId)
    .eq('ativo', true)
    .order('criado_em')
    .limit(1)
    .maybeSingle();
  return data as { clinica_id: string; papel: string } | null;
}

// Endereço da clínica do usuário logado (equipe).
export async function GET(request: Request) {
  const supabase = supabaseServidor();
  if (!supabase) return NextResponse.json({ erro: 'servidor mal configurado' }, { status: 500 });
  const acesso = await usuarioDaEquipe(supabase, request);
  if ('erro' in acesso) return NextResponse.json({ erro: acesso.erro }, { status: acesso.status });

  const vinculo = await clinicaDoUsuario(supabase, acesso.user.id);
  if (!vinculo) return NextResponse.json({ erro: 'clínica não encontrada' }, { status: 404 });

  // Antes das migrations 20261226/20261227 as colunas não existem: tenta o conjunto completo
  // e, se falhar, o conjunto antigo, em vez de devolver o endereço em branco.
  let e: Record<string, string | null> | null = null;
  const completo = await supabase
    .from('clinicas')
    .select('cep, endereco, numero, complemento, bairro, cidade, uf')
    .eq('id', vinculo.clinica_id)
    .maybeSingle();
  if (!completo.error) {
    e = completo.data as Record<string, string | null> | null;
  } else {
    const antigo = await supabase.from('clinicas').select('cep, endereco, cidade, uf').eq('id', vinculo.clinica_id).maybeSingle();
    e = antigo.error ? null : (antigo.data as Record<string, string | null> | null);
  }
  return NextResponse.json(
    {
      cep: e?.cep ?? '',
      endereco: e?.endereco ?? '',
      numero: e?.numero ?? '',
      complemento: e?.complemento ?? '',
      bairro: e?.bairro ?? '',
      cidade: e?.cidade ?? '',
      uf: e?.uf ?? '',
      admin: vinculo.papel === 'admin',
    },
    { headers: SEM_CACHE }
  );
}

const limpar = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

// Só o administrador da clínica altera o endereço.
export async function PATCH(request: Request) {
  const supabase = supabaseServidor();
  if (!supabase) return NextResponse.json({ erro: 'servidor mal configurado' }, { status: 500 });
  const acesso = await usuarioDaEquipe(supabase, request);
  if ('erro' in acesso) return NextResponse.json({ erro: acesso.erro }, { status: acesso.status });

  const vinculo = await clinicaDoUsuario(supabase, acesso.user.id);
  if (!vinculo) return NextResponse.json({ erro: 'clínica não encontrada' }, { status: 404 });
  if (vinculo.papel !== 'admin') return NextResponse.json({ erro: 'apenas o administrador altera o endereço' }, { status: 403 });

  const corpo = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!corpo) return NextResponse.json({ erro: 'dados inválidos' }, { status: 400 });

  const cep = limpar(corpo.cep, 9).replace(/\D/g, '');
  if (cep && cep.length !== 8) return NextResponse.json({ erro: 'CEP inválido' }, { status: 400 });
  const uf = limpar(corpo.uf, 2).toUpperCase();
  if (uf && !/^[A-Z]{2}$/.test(uf)) return NextResponse.json({ erro: 'UF inválida' }, { status: 400 });

  const antigas = {
    cep: cep || null,
    endereco: limpar(corpo.endereco, 200) || null,
    cidade: limpar(corpo.cidade, 80) || null,
    uf: uf || null,
  };
  const novas = {
    numero: limpar(corpo.numero, 20) || null,
    complemento: limpar(corpo.complemento, 80) || null,
    bairro: limpar(corpo.bairro, 80) || null,
  };
  let { error } = await supabase.from('clinicas').update({ ...antigas, ...novas }).eq('id', vinculo.clinica_id);
  // Sem a migration 20261227, grava só os campos antigos (número/complemento/bairro ficam de fora).
  if (error && !Object.values(novas).some(Boolean)) {
    ({ error } = await supabase.from('clinicas').update(antigas).eq('id', vinculo.clinica_id));
  }
  if (error) {
    console.error('Erro ao salvar endereço da clínica', error);
    return NextResponse.json({ erro: 'não foi possível salvar (a migration 20261227 foi aplicada?)' }, { status: 500 });
  }
  return NextResponse.json({ ok: true }, { headers: SEM_CACHE });
}
