import { tokenSessao } from '@/lib/gestao';

export interface RespostaIA<T> {
  dados: T;
  modelo: string;
  aviso: string;
}

/** Chama uma rota /api/ia/* com o token da sessão. Lança Error com a mensagem pronta para mostrar. */
export async function chamarIA<T>(caminho: string, corpo: Record<string, unknown>): Promise<RespostaIA<T>> {
  const token = await tokenSessao();
  if (!token) throw new Error('Sessão expirada. Entre novamente.');
  const r = await fetch(caminho, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(corpo),
  });
  const json = await r.json().catch(() => null);
  if (!r.ok) throw new Error(json?.erro ?? `Erro ${r.status}`);
  return json as RespostaIA<T>;
}

/** Gera mensagem de confirmação ou de retorno para um paciente (texto para a equipe revisar). */
export async function gerarMensagemIA(
  corpo: { tipo: 'confirmacao' | 'retorno'; pacienteId: string; agendamentoId?: string; tom: string }
): Promise<{ texto: string; aviso: string }> {
  const r = await chamarIA<string>('/api/ia/recepcao/mensagem', corpo);
  return { texto: r.dados, aviso: r.aviso };
}

/** Explica um orçamento ao paciente em linguagem simples (texto para a equipe revisar). */
export async function explicarOrcamentoIA(orcamentoId: string, tom: string): Promise<{ texto: string; aviso: string }> {
  const r = await chamarIA<string>('/api/ia/recepcao/orcamento', { orcamentoId, tom });
  return { texto: r.dados, aviso: r.aviso };
}
