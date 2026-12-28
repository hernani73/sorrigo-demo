// Cenas animadas do tutorial: telas de demonstração com dados FICTÍCIOS.
// Nada aqui lê ou grava dados da clínica. Cada quadro mostra uma tela e, se tiver `alvo`,
// a seta vai até ele e toca; o quadro seguinte é o resultado.

import { ITENS_MENU } from '@/components/layout/navegacao';

export type Peca =
  | { tipo: 'botao'; id: string; texto: string; claro?: boolean }
  | { tipo: 'campo'; rotulo: string; valor: string; id?: string }
  | { tipo: 'item'; texto: string; detalhe?: string; selo?: string; id?: string; acao?: { id: string; texto: string } }
  | { tipo: 'abas'; abas: { id: string; texto: string }[]; ativa: string }
  | { tipo: 'total'; rotulo: string; valor: string }
  | { tipo: 'aviso'; texto: string };

export interface Tela {
  pagina: string;
  pecas: Peca[];
  menu?: 'lateral' | 'novo' | 'conta';
}

export interface Quadro {
  tela: Tela;
  legenda: string;
  alvo?: string;
}

/** Os mesmos links do menu do sistema, na mesma ordem. */
export const ITENS_MENU_DEMO = ITENS_MENU.map((i) => i.rotulo);

export type Aparelho = 'celular' | 'computador';

/** No computador se clica (e o menu abre ao passar o mouse); no celular se toca. */
export function textoDoAparelho(texto: string, aparelho: Aparelho): string {
  if (aparelho === 'celular') return texto;
  return texto
    .replace('Abra o menu', 'Passe o mouse no menu à esquerda')
    .replace(/Toque/g, 'Clique')
    .replace(/toque/g, 'clique')
    .replace('Novo (+)', '+ Novo');
}
export const ITENS_NOVO_DEMO = ['Novo agendamento', 'Novo paciente'];
export const ITENS_CONTA_DEMO = ['Tutorial', 'Assinatura e plano'];

/** Identificadores que a seta consegue alcançar numa tela. */
export function alvosDaTela(t: Tela): string[] {
  if (t.menu === 'lateral') return ITENS_MENU_DEMO;
  if (t.menu === 'novo') return ITENS_NOVO_DEMO;
  if (t.menu === 'conta') return ITENS_CONTA_DEMO;
  const ids = ['menu', 'novo', 'conta'];
  for (const p of t.pecas) {
    if (p.tipo === 'botao') ids.push(p.id);
    if ((p.tipo === 'campo' || p.tipo === 'item') && p.id) ids.push(p.id);
    if (p.tipo === 'item' && p.acao) ids.push(p.acao.id);
    if (p.tipo === 'abas') ids.push(...p.abas.map((a) => a.id));
  }
  return ids;
}

const hoje: Tela = { pagina: 'Agenda', pecas: [{ tipo: 'item', texto: '09:00 · João Teste', detalhe: 'Avaliação', selo: 'Confirmado' }] };

/** Abrir uma tela pelo menu ☰. */
function peloMenu(destino: string, partida: Tela = hoje): Quadro[] {
  return [
    { tela: partida, alvo: 'menu', legenda: 'Abra o menu' },
    { tela: { ...partida, menu: 'lateral' }, alvo: destino, legenda: `Toque em ${destino}` },
  ];
}

const paciente = (selo?: string): Peca => ({ tipo: 'item', id: 'maria', texto: 'Maria Exemplo', detalhe: '(15) 90000-0000', selo });

const consulta = (selo: string, comZap: boolean): Peca => ({
  tipo: 'item',
  texto: '10:00 · Maria Exemplo',
  detalhe: 'Limpeza',
  selo,
  acao: comZap ? { id: 'zap', texto: 'WhatsApp' } : undefined,
});

const fichaAbas = (ativa: string): Peca => ({
  tipo: 'abas',
  ativa,
  abas: [
    { id: 'tratamento', texto: 'Tratamento' },
    { id: 'orcamentos', texto: 'Orçamentos' },
  ],
});

const caixa = (entradas: string, pecas: Peca[]): Tela => ({
  pagina: 'Financeiro',
  pecas: [{ tipo: 'total', rotulo: 'Entradas (recebido)', valor: entradas }, ...pecas],
});

export type NomeCena =
  | 'inicio' | 'cadastros' | 'precos' | 'paciente' | 'agenda'
  | 'orcamento' | 'retornos' | 'crm' | 'financeiro' | 'ajuda';

