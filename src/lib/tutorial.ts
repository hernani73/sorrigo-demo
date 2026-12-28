// Passos do tutorial de primeiro acesso (src/components/layout/Tutorial.tsx).
// Ao mudar o nome de um botão ou tela, atualize o texto aqui.
import { planoLibera, type Plano, type Recurso } from '@/lib/planos';
import type { NomeCena } from '@/lib/tutorialCenas';

export interface PassoTutorial {
  titulo: string;
  itens: string[];
  /** Demonstração animada deste passo (src/lib/tutorialCenas.ts). */
  cena: NomeCena;
  /** Tela que o passo ensina; vira o botão "Abrir esta tela". */
  href?: string;
  /** Passo só para planos que liberam este recurso. */
  recurso?: Recurso;
}

export const PASSOS_TUTORIAL: PassoTutorial[] = [
  {
    titulo: 'Boas-vindas ao SorriGo',
    cena: 'inicio',
    itens: [
      'Em poucos passos você aprende o dia a dia do sistema.',
      'Para rever, abra o menu da sua conta (suas iniciais) e toque em Tutorial.',
    ],
  },
  {
    titulo: '1. Prepare a clínica',
    cena: 'cadastros',
    href: '/cadastros',
    itens: [
      'Em Cadastros, confira os dados e o endereço na aba Clínica.',
      'Cadastre os Profissionais e os Convênios.',
      'O administrador cria o acesso de cada pessoa em Equipe e acessos: um login para cada uma.',
    ],
  },
  {
    titulo: '2. Tabela de preços',
    cena: 'precos',
    href: '/tabela-precos',
    itens: ['Confira os procedimentos e ajuste os valores antes do primeiro orçamento.'],
  },
  {
    titulo: '3. Pacientes',
    cena: 'paciente',
    href: '/pacientes',
    itens: [
      'Toque em Novo e depois em Novo paciente. Informe o telefone para usar o WhatsApp.',
      'Abra o paciente para ver tratamento, anamnese, orçamentos, imagens e documentos, conforme o seu perfil.',
    ],
  },
  {
    titulo: '4. Agenda',
    cena: 'agenda',
    href: '/agenda',
    itens: [
      'Toque em Novo e depois em Novo agendamento.',
      'No horário marcado, use o botão do WhatsApp para enviar o lembrete com link de confirmação.',
      'Atualize a situação: confirmado, atendido ou faltou.',
    ],
  },
  {
    titulo: '5. Orçamentos',
    cena: 'orcamento',
    href: '/pacientes',
    itens: [
      'Na ficha do paciente, abra Orçamentos e monte os itens, o desconto e as parcelas.',
      'Envie pelo WhatsApp e marque como aprovado ou recusado.',
    ],
  },
  {
    titulo: '6. Retornos',
    cena: 'retornos',
    href: '/retornos',
    itens: ['Veja quem precisa voltar e ainda não marcou, para chamar antes que o paciente suma.'],
  },
  {
    titulo: '7. CRM de vendas',
    cena: 'crm',
    href: '/crm',
    recurso: 'crm',
    itens: ['Registre quem procurou a clínica e ainda não é paciente.', 'Comece o dia pelo filtro Para hoje.'],
  },
  {
    titulo: '8. Financeiro',
    cena: 'financeiro',
    href: '/financeiro',
    recurso: 'financeiro',
    itens: ['Lance receitas e despesas e acompanhe o saldo e o que há a receber.'],
  },
  {
    titulo: 'Pronto!',
    cena: 'ajuda',
    itens: [
      'Use a busca (lupa) para achar um paciente ou uma tela.',
      'Ficou com dúvida? Abra Ajuda no menu.',
      'Saia do sistema em computadores de uso comum e não compartilhe sua senha nem o código do autenticador.',
    ],
  },
];

/** Passos do plano da clínica, com a numeração refeita depois do filtro. */
export function passosParaPlano(plano: Plano | null): PassoTutorial[] {
  let n = 0;
  return PASSOS_TUTORIAL.filter((p) => !p.recurso || planoLibera(plano, p.recurso)).map((p) =>
    /^\d+\. /.test(p.titulo) ? { ...p, titulo: p.titulo.replace(/^\d+/, String(++n)) } : p
  );
}
