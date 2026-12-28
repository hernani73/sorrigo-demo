import 'server-only';
import { ApiError } from '@google/genai';
import { clienteGemini, modeloGemini, timeoutGeminiMs } from './gemini-cliente';
import { paraJsonSchema, validarContraEsquema, type Esquema } from './esquemas';

// Camada de serviço do Gemini: timeout, retry exponencial (429, 5xx, rede) e Structured Outputs.
// Os erros e logs daqui NUNCA carregam prompt, resposta ou dados do paciente.

export type CodigoErroIA = 'nao_configurado' | 'limite' | 'timeout' | 'indisponivel' | 'bloqueado' | 'resposta_invalida' | 'requisicao' | 'desativada';

export class ErroIA extends Error {
  constructor(
    public readonly codigo: CodigoErroIA,
    mensagem: string,
    public readonly tentativas = 1
  ) {
    super(mensagem);
    this.name = 'ErroIA';
  }

  /** Status HTTP que a nossa rota devolve para o navegador. */
  get status(): number {
    switch (this.codigo) {
      case 'nao_configurado': return 503;
      case 'limite': return 429;
      case 'desativada': return 403;
      case 'timeout': return 504;
      case 'bloqueado': return 422;
      case 'requisicao': return 400;
      default: return 502;
    }
  }
}

export interface Uso {
  tokensEntrada: number;
  tokensSaida: number;
  modelo: string;
  tentativas: number;
}

export interface ResultadoIA<T> {
  dados: T;
  uso: Uso;
}

export interface OpcoesRetry {
  tentativas?: number;
  baseMs?: number;
  maxMs?: number;
  /** Injetável para teste. */
  dormir?: (ms: number) => Promise<void>;
  aleatorio?: () => number;
}

const dormirReal = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Erro que vale tentar de novo: limite (429), 5xx, timeout e falhas de rede. */
export function ehTransitorio(erro: unknown): boolean {
  if (erro instanceof ErroIA) return erro.codigo === 'timeout';
  if (erro instanceof ApiError) return erro.status === 429 || erro.status === 408 || erro.status >= 500;
  if (erro instanceof Error) {
    if (erro.name === 'AbortError' || erro.name === 'TimeoutError') return true;
    const cod = (erro as { code?: string; cause?: { code?: string } }).code ?? (erro as { cause?: { code?: string } }).cause?.code;
    if (cod && /^(ECONNRESET|ETIMEDOUT|ECONNREFUSED|ENOTFOUND|EAI_AGAIN|UND_ERR_.*)$/.test(cod)) return true;
    return /fetch failed|network|socket hang up/i.test(erro.message);
  }
  return false;
}

/** Converte qualquer falha do SDK em ErroIA, sem copiar a mensagem original (pode conter trechos do prompt). */
export function traduzirErro(erro: unknown, tentativas: number): ErroIA {
  if (erro instanceof ErroIA) return erro;
  if (erro instanceof ApiError) {
    if (erro.status === 429) return new ErroIA('limite', 'O serviço de IA está com muitas solicitações. Tente novamente em instantes.', tentativas);
    if (erro.status === 408 || erro.status === 504) return new ErroIA('timeout', 'A IA demorou demais para responder.', tentativas);
    if (erro.status >= 500) return new ErroIA('indisponivel', 'O serviço de IA está indisponível no momento.', tentativas);
    if (erro.status === 404) {
      return new ErroIA('requisicao', 'Modelo de IA indisponível (404). Atualize GEMINI_MODELO: o modelo pode ter saído de linha.', tentativas);
    }
    if (erro.status === 400 || erro.status === 401 || erro.status === 403) {
      return new ErroIA('requisicao', `A IA recusou a solicitação (${erro.status}). Verifique GEMINI_API_KEY e GEMINI_MODELO.`, tentativas);
    }
  }
  if (erro instanceof Error && (erro.name === 'AbortError' || erro.name === 'TimeoutError')) {
    return new ErroIA('timeout', 'A IA demorou demais para responder.', tentativas);
  }
  return new ErroIA('indisponivel', 'Não foi possível falar com o serviço de IA.', tentativas);
}