export const CENAS: Record<NomeCena, Quadro[]> = {
  inicio: [
    { tela: hoje, alvo: 'conta', legenda: 'Toque nas suas iniciais' },
    { tela: { ...hoje, menu: 'conta' }, alvo: 'Tutorial', legenda: 'É aqui que você revê este tutorial' },
    { tela: hoje, legenda: 'Pronto para começar' },
  ],
  cadastros: [
    ...peloMenu('Cadastros'),
    {
      tela: { pagina: 'Cadastros', pecas: [{ tipo: 'abas', ativa: 'clinica', abas: [{ id: 'clinica', texto: 'Clínica' }, { id: 'equipe', texto: 'Equipe e acessos' }] }, { tipo: 'campo', rotulo: 'Nome da clínica', valor: 'Clínica Exemplo' }, { tipo: 'campo', rotulo: 'Endereço', valor: 'Rua das Flores, 100' }] },
      alvo: 'equipe',
      legenda: 'Depois abra Equipe e acessos',
    },
    {
      tela: { pagina: 'Cadastros', pecas: [{ tipo: 'abas', ativa: 'equipe', abas: [{ id: 'clinica', texto: 'Clínica' }, { id: 'equipe', texto: 'Equipe e acessos' }] }, { tipo: 'item', texto: 'Dra. Ana Modelo', detalhe: 'Dentista' }, { tipo: 'item', texto: 'Paula Modelo', detalhe: 'Recepção' }] },
      legenda: 'Cada pessoa com o próprio acesso',
    },
  ],
  precos: [
    ...peloMenu('Tabela de preços'),
    { tela: { pagina: 'Tabela de preços', pecas: [{ tipo: 'item', texto: 'Limpeza', detalhe: 'R$ 150,00', acao: { id: 'editar', texto: 'Editar' } }, { tipo: 'item', texto: 'Restauração', detalhe: 'R$ 220,00' }] }, alvo: 'editar', legenda: 'Ajuste um valor' },
    { tela: { pagina: 'Tabela de preços', pecas: [{ tipo: 'campo', rotulo: 'Limpeza — valor (R$)', valor: '180,00' }, { tipo: 'botao', id: 'salvar', texto: 'Salvar' }] }, alvo: 'salvar', legenda: 'Salve' },
    { tela: { pagina: 'Tabela de preços', pecas: [{ tipo: 'item', texto: 'Limpeza', detalhe: 'R$ 180,00', selo: 'Salvo' }, { tipo: 'item', texto: 'Restauração', detalhe: 'R$ 220,00' }] }, legenda: 'Valor atualizado' },
  ],
  paciente: [
    { tela: { pagina: 'Pacientes', pecas: [] }, alvo: 'novo', legenda: 'Toque em Novo (+)' },
    { tela: { pagina: 'Pacientes', pecas: [], menu: 'novo' }, alvo: 'Novo paciente', legenda: 'Escolha Novo paciente' },
    { tela: { pagina: 'Cadastrar Novo Paciente', pecas: [{ tipo: 'campo', rotulo: 'Nome', valor: 'Maria Exemplo' }, { tipo: 'campo', rotulo: 'Telefone', valor: '(15) 90000-0000' }, { tipo: 'botao', id: 'salvar', texto: 'Salvar Ficha' }] }, alvo: 'salvar', legenda: 'Preencha e salve' },
    { tela: { pagina: 'Pacientes', pecas: [paciente('Novo')] }, legenda: 'A paciente já aparece na lista' },
  ],
  agenda: [
    { tela: { pagina: 'Agenda', pecas: [] }, alvo: 'novo', legenda: 'Toque em Novo (+)' },
    { tela: { pagina: 'Agenda', pecas: [], menu: 'novo' }, alvo: 'Novo agendamento', legenda: 'Escolha Novo agendamento' },
    { tela: { pagina: 'Agendar Paciente', pecas: [{ tipo: 'campo', rotulo: 'Paciente', valor: 'Maria Exemplo' }, { tipo: 'campo', rotulo: 'Horário', valor: '10:00' }, { tipo: 'botao', id: 'salvar', texto: 'Confirmar Agendamento' }] }, alvo: 'salvar', legenda: 'Confirme o agendamento' },
    { tela: { pagina: 'Agenda', pecas: [consulta('Sem lembrete', true)] }, alvo: 'zap', legenda: 'Envie o lembrete pelo WhatsApp' },
    { tela: { pagina: 'Agenda', pecas: [consulta('Confirmado', false), { tipo: 'aviso', texto: 'A paciente confirmou pelo link' }] }, legenda: 'A situação muda na agenda' },
  ],
  orcamento: [
    { tela: { pagina: 'Pacientes', pecas: [paciente()] }, alvo: 'maria', legenda: 'Abra o paciente' },
    { tela: { pagina: 'Maria Exemplo', pecas: [fichaAbas('tratamento')] }, alvo: 'orcamentos', legenda: 'Toque em Orçamentos' },
    { tela: { pagina: 'Maria Exemplo', pecas: [fichaAbas('orcamentos'), { tipo: 'botao', id: 'criar', texto: 'Novo orçamento' }] }, alvo: 'criar', legenda: 'Crie o orçamento' },
    { tela: { pagina: 'Novo orçamento', pecas: [{ tipo: 'campo', rotulo: 'Procedimento', valor: 'Restauração — R$ 220,00' }, { tipo: 'campo', rotulo: 'Parcelas', valor: '2' }, { tipo: 'botao', id: 'salvar', texto: 'Salvar orçamento' }] }, alvo: 'salvar', legenda: 'Salve' },
    { tela: { pagina: 'Maria Exemplo', pecas: [fichaAbas('orcamentos'), { tipo: 'item', texto: 'Orçamento nº 1', detalhe: 'R$ 220,00', acao: { id: 'aprovar', texto: 'Aprovar' } }] }, alvo: 'aprovar', legenda: 'Quando o paciente aceitar, aprove' },
    { tela: { pagina: 'Maria Exemplo', pecas: [fichaAbas('orcamentos'), { tipo: 'item', texto: 'Orçamento nº 1', detalhe: 'R$ 220,00', selo: 'Aprovado' }] }, legenda: 'Orçamento aprovado' },
  ],
  retornos: [
    ...peloMenu('Retornos'),
    { tela: { pagina: 'Retornos', pecas: [{ tipo: 'aviso', texto: 'Atrasados' }, { tipo: 'item', texto: 'João Teste', detalhe: 'Revisão há 6 meses', selo: 'Atrasado' }, { tipo: 'aviso', texto: 'Próximos 30 dias' }, { tipo: 'item', texto: 'Maria Exemplo', detalhe: 'Limpeza' }] }, legenda: 'Veja quem precisa voltar' },
  ],
  crm: [
    ...peloMenu('CRM de vendas'),
    { tela: { pagina: 'CRM de vendas', pecas: [{ tipo: 'botao', id: 'parahoje', texto: 'Para hoje', claro: true }, { tipo: 'item', texto: 'Carlos Contato', detalhe: 'Quer saber sobre clareamento' }, { tipo: 'item', texto: 'Rita Contato', detalhe: 'Retornar na próxima semana' }] }, alvo: 'parahoje', legenda: 'Toque em Para hoje' },
    { tela: { pagina: 'CRM de vendas', pecas: [{ tipo: 'botao', id: 'parahoje', texto: 'Para hoje' }, { tipo: 'item', texto: 'Carlos Contato', detalhe: 'Quer saber sobre clareamento', selo: 'Hoje' }] }, legenda: 'Só o que precisa de ação hoje' },
  ],
  financeiro: [
    ...peloMenu('Financeiro'),
    { tela: caixa('R$ 0,00', [{ tipo: 'botao', id: 'receita', texto: 'Nova Receita' }]), alvo: 'receita', legenda: 'Toque em Nova Receita' },
    { tela: { pagina: 'Nova Receita', pecas: [{ tipo: 'campo', rotulo: 'Descrição', valor: 'Restauração — Maria Exemplo' }, { tipo: 'campo', rotulo: 'Valor', valor: 'R$ 220,00' }, { tipo: 'botao', id: 'salvar', texto: 'Salvar Lançamento' }] }, alvo: 'salvar', legenda: 'Salve o lançamento' },
    { tela: caixa('R$ 220,00', [{ tipo: 'item', texto: 'Restauração — Maria Exemplo', detalhe: 'R$ 220,00', selo: 'Pago' }]), legenda: 'O caixa é atualizado' },
  ],
  ajuda: [
    ...peloMenu('Ajuda'),
    { tela: { pagina: 'Ajuda', pecas: [{ tipo: 'item', id: 'pergunta', texto: '▶ Como marco uma consulta?' }, { tipo: 'item', texto: '▶ Esqueci a senha. E agora?' }] }, alvo: 'pergunta', legenda: 'Toque numa dúvida' },
    { tela: { pagina: 'Ajuda', pecas: [{ tipo: 'item', texto: '▼ Como marco uma consulta?', detalhe: 'Novo → Novo agendamento.' }, { tipo: 'item', texto: '▶ Esqueci a senha. E agora?' }] }, legenda: 'A resposta aparece na hora' },
  ],
};
