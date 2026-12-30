import {
  Truck,
  CalendarDays,
  LayoutDashboard,
  Users,
  Target,
  Wallet,
  ScanLine,
  Tag,
  Package,
  Percent,
  FileBarChart,
  Settings,
  UserPlus,
  CalendarPlus,
  RotateCw,
  CircleHelp,
  type LucideIcon,
  Plug,
} from 'lucide-react';
import { ProteseDentaria } from '@/components/icones/ProteseDentaria';
import { planoLibera, type Plano, type Recurso } from '@/lib/planos';

export interface ItemMenu {
  href: string;
  rotulo: string;
  descricao: string;
  icone: LucideIcon;
  /** Palavras extras para a busca global encontrar a tela. */
  sinonimos?: string;
  /** Recurso pago que esta tela exige (ver src/lib/planos.ts); ausente = todo plano acessa. */
  recurso?: Recurso;
}

export interface GrupoMenu {
  titulo: string;
  itens: ItemMenu[];
}

export const GRUPOS_MENU: GrupoMenu[] = [
  {
    titulo: 'Atendimento',
    itens: [
      { href: '/agenda', rotulo: 'Agenda', descricao: 'Horários do dia e da semana', icone: CalendarDays, sinonimos: 'consultas horarios marcar' },
      { href: '/pacientes', rotulo: 'Pacientes', descricao: 'Cadastro, prontuário e odontograma', icone: Users, sinonimos: 'prontuario ficha odontograma' },
      { href: '/retornos', rotulo: 'Retornos', descricao: 'Quem precisa voltar e ainda não marcou', icone: RotateCw, sinonimos: 'recall revisao profilaxia manutencao' },
      { href: '/protese', rotulo: 'Prótese', descricao: 'Trabalhos no laboratório', icone: ProteseDentaria, sinonimos: 'laboratorio coroa protetico envio' },
      { href: '/exames', rotulo: 'Imagens/iDoc', descricao: 'Radiografias, fotos e documentos', icone: ScanLine, sinonimos: 'raio x exames idoc fotos' },
    ],
  },
  {
    titulo: 'Comercial',
    itens: [
      { href: '/crm', rotulo: 'CRM de vendas', descricao: 'Funil de leads e negociações', icone: Target, sinonimos: 'leads funil vendas negociacao', recurso: 'crm' },
      { href: '/tabela-precos', rotulo: 'Tabela de preços', descricao: 'Procedimentos e valores', icone: Tag, sinonimos: 'precos procedimentos valores' },
    ],
  },
  {
    titulo: 'Gestão',
    itens: [
      { href: '/painel', rotulo: 'Painel', descricao: 'Indicadores da clínica', icone: LayoutDashboard, sinonimos: 'dashboard indicadores resumo' },
      { href: '/financeiro', rotulo: 'Financeiro', descricao: 'Receitas, despesas e recebimentos', icone: Wallet, sinonimos: 'caixa contas pagamentos', recurso: 'financeiro' },
      { href: '/comissoes', rotulo: 'Comissões', descricao: 'Repasse aos profissionais', icone: Percent, sinonimos: 'repasse dentistas', recurso: 'comissoes' },
      { href: '/estoque', rotulo: 'Estoque', descricao: 'Materiais e insumos', icone: Package, sinonimos: 'materiais produtos', recurso: 'estoque' },
      { href: '/fornecedores', rotulo: 'Fornecedores', descricao: 'Quem vende para o consultório', icone: Truck, sinonimos: 'compras pedido distribuidor depósito', recurso: 'estoque' },
      { href: '/relatorios', rotulo: 'Relatórios', descricao: 'Exportar em Excel e PDF', icone: FileBarChart, sinonimos: 'excel pdf exportar', recurso: 'relatorios' },
    ],
  },
  {
    titulo: 'Configurações',
    itens: [
      { href: '/cadastros', rotulo: 'Cadastros', descricao: 'Profissionais, convênios e anamnese', icone: Settings, sinonimos: 'profissionais convenios anamnese configuracoes' },
      { href: '/integracoes', rotulo: 'Robô de atendimento', descricao: 'Robô que marca consultas (OpenBot) e integrações', icone: Plug, sinonimos: 'robo robô integracoes integrações api openbot ia inteligencia artificial whatsapp bot n8n make webhook gemini mcp', recurso: 'api' },
      { href: '/ajuda', rotulo: 'Ajuda', descricao: 'Dúvidas comuns e contato', icone: CircleHelp, sinonimos: 'duvidas suporte contato critica comentario' },
    ],
  },
];

export const ITENS_MENU: ItemMenu[] = GRUPOS_MENU.flatMap((g) => g.itens);

function itemLiberado(item: ItemMenu, plano: Plano | null): boolean {
  return !item.recurso || planoLibera(plano, item.recurso);
}

/** Menu lateral filtrado pelo plano da clínica — esconde grupos que ficam sem itens. */
export function gruposMenuParaPlano(plano: Plano | null): GrupoMenu[] {
  return GRUPOS_MENU.map((g) => ({ ...g, itens: g.itens.filter((i) => itemLiberado(i, plano)) })).filter(
    (g) => g.itens.length > 0
  );
}

/** Mesma filtragem para a busca global e para a barra inferior do mobile. */
export function itensMenuParaPlano(plano: Plano | null): ItemMenu[] {
  return ITENS_MENU.filter((i) => itemLiberado(i, plano));
}

export interface AcaoRapida {
  href: string;
  rotulo: string;
  icone: LucideIcon;
  atalho: string;
  recurso?: Recurso;
}

/** Atalhos do botão "Novo" e da busca global (as telas abrem o cadastro com ?novo=1). */
export const ACOES_RAPIDAS: AcaoRapida[] = [
  { href: '/agenda?novo=1', rotulo: 'Novo agendamento', icone: CalendarPlus, atalho: 'A' },
  { href: '/pacientes?novo=1', rotulo: 'Novo paciente', icone: UserPlus, atalho: 'P' },
  { href: '/crm?novo=1', rotulo: 'Novo lead no CRM', icone: Target, atalho: 'L', recurso: 'crm' },
];

export function acoesRapidasParaPlano(plano: Plano | null): AcaoRapida[] {
  return ACOES_RAPIDAS.filter((a) => !a.recurso || planoLibera(plano, a.recurso));
}

export function itemAtivo(pathname: string | null, href: string): boolean {
  if (!pathname) return false;
  return pathname === href || pathname.startsWith(href + '/');
}

/** Título mostrado na barra superior para a rota atual. */
export function telaAtual(pathname: string | null): { item?: ItemMenu; grupo?: string } {
  for (const g of GRUPOS_MENU) {
    const item = g.itens.find((i) => itemAtivo(pathname, i.href));
    if (item) return { item, grupo: g.titulo };
  }
  return {};
}
