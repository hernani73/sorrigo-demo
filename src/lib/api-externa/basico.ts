// API externa v1: regras puras (sem banco), testadas em basico.test.ts.
// Chaves, validação de entrada, tradução de campos e cálculo de horários livres.
import { createHash, createHmac, randomBytes } from 'crypto';
import { limparCPF, validarCPF } from '@/lib/cpf';
import { HORARIOS_GRADE, horaParaMinutos, minutosParaHora } from '@/lib/agenda';

// ---------------------------------------------------------------- chaves de API

export const PREFIXO_CHAVE = 'sg_live_';

/** Chave nova: "sg_live_" + 40 caracteres aleatórios (240 bits). */
export function gerarChave(): string {
  return PREFIXO_CHAVE + randomBytes(30).toString('base64url');
}

/** O banco guarda só este resumo; a chave inteira não fica em lugar nenhum. */
export function resumoDaChave(chave: string): string {
  return createHash('sha256').update(chave, 'utf8').digest('hex');
}

/** Parte visível na tela para reconhecer a chave (ex.: "sg_live_Ab3d…"). */
export function prefixoVisivel(chave: string): string {
  return chave.slice(0, PREFIXO_CHAVE.length + 4);
}

/** Chave vinda de "Authorization: Bearer ..." ou de "X-API-Key". */
export function extrairChave(headers: Headers): string | null {
  const auth = headers.get('authorization')?.trim();
  const daAuth = auth && /^Bearer\s+/i.test(auth) ? auth.replace(/^Bearer\s+/i, '').trim() : null;
  const chave = daAuth || headers.get('x-api-key')?.trim() || null;
  if (!chave || !chave.startsWith(PREFIXO_CHAVE) || chave.length < 30 || chave.length > 120) return null;
  return chave;
}

/** Requisições por minuto, por chave. Protege o servidor de agentes em loop. */
export const LIMITE_POR_MINUTO = 60;

/** Planos que incluem a API. */
export const PLANOS_COM_API = ['consultorio', 'sistema_site'] as const;

export function clinicaPodeUsarApi(c: { plano: string | null; status: string | null; trial_ends_at: string | null }, agora = new Date()): boolean {
  if (!c.plano || !(PLANOS_COM_API as readonly string[]).includes(c.plano)) return false;
  if (c.status === 'ativa' || c.status === 'atrasada') return true;
  if (c.status === 'trial') return !c.trial_ends_at || new Date(c.trial_ends_at) > agora;
  return false;
}

// ---------------------------------------------------------------- validação

export class ErroValidacao extends Error {
  constructor(
    public campo: string,
    mensagem: string,
    public dica?: string
  ) {
    super(mensagem);
  }
}

const RE_DATA = /^\d{4}-\d{2}-\d{2}$/;
const RE_HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
export const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function exigirUuid(valor: unknown, campo: string): string {
  if (typeof valor !== 'string' || !RE_UUID.test(valor)) {
    throw new ErroValidacao(campo, `${campo} deve ser um UUID.`, `Use o campo "id" devolvido pela busca correspondente.`);
  }
  return valor.toLowerCase();
}

export function exigirData(valor: unknown, campo: string): string {
  if (typeof valor !== 'string' || !RE_DATA.test(valor) || Number.isNaN(Date.parse(`${valor}T12:00:00Z`))) {
    throw new ErroValidacao(campo, `${campo} deve estar no formato YYYY-MM-DD.`, 'Exemplo: 2027-01-15.');
  }
  const [a, m, d] = valor.split('-').map(Number);
  const dt = new Date(Date.UTC(a, m - 1, d));
  if (dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) {
    throw new ErroValidacao(campo, `${campo} não é uma data que existe.`);
  }
  return valor;
}

export function exigirHora(valor: unknown, campo: string): string {
  if (typeof valor !== 'string' || !RE_HORA.test(valor)) {
    throw new ErroValidacao(campo, `${campo} deve estar no formato HH:MM (24 horas).`, 'Exemplo: 14:30.');
  }
  return valor;
}

export function exigirDuracao(valor: unknown, campo = 'duration_minutes'): number {
  if (valor === undefined || valor === null || valor === '') return 30;
  const n = typeof valor === 'string' ? Number(valor) : valor;
  if (typeof n !== 'number' || !Number.isInteger(n) || n < 10 || n > 480) {
    throw new ErroValidacao(campo, `${campo} deve ser um número inteiro de minutos entre 10 e 480.`, 'O padrão é 30.');
  }
  return n;
}

