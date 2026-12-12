// Regras dos retornos programados e dos aniversariantes (sem acesso ao banco).
import { diasAte, somarMeses } from '@/lib/formatar';

export interface Retorno {
  id: string;
  paciente_id: string;
  previsto_para: string;
  motivo: string;
  status: 'PENDENTE' | 'CONCLUIDO' | 'DISPENSADO';
  contatado_em?: string | null;
}

export const MOTIVOS_RETORNO = [
  'Revisão e profilaxia',
  'Manutenção periodontal',
  'Manutenção ortodôntica',
  'Controle de implante',
  'Controle de clareamento',
  'Controle de endodontia',
];

export const PRAZOS_RETORNO_MESES = [1, 3, 6, 12];

export type GrupoRetorno = 'agendado' | 'atrasado' | 'proximo' | 'futuro';

// Reexportados: o resto do app e os testes importam daqui.
export { diasAte, somarMeses };

/** Quem já tem consulta marcada não precisa ser chamado, mesmo com o prazo vencido. */
export function grupoDoRetorno(previstoPara: string, hoje: string, temConsulta: boolean): GrupoRetorno {
  if (temConsulta) return 'agendado';
  const dias = diasAte(previstoPara, hoje);
  if (dias < 0) return 'atrasado';
  return dias <= 30 ? 'proximo' : 'futuro';
}

export function primeiroNome(nome: string): string {
  return nome.trim().split(/\s+/)[0] ?? '';
}

export function mensagemRetorno(nome: string, nomeClinica: string, motivo: string): string {
  return (
    `Olá ${primeiroNome(nome)}! Aqui é da ${nomeClinica} 😊 ` +
    `Está na época do seu retorno (${motivo.toLowerCase()}). ` +
    `Podemos reservar um horário para você?`
  );
}

export function mensagemAniversario(nome: string, nomeClinica: string): string {
  return (
    `Feliz aniversário, ${primeiroNome(nome)}! 🎉 ` +
    `Toda a equipe da ${nomeClinica} deseja um novo ciclo cheio de saúde e muitos sorrisos.`
  );
}

/** Aniversário em `hoje`. Quem nasceu em 29/02 comemora em 28/02 nos anos comuns. */
export function fazAniversario(nascimento: string | null | undefined, hoje: string): boolean {
  if (!nascimento) return false;
  const diaNascimento = nascimento.slice(5, 10);
  const diaHoje = hoje.slice(5, 10);
  if (diaNascimento === diaHoje) return true;
  const ano = Number(hoje.slice(0, 4));
  const bissexto = (ano % 4 === 0 && ano % 100 !== 0) || ano % 400 === 0;
  return !bissexto && diaNascimento === '02-29' && diaHoje === '02-28';
}
