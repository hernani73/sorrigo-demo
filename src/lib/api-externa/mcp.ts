// Servidor MCP (Model Context Protocol) do SorriGo, transporte HTTP "streamable" com
// respostas JSON. Agentes como Claude, Codex e os que rodam no OpenBot conectam em
// /api/v1/mcp com a chave da clínica e recebem as mesmas ferramentas da API REST.
// Cada ferramenta chama a própria API REST: o limite por minuto, a auditoria e o
// isolamento entre clínicas valem igualmente aqui.
import { ferramentas } from './openapi';

export const VERSOES_MCP = ['2025-06-18', '2025-03-26', '2024-11-05'];

type Pedido = { jsonrpc?: string; id?: string | number | null; method?: string; params?: Record<string, unknown> };
type Resposta = { jsonrpc: '2.0'; id: string | number | null; result?: unknown; error?: { code: number; message: string } };

export type Chamador = (metodo: string, caminho: string, corpo?: unknown) => Promise<{ status: number; json: unknown }>;

/** Monta a chamada HTTP de uma ferramenta a partir dos argumentos (path, query ou corpo). */
export function montarChamada(ferramenta: { method: string; path: string; parameters: { properties?: Record<string, unknown> } }, args: Record<string, unknown>) {
  const resto = { ...args };
  const caminho = ferramenta.path.replace(/\{(\w+)\}/g, (_, nome: string) => {
    const v = resto[nome];
    delete resto[nome];
    return encodeURIComponent(String(v ?? ''));
  });
  if (ferramenta.method === 'GET') {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(resto)) if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
    const s = qs.toString();
    return { metodo: 'GET', caminho: s ? `${caminho}?${s}` : caminho, corpo: undefined };
  }
  return { metodo: ferramenta.method, caminho, corpo: resto };
}

export async function responderMcp(baseUrl: string, pedido: Pedido, chamar: Chamador): Promise<Resposta | null> {
  const id = pedido.id ?? null;
  const ok = (result: unknown): Resposta => ({ jsonrpc: '2.0', id, result });
  const falha = (code: number, message: string): Resposta => ({ jsonrpc: '2.0', id, error: { code, message } });
  if (pedido.jsonrpc !== '2.0' || typeof pedido.method !== 'string') return falha(-32600, 'Pedido JSON-RPC inválido.');
  // Notificações (sem id) não têm resposta.
  if (pedido.id === undefined) return null;

  const defs = ferramentas(baseUrl);
  switch (pedido.method) {
    case 'initialize': {
      const pedida = String(pedido.params?.protocolVersion ?? '');
      return ok({
        protocolVersion: VERSOES_MCP.includes(pedida) ? pedida : VERSOES_MCP[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'sorrigo', title: 'SorriGo – agenda odontológica', version: '1.0.0' },
        instructions: defs.instructions,
      });
    }
    case 'ping':
      return ok({});
    case 'tools/list':
      return ok({
        tools: defs.tools.map((t) => ({
          name: t.name,
          description: t.description,
          inputSchema: t.parameters,
          annotations: { readOnlyHint: t.method === 'GET', destructiveHint: false, openWorldHint: false },
        })),
      });
    case 'tools/call': {
      const nome = String(pedido.params?.name ?? '');
      const ferramenta = defs.tools.find((t) => t.name === nome);
      if (!ferramenta) return falha(-32602, `Ferramenta desconhecida: ${nome}`);
      const args = (pedido.params?.arguments ?? {}) as Record<string, unknown>;
      const c = montarChamada(ferramenta, args);
      const r = await chamar(c.metodo, c.caminho, c.corpo);
      return ok({
        content: [{ type: 'text', text: JSON.stringify(r.json) }],
        structuredContent: r.json,
        isError: r.status >= 400,
      });
    }
    default:
      return falha(-32601, `Método não suportado: ${pedido.method}`);
  }
}