export function textoOpcional(valor: unknown, campo: string, max: number): string | null {
  if (valor === undefined || valor === null) return null;
  if (typeof valor !== 'string') throw new ErroValidacao(campo, `${campo} deve ser texto.`);
  const t = valor.trim();
  if (t.length > max) throw new ErroValidacao(campo, `${campo} pode ter no máximo ${max} caracteres.`);
  return t || null;
}

/** Só dígitos; tira o 55 do Brasil quando vier com ele (13 ou 12 dígitos). */
export function normalizarTelefone(valor: string): string {
  let d = valor.replace(/\D/g, '');
  if ((d.length === 13 || d.length === 12) && d.startsWith('55')) d = d.slice(2);
  return d;
}

export function exigirTelefone(valor: unknown, campo = 'phone'): string {
  const d = typeof valor === 'string' ? normalizarTelefone(valor) : '';
  if (d.length !== 10 && d.length !== 11) {
    throw new ErroValidacao(campo, `${campo} deve ter DDD + número (10 ou 11 dígitos).`, 'Exemplos: 15991234567 ou +55 15 99123-4567.');
  }
  return d;
}

export function exigirCpf(valor: unknown, campo = 'cpf'): string {
  const d = typeof valor === 'string' ? limparCPF(valor) : '';
  if (!validarCPF(d)) throw new ErroValidacao(campo, `${campo} inválido.`, 'Envie os 11 dígitos; os dígitos verificadores são conferidos.');
  return d;
}

