import 'server-only';
import { NextResponse } from 'next/server';
import { usuarioDaEquipe } from '@/lib/equipe';
import { supabaseServidor } from '@/lib/supabase-servidor';
import type { DocumentoParaAssinar } from './pdf';

// Parte comum das rotas: só a equipe assina, e o documento tem tamanho limitado.
export async function exigirEquipe(req: Request) {
  const supabase = supabaseServidor();
  if (!supabase) return { erro: NextResponse.json({ error: 'servidor mal configurado' }, { status: 500 }) };
  const acesso = await usuarioDaEquipe(supabase, req);
  if ('erro' in acesso) return { erro: NextResponse.json({ error: acesso.erro }, { status: acesso.status }) };
  return { user: acesso.user };
}

export function lerDocumento(titulo: unknown, texto: unknown, cabecalho: unknown): DocumentoParaAssinar | string {
  if (typeof titulo !== 'string' || !titulo.trim() || titulo.length > 120) return 'título inválido';
  if (typeof texto !== 'string' || !texto.trim() || texto.length > 20_000) return 'texto inválido';
  return {
    titulo: titulo.trim(),
    texto,
    cabecalho: typeof cabecalho === 'string' && cabecalho.length <= 200 ? cabecalho : undefined,
  };
}

export function respostaPdf(pdf: Buffer, nome: string) {
  return new NextResponse(new Uint8Array(pdf), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${nome}"`,
      'Cache-Control': 'no-store',
    },
  });
}
