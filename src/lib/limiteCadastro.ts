import 'server-only';
import { createHmac } from 'crypto';
import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * Limite de cadastros de clínica por IP, contra criação de contas em massa.
 * Conta as tentativas que chegam a criar o usuário (já passaram da validação do formulário),
 * deram certo ou não — assim também barra quem testa e-mails para ver quais já têm conta.
 */
export const LIMITES = [
  { janelaMs: 60 * 60 * 1000, maximo: 5, texto: 'na última hora' },
  { janelaMs: 24 * 60 * 60 * 1000, maximo: 10, texto: 'nas últimas 24 horas' },
] as const;

export type Avaliacao = { liberado: true } | { liberado: false; esperarSegundos: number; texto: string };

/** Decide pelo histórico de tentativas (mais antigas primeiro ou em qualquer ordem) se pode tentar de novo agora. */
export function avaliarLimite(tentativas: number[], agora: number): Avaliacao {
  let pior: Avaliacao = { liberado: true };
  for (const { janelaMs, maximo, texto } of LIMITES) {
    const naJanela = tentativas.filter((t) => t > agora - janelaMs && t <= agora).sort((a, b) => a - b);
    if (naJanela.length < maximo) continue;
    // Libera quando a tentativa que estoura o limite sair da janela.
    const libera = naJanela[naJanela.length - maximo] + janelaMs;
    const esperarSegundos = Math.max(1, Math.ceil((libera - agora) / 1000));
    if (pior.liberado || esperarSegundos > pior.esperarSegundos) pior = { liberado: false, esperarSegundos, texto };
  }
  return pior;
}

/** IP de quem chamou, como a Vercel informa. null em desenvolvimento local sem proxy. */
export function ipDaRequisicao(req: Request): string | null {
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || req.headers.get('x-real-ip')?.trim();
  return ip || null;
}

/** O IP não é guardado como está (LGPD): só um HMAC dele, que não dá para reverter sem a chave do servidor. */
function resumoDoIp(ip: string): string {
  const chave = process.env.SUPABASE_SERVICE_ROLE_KEY ?? 'sem-chave';
  return createHmac('sha256', chave).update(`limite-cadastro|${ip}`).digest('hex');
}

const JANELA_MAIOR_MS = Math.max(...LIMITES.map((l) => l.janelaMs));

// Reserva em memória, usada só se a tabela ainda não existir (migration 20261228 não rodada):
// o cadastro continua funcionando, com um limite mais fraco (por instância do servidor).
const memoria = new Map<string, number[]>();
const TABELA_AUSENTE = /42P01|PGRST205|does not exist|schema cache/i;

/**
 * Confere o limite e, se liberado, já registra esta tentativa.
 * Sem IP (desenvolvimento local) não limita.
 */
export async function registrarTentativaCadastro(supabase: SupabaseClient, ip: string | null): Promise<Avaliacao> {
  if (!ip) return { liberado: true };
  const ipHash = resumoDoIp(ip);
  const agora = Date.now();
  const desde = new Date(agora - JANELA_MAIOR_MS).toISOString();

  const { data, error } = await supabase
    .from('tentativas_cadastro')
    .select('criado_em')
    .eq('ip_hash', ipHash)
    .gte('criado_em', desde);

  if (error) {
    if (!TABELA_AUSENTE.test(`${error.code} ${error.message}`)) {
      // Falha inesperada do banco: não bloqueia quem quer se cadastrar, mas fica no log.
      console.error('limite de cadastro: não foi possível consultar', error);
    } else {
      console.warn('limite de cadastro: tabela tentativas_cadastro ausente, usando limite em memória');
    }
    const lista = (memoria.get(ipHash) ?? []).filter((t) => t > agora - JANELA_MAIOR_MS);
    const av = avaliarLimite(lista, agora);
    if (av.liberado) memoria.set(ipHash, [...lista, agora]);
    return av;
  }

  const av = avaliarLimite(
    (data ?? []).map((r: { criado_em: string }) => Date.parse(r.criado_em)),
    agora
  );
  if (!av.liberado) return av;

  const { error: erroInsert } = await supabase.from('tentativas_cadastro').insert({ ip_hash: ipHash });
  if (erroInsert) console.error('limite de cadastro: tentativa não registrada', erroInsert);
  // Faxina: o que já saiu da maior janela não serve para mais nada.
  void supabase.from('tentativas_cadastro').delete().lt('criado_em', desde).then(({ error: e }) => {
    if (e) console.error('limite de cadastro: limpeza falhou', e);
  });
  return av;
}

/** Texto para a tela de cadastro. */
export function mensagemLimite(av: Extract<Avaliacao, { liberado: false }>): string {
  const min = Math.ceil(av.esperarSegundos / 60);
  const espera = min >= 120 ? `${Math.ceil(min / 60)} horas` : min > 1 ? `${min} minutos` : '1 minuto';
  return `Muitas tentativas de cadastro a partir desta rede ${av.texto}. Tente de novo em ${espera} ou fale com o suporte.`;
}
