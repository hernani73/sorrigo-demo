import { NextResponse } from 'next/server';
import { supabaseServidor } from '@/lib/supabase-servidor';
import { verificar, type Situacao } from '@/lib/status';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Rota pública: o resultado fica guardado por 30 segundos para que muitos acessos
// seguidos não virem muitas consultas ao banco.
const VALIDADE_MS = 30_000;
let guardado: { ate: number; situacao: Promise<Situacao> } | null = null;

function conferir(): Promise<Situacao> {
  const supabase = supabaseServidor();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const chave = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  return verificar([
    {
      nome: 'Banco de dados',
      para: 'agenda, pacientes, financeiro',
      testar: async () => !!supabase && !(await supabase.from('clinicas').select('id').limit(1)).error,
    },
    {
      nome: 'Entrada no sistema',
      para: 'login e senha',
      testar: async () =>
        !!url && !!chave && (await fetch(`${url}/auth/v1/health`, { headers: { apikey: chave }, cache: 'no-store' })).ok,
    },
    {
      nome: 'Arquivos',
      para: 'fotos, exames e documentos',
      testar: async () => !!supabase && !(await supabase.storage.listBuckets()).error,
    },
  ]);
}

export async function GET() {
  if (!guardado || Date.now() > guardado.ate) {
    guardado = { ate: Date.now() + VALIDADE_MS, situacao: conferir() };
  }
  return NextResponse.json(await guardado.situacao, { headers: { 'Cache-Control': 'no-store' } });
}
