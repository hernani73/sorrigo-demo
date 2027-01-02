// Fila de mensagens de WhatsApp da agenda (lembretes e pedidos de avaliação) e link de avaliação do Google.
import { formatarTelefoneWhatsApp, type Agendamento } from '@/lib/agenda';

type Candidato = Pick<Agendamento, 'status' | 'hora_inicio' | 'lembrete_enviado_em' | 'avaliacao_pedida_em'> & {
  pacientes?: { telefone?: string | null } | null;
};

const temTelefone = (ag: Pick<Candidato, 'pacientes'>) => !!formatarTelefoneWhatsApp(ag.pacientes?.telefone ?? '');
const porHora = <T extends { hora_inicio: string }>(a: T, b: T) => a.hora_inicio.localeCompare(b.hora_inicio);

export interface FilaDoDia<T> {
  /** Quem ainda vai receber (e quem já recebeu), em ordem de horário. */
  itens: T[];
  enviados: number;
  /** Sem telefone cadastrado: a equipe precisa ligar ou completar o cadastro. */
  semTelefone: T[];
}

function montar<T extends Candidato>(lista: T[], jaEnviado: (ag: T) => boolean): FilaDoDia<T> {
  const ordenada = [...lista].sort(porHora);
  const itens = ordenada.filter(temTelefone);
  return {
    itens,
    enviados: itens.filter(jaEnviado).length,
    semTelefone: ordenada.filter((ag) => !temTelefone(ag)),
  };
}

/** Lembretes: só agendamentos ainda sem confirmação (quem já confirmou não precisa de lembrete). */
export function filaDeLembretes<T extends Candidato>(agendamentos: T[]): FilaDoDia<T> {
  return montar(
    agendamentos.filter((ag) => ag.status === 'AGENDADO'),
    (ag) => !!ag.lembrete_enviado_em
  );
}

/** Avaliações: quem foi atendido. */
export function filaDeAvaliacoes<T extends Candidato>(agendamentos: T[]): FilaDoDia<T> {
  return montar(
    agendamentos.filter((ag) => ag.status === 'ATENDIDO'),
    (ag) => !!ag.avaliacao_pedida_em
  );
}

const HOSTS_GOOGLE = ['g.page', 'g.co', 'goo.gl', 'maps.app.goo.gl', 'google.com', 'google.com.br'];

/**
 * Link de avaliação do Google aceito: https e domínio do Google (g.page/r/..., search.google.com/local/writereview,
 * maps.app.goo.gl/...). Devolve o endereço normalizado ou null.
 */
export function normalizarLinkGoogle(valor: string): string | null {
  const texto = valor.trim();
  if (!texto || texto.length > 500) return null;
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(texto) ? texto : `https://${texto}`);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:') return null;
  const host = url.hostname.toLowerCase();
  const ok = HOSTS_GOOGLE.some((h) => host === h || host.endsWith(`.${h}`));
  return ok && url.pathname.length > 1 ? url.toString() : null;
}
