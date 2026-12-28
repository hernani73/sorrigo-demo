// Mascara dados pessoais antes de qualquer texto clínico ir para o Gemini (LGPD).
// Remove CPF, CNPJ, CEP, telefone, e-mail e sobrenomes; mantém o primeiro nome para
// as mensagens ao paciente soarem naturais. Os valores originais ficam só na memória
// do servidor (no objeto devolvido) e voltam ao texto pelo método `restaurar`.

export interface Anonimizador {
  /** Texto seguro para enviar à IA. */
  mascarar(texto: string): string;
  /** Troca os marcadores de volta pelos valores originais (CPF, telefone, e-mail). */
  restaurar(texto: string): string;
}

export interface OpcoesAnonimizador {
  /** Nomes completos conhecidos (paciente, responsável). Sobrenomes viram [SOBRENOME]. */
  nomes?: (string | null | undefined)[];
}

const CPF = /\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g;
const CNPJ = /\b\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}\b/g;
const CEP = /\b\d{5}-\d{3}\b/g;
const URL_ = /https?:\/\/[^\s)]+/g;
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
// (11) 91234-5678, 11 91234 5678, +55 11 91234-5678, 3333-4444
const TELEFONE = /(?<![\d/])(?:\+?55[\s-]?)?(?:\(?\d{2}\)?[\s-]?)?(?:9\s?)?\d{4}[\s-]?\d{4}(?![\d/])/g;

const PARTICULAS = new Set(['da', 'de', 'do', 'das', 'dos', 'e']);

function escaparRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Sobrenomes de um nome completo: tudo depois do primeiro nome, sem partículas e nomes curtos demais. */
export function sobrenomesDe(nomeCompleto: string): string[] {
  const partes = nomeCompleto.trim().split(/\s+/).filter(Boolean);
  return partes.slice(1).filter((p) => p.length >= 3 && !PARTICULAS.has(p.toLowerCase()));
}

export function criarAnonimizador(opcoes: OpcoesAnonimizador = {}): Anonimizador {
  const guardados = new Map<string, string>(); // marcador -> valor original
  const marcadorDe = new Map<string, string>(); // valor original -> marcador
  const contagem: Record<string, number> = {};

  const marcar = (tipo: string, valor: string): string => {
    const existente = marcadorDe.get(`${tipo}:${valor}`);
    if (existente) return existente;
    contagem[tipo] = (contagem[tipo] ?? 0) + 1;
    const marcador = `[${tipo}_${contagem[tipo]}]`;
    guardados.set(marcador, valor);
    marcadorDe.set(`${tipo}:${valor}`, marcador);
    return marcador;
  };

  const sobrenomes = new Set<string>();
  const nomesCompletos: string[] = [];
  for (const nome of opcoes.nomes ?? []) {
    if (!nome || !nome.trim()) continue;
    nomesCompletos.push(nome.trim());
    for (const s of sobrenomesDe(nome)) sobrenomes.add(s);
  }
  // Nomes mais longos primeiro, para "Maria da Silva" sair inteiro antes do "Silva" solto.
  nomesCompletos.sort((a, b) => b.length - a.length);

  return {
    mascarar(texto: string): string {
      let saida = texto;
      // Links (confirmação, orçamento) não são dados pessoais; ficam fora para os números deles não virarem telefone.
      saida = saida.replace(URL_, (m) => marcar('URL', m));
      saida = saida.replace(EMAIL, (m) => marcar('EMAIL', m));
      saida = saida.replace(CNPJ, (m) => marcar('CNPJ', m));
      saida = saida.replace(CPF, (m) => marcar('CPF', m));
      saida = saida.replace(CEP, (m) => marcar('CEP', m));
      saida = saida.replace(TELEFONE, (m) => marcar('TEL', m.trim()));
      for (const nome of nomesCompletos) {
        const primeiro = nome.split(/\s+/)[0];
        const resto = sobrenomesDe(nome).length > 0 ? ' [SOBRENOME]' : '';
        saida = saida.replace(new RegExp(`\\b${escaparRegex(nome)}\\b`, 'gi'), `${primeiro}${resto}`);
      }
      for (const s of sobrenomes) {
        saida = saida.replace(new RegExp(`(?<!\\[)\\b${escaparRegex(s)}\\b`, 'gi'), '[SOBRENOME]');
      }
      return saida.replace(/(\[SOBRENOME\])(\s+\[SOBRENOME\])+/g, '$1');
    },
    restaurar(texto: string): string {
      let saida = texto;
      for (const [marcador, valor] of guardados) saida = saida.split(marcador).join(valor);
      // O sobrenome não volta: a mensagem usa só o primeiro nome.
      return saida.replace(/\s*\[SOBRENOME\]/g, '');
    },
  };
}

/** Aplica `fn` em todo texto de um objeto/lista (por exemplo, `anon.restaurar` na resposta da IA). */
export function mapearTextos<T>(valor: T, fn: (texto: string) => string): T {
  if (typeof valor === 'string') return fn(valor) as T;
  if (Array.isArray(valor)) return valor.map((v) => mapearTextos(v, fn)) as T;
  if (valor && typeof valor === 'object') {
    return Object.fromEntries(Object.entries(valor).map(([k, v]) => [k, mapearTextos(v, fn)])) as T;
  }
  return valor;
}