/** Telefone como a agenda grava: (15) 99123-4567. */
export function telefoneFormatado(d: string): string {
  return d.length === 11 ? `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}` : `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
}

export function cpfFormatado(d: string): string {
  return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
}

/** CPF parcial na resposta: a IA só precisa confirmar, não copiar o documento. */
export function cpfMascarado(cpf: string | null): string | null {
  const d = cpf ? limparCPF(cpf) : '';
  return d.length === 11 ? `***.${d.slice(3, 6)}.***-${d.slice(9)}` : null;
}

/** O telefone guardado (em qualquer formato) é o mesmo que o informado? */
export function mesmoTelefone(guardado: string | null, informado: string): boolean {
  if (!guardado) return false;
  const g = normalizarTelefone(guardado);
  if (!g || !informado) return false;
  // Aceita o celular gravado sem o 9 (formato antigo) comparando os 8 últimos dígitos e o DDD.
  return g === informado || (g.slice(0, 2) === informado.slice(0, 2) && g.slice(-8) === informado.slice(-8));
}

/** Padrão do ILIKE para achar o telefone gravado com ou sem máscara (últimos 8 dígitos). */
export function padraoTelefone(d: string): string {
  return `%${d.slice(-8).split('').join('%')}%`;
}

// ---------------------------------------------------------------- tradução de campos

export const STATUS_PARA_API: Record<string, string> = {
  AGENDADO: 'scheduled',
  CONFIRMADO: 'confirmed',
  ATENDIDO: 'completed',
  FALTOU: 'no_show',
  DESMARCADO: 'canceled',
};

export const STATUS_DA_API: Record<string, string> = {
  scheduled: 'AGENDADO',
  confirmed: 'CONFIRMADO',
  completed: 'ATENDIDO',
  no_show: 'FALTOU',
  canceled: 'DESMARCADO',
};

export const STATUS_ACEITOS = [...Object.keys(STATUS_DA_API), 'rescheduled'] as const;

export interface PacienteBanco {
  id: string;
  nome: string;
  cpf: string | null;
  telefone: string | null;
  email: string | null;
  data_nascimento: string | null;
  arquivado_em?: string | null;
}

export function pacienteParaApi(p: PacienteBanco) {
  return {
    id: p.id,
    name: p.nome,
    phone: p.telefone ? normalizarTelefone(p.telefone) || null : null,
    email: p.email || null,
    birth_date: p.data_nascimento || null,
    cpf_masked: cpfMascarado(p.cpf),
    archived: Boolean(p.arquivado_em),
  };
}

export interface ProfissionalBanco {
  id: string;
  nome: string;
  nome_completo: string | null;
  especialidade: string | null;
}

export interface AgendamentoBanco {
  id: string;
  paciente_id: string | null;
  paciente_nome: string | null;
  prestador: string | null;
  data: string | null;
  hora_inicio: string | null;
  duracao_min: number | null;
  status: string | null;
  procedimento: string | null;
  unidade: string | null;
  observacoes: string | null;
  remarcado_de?: string | null;
}

export function agendamentoParaApi(a: AgendamentoBanco, profPorNome: Map<string, string>) {
  return {
    id: a.id,
    patient_id: a.paciente_id,
    patient_name: a.paciente_nome,
    professional_id: a.prestador ? profPorNome.get(a.prestador) ?? null : null,
    professional_name: a.prestador,
    date: a.data,
    start_time: a.hora_inicio ? a.hora_inicio.slice(0, 5) : null,
    duration_minutes: a.duracao_min ?? 30,
    status: STATUS_PARA_API[a.status ?? 'AGENDADO'] ?? (a.status ?? 'scheduled').toLowerCase(),
    procedure: a.procedimento,
    unit: a.unidade,
    notes: a.observacoes,
    rescheduled_from: a.remarcado_de ?? null,
  };
}

// ---------------------------------------------------------------- horários livres

export interface Intervalo {
  inicio: string; // HH:MM
  fim: string; // HH:MM
}

/** Grade padrão da agenda (08:00 até 19:30), usada quando o profissional não tem horários. */
export const EXPEDIENTE_PADRAO: Intervalo[] = [
  { inicio: HORARIOS_GRADE[0], fim: minutosParaHora(horaParaMinutos(HORARIOS_GRADE[HORARIOS_GRADE.length - 1]) + 30) },
];

export interface Ocupado {
  hora_inicio: string;
  duracao_min: number | null;
}

/**
 * Horários de início livres no dia: cabem inteiros num intervalo de atendimento, não se
 * sobrepõem a nenhuma consulta e (se `aPartirDe` vier) não estão no passado.
 */
export function horariosLivres(opts: {
  expediente: Intervalo[];
  ocupados: Ocupado[];
  duracao: number;
  passo?: number;
  aPartirDe?: string | null;
}): string[] {
  const passo = opts.passo ?? 30;
  const minimo = opts.aPartirDe ? horaParaMinutos(opts.aPartirDe) : -1;
  const ocup = opts.ocupados.map((o) => {
    const ini = horaParaMinutos(o.hora_inicio.slice(0, 5));
    return [ini, ini + (o.duracao_min ?? 30)] as const;
  });
  const livres = new Set<number>();
  for (const iv of opts.expediente) {
    const ini = horaParaMinutos(iv.inicio);
    const fim = horaParaMinutos(iv.fim);
    for (let t = ini; t + opts.duracao <= fim; t += passo) {
      if (t < minimo) continue;
      const choca = ocup.some(([a, b]) => a < t + opts.duracao && b > t);
      if (!choca) livres.add(t);
    }
  }
  return [...livres].sort((a, b) => a - b).map(minutosParaHora);
}

/** O intervalo [inicio, inicio+duracao) cabe inteiro no expediente? */
export function dentroDoExpediente(expediente: Intervalo[], inicio: string, duracao: number): boolean {
  const t = horaParaMinutos(inicio);
  return expediente.some((iv) => t >= horaParaMinutos(iv.inicio) && t + duracao <= horaParaMinutos(iv.fim));
}

/** Dia da semana (0 = domingo) de uma data AAAA-MM-DD. */
export function diaDaSemana(data: string): number {
  return new Date(`${data}T12:00:00Z`).getUTCDay();
}

/** Hora atual no fuso da clínica, HH:MM. */
export function agoraSaoPaulo(agora = new Date()): string {
  return new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit', hour12: false }).format(agora);
}

// ---------------------------------------------------------------- webhooks

/** Confere a assinatura de um webhook do SorriGo (para quem recebe; também usada nos testes). */
export function assinaturaWebhook(segredo: string, timestamp: string, corpo: string): string {
  return 'sha256=' + createHmac('sha256', segredo).update(`${timestamp}.${corpo}`).digest('hex');
}

export function gerarSegredoWebhook(): string {
  return 'whsec_' + randomBytes(24).toString('base64url');
}

/** URL de webhook aceita: https, sem credenciais, sem endereço interno óbvio. */
export function urlWebhookValida(url: string): boolean {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  if (u.protocol !== 'https:' || u.username || u.password || url.length > 500) return false;
  const h = u.hostname.toLowerCase();
  if (h === 'localhost' || h.endsWith('.local') || h.endsWith('.internal') || !h.includes('.')) return false;
  if (/^(\d{1,3}\.){3}\d{1,3}$/.test(h)) {
    const [a, b] = h.split('.').map(Number);
    if (a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)) {
      return false;
    }
  }
  if (h.startsWith('[')) return false; // IPv6 literal
  return true;
}
