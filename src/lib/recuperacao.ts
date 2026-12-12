// Quem vale a pena chamar de volta, a partir do que já está registrado (sem acesso ao banco).
import { diasAte, primeiroNome } from './retornos';

export interface DadosRecuperacao {
  /** Procedimentos ainda a realizar. */
  planejados: { paciente_id: string; valor: number | null }[];
  agendamentos: { paciente_id: string; data: string; status: string }[];
  /** Orçamentos enviados e sem resposta. */
  orcamentos: { paciente_id: string; total: number; enviado_em: string }[];
}

export interface Oportunidade {
  paciente_id: string;
  motivo: 'tratamento' | 'falta' | 'orcamento';
  valor: number;
  /** Quantidade de procedimentos ou orçamentos. */
  quantidade: number;
  /** Data da falta ou do envio do orçamento. */
  desde?: string;
}

export const DIAS_FALTA = 60;
export const DIAS_ORCAMENTO_PARADO = 7;

export function montarRecuperacao(dados: DadosRecuperacao, hoje: string): Oportunidade[] {
  const comConsulta = new Set<string>();
  const ultimoAtendimento = new Map<string, string>();
  const ultimaFalta = new Map<string, string>();

  for (const a of dados.agendamentos) {
    if ((a.status === 'AGENDADO' || a.status === 'CONFIRMADO') && a.data >= hoje) comConsulta.add(a.paciente_id);
    if (a.status === 'ATENDIDO' && a.data > (ultimoAtendimento.get(a.paciente_id) ?? '')) {
      ultimoAtendimento.set(a.paciente_id, a.data);
    }
    const faltou = a.status === 'FALTOU' || a.status === 'DESMARCADO';
    if (faltou && diasAte(a.data, hoje) >= -DIAS_FALTA && a.data > (ultimaFalta.get(a.paciente_id) ?? '')) {
      ultimaFalta.set(a.paciente_id, a.data);
    }
  }

  const faltas: Oportunidade[] = [...ultimaFalta]
    .filter(([id, data]) => !comConsulta.has(id) && (ultimoAtendimento.get(id) ?? '') <= data)
    .map(([paciente_id, desde]) => ({ paciente_id, motivo: 'falta', valor: 0, quantidade: 1, desde }) as const)
    .sort((a, b) => b.desde.localeCompare(a.desde));

  const somar = (mapa: Map<string, Oportunidade>, base: Oportunidade) => {
    const atual = mapa.get(base.paciente_id);
    if (!atual) mapa.set(base.paciente_id, base);
    else {
      atual.valor += base.valor;
      atual.quantidade += 1;
      if (base.desde && base.desde < (atual.desde ?? base.desde)) atual.desde = base.desde;
    }
  };

  const tratamentos = new Map<string, Oportunidade>();
  for (const p of dados.planejados) {
    if (comConsulta.has(p.paciente_id)) continue;
    somar(tratamentos, { paciente_id: p.paciente_id, motivo: 'tratamento', valor: Number(p.valor || 0), quantidade: 1 });
  }

  const orcamentos = new Map<string, Oportunidade>();
  for (const o of dados.orcamentos) {
    const enviado = o.enviado_em.slice(0, 10);
    if (diasAte(enviado, hoje) > -DIAS_ORCAMENTO_PARADO) continue;
    somar(orcamentos, { paciente_id: o.paciente_id, motivo: 'orcamento', valor: Number(o.total || 0), quantidade: 1, desde: enviado });
  }

  const porValor = (a: Oportunidade, b: Oportunidade) => b.valor - a.valor;
  return [...faltas, ...[...orcamentos.values()].sort(porValor), ...[...tratamentos.values()].sort(porValor)];
}

export function mensagemRecuperacao(motivo: Oportunidade['motivo'], nome: string, nomeClinica: string): string {
  const assunto = {
    falta: 'Sentimos a sua falta na consulta. Quer escolher um novo horário?',
    orcamento: 'Ficou alguma dúvida sobre o seu orçamento? Podemos conversar sobre as opções.',
    tratamento: 'O seu tratamento ainda tem etapas a fazer. Podemos reservar um horário para continuar?',
  }[motivo];
  return `Olá ${primeiroNome(nome)}! Aqui é da ${nomeClinica} 😊 ${assunto}`;
}
