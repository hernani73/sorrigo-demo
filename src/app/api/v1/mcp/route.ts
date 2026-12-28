// POST /api/v1/mcp — servidor MCP do SorriGo (JSON-RPC 2.0, transporte HTTP).
// Autenticação: "Authorization: Bearer sg_live_..." (a mesma chave da API).
import { NextResponse } from 'next/server';
import { supabaseServidor } from '@/lib/supabase-servidor';
import { autenticarChave, CORS } from '@/lib/api-externa/servidor';
import { responderMcp, type Chamador } from '@/lib/api-externa/mcp';
import { urlBase } from '@/lib/publico';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const CABECALHOS = { ...CORS, 'Access-Control-Allow-Headers': 'Authorization, X-API-Key, Content-Type, Mcp-Session-Id, Mcp-Protocol-Version' };

export function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CABECALHOS });
}

// Este servidor não abre fluxo SSE: só responde aos POSTs.
export function GET() {
  return new NextResponse(null, { status: 405, headers: { ...CABECALHOS, Allow: 'POST, OPTIONS' } });
}

export async function POST(req: Request) {
  const supabase = supabaseServidor();
  if (!supabase) return NextResponse.json({ error: 'servidor mal configurado' }, { status: 500 });
  const auth = await autenticarChave(supabase, req.headers);
  if (auth instanceof Response) return auth;

  const corpo = await req.json().catch(() => null);
  if (!corpo || typeof corpo !== 'object') {
    return NextResponse.json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'JSON inválido.' } }, { status: 400, headers: CABECALHOS });
  }

  // As ferramentas chamam a própria API REST, com a mesma chave: limite, auditoria e isolamento iguais.
  // Endereço fixo do servidor (não o Host do pedido), para a chave nunca ir a outro lugar.
  const origem = urlBase();
  const autorizacao = req.headers.get('authorization') ?? `Bearer ${req.headers.get('x-api-key') ?? ''}`;
  const chamar: Chamador = async (metodo, caminho, dados) => {
    const r = await fetch(`${origem}/api/v1/external${caminho}`, {
      method: metodo,
      headers: { Authorization: autorizacao, 'Content-Type': 'application/json' },
      body: dados === undefined ? undefined : JSON.stringify(dados),
      cache: 'no-store',
    });
    return { status: r.status, json: await r.json().catch(() => ({ error: { code: 'bad_response', message: `HTTP ${r.status}` } })) };
  };

  const pedidos = Array.isArray(corpo) ? corpo : [corpo];
  const respostas = (await Promise.all(pedidos.slice(0, 20).map((p) => responderMcp(origem, p, chamar)))).filter((r) => r !== null);
  if (respostas.length === 0) return new NextResponse(null, { status: 202, headers: CABECALHOS });
  return NextResponse.json(Array.isArray(corpo) ? respostas : respostas[0], { headers: CABECALHOS });
}