/** Executa `fn` com backoff exponencial e jitter. Só repete erros transitórios. */
export async function comRetry<T>(fn: (tentativa: number) => Promise<T>, opcoes: OpcoesRetry = {}): Promise<T> {
  const max = opcoes.tentativas ?? 3;
  const base = opcoes.baseMs ?? 800;
  const teto = opcoes.maxMs ?? 8000;
  const dormir = opcoes.dormir ?? dormirReal;
  const aleatorio = opcoes.aleatorio ?? Math.random;
  let ultimo: unknown;
  for (let t = 1; t <= max; t++) {
    try {
      return await fn(t);
    } catch (erro) {
      ultimo = erro;
      if (t === max || !ehTransitorio(erro)) throw traduzirErro(erro, t);
      const espera = Math.min(teto, base * 2 ** (t - 1)) * (0.5 + aleatorio() / 2);
      await dormir(espera);
    }
  }
  throw traduzirErro(ultimo, max);
}

interface Pedido {
  instrucao: string;
  prompt: string;
  /** Temperatura baixa = respostas mais estáveis. Clínico/extração: 0.2; mensagens: 0.8. */
  temperatura?: number;
  esquema?: Esquema;
}

async function chamar(pedido: Pedido): Promise<ResultadoIA<string>> {
  const ai = clienteGemini();
  if (!ai) throw new ErroIA('nao_configurado', 'IA não configurada (GEMINI_API_KEY ausente).');
  const modelo = modeloGemini();

  let tentativasFeitas = 0;
  const resposta = await comRetry(async (tentativa) => {
    tentativasFeitas = tentativa;
    return ai.models.generateContent({
      model: modelo,
      contents: pedido.prompt,
      config: {
        systemInstruction: pedido.instrucao,
        temperature: pedido.temperatura ?? 0.2,
        maxOutputTokens: 4096,
        httpOptions: { timeout: timeoutGeminiMs() },
        ...(pedido.esquema
          ? { responseMimeType: 'application/json', responseJsonSchema: paraJsonSchema(pedido.esquema) }
          : {}),
      },
    });
  });

  if (resposta.promptFeedback?.blockReason) {
    throw new ErroIA('bloqueado', 'A IA não pôde processar este conteúdo.', tentativasFeitas);
  }
  const texto = resposta.text?.trim();
  if (!texto) throw new ErroIA('resposta_invalida', 'A IA não devolveu conteúdo.', tentativasFeitas);

  return {
    dados: texto,
    uso: {
      tokensEntrada: resposta.usageMetadata?.promptTokenCount ?? 0,
      tokensSaida: resposta.usageMetadata?.candidatesTokenCount ?? 0,
      modelo,
      tentativas: tentativasFeitas,
    },
  };
}

export async function gerarTexto(pedido: Omit<Pedido, 'esquema'>): Promise<ResultadoIA<string>> {
  return chamar(pedido);
}

/** Resposta em JSON garantida pelo esquema; se mesmo assim vier fora do formato, tenta uma vez mais. */
export async function gerarJson<T>(pedido: Pedido & { esquema: Esquema }): Promise<ResultadoIA<T>> {
  let ultimo: ErroIA | null = null;
  let tokensEntrada = 0;
  let tokensSaida = 0;
  for (let i = 0; i < 2; i++) {
    const r = await chamar(pedido);
    tokensEntrada += r.uso.tokensEntrada;
    tokensSaida += r.uso.tokensSaida;
    try {
      const dados = JSON.parse(r.dados) as unknown;
      if (validarContraEsquema(dados, pedido.esquema).length === 0) {
        return { dados: dados as T, uso: { ...r.uso, tokensEntrada, tokensSaida } };
      }
    } catch {
      // cai no erro abaixo
    }
    ultimo = new ErroIA('resposta_invalida', 'A IA devolveu uma resposta fora do formato esperado.', r.uso.tentativas);
  }
  throw ultimo ?? new ErroIA('resposta_invalida', 'Resposta inválida.');
}
