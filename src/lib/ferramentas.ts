// Aba "Ferramentas" e "Sistema" do painel do desenvolvedor: atalhos para os serviços que
// sustentam o SorriGo e quais deles estão configurados no servidor. Só nomes de variáveis
// e "configurado ou não" saem daqui: nenhum valor de chave.

type Ambiente = Record<string, string | undefined>;

export interface Atalho {
  rotulo: string;
  url: string;
}
export interface GrupoAtalhos {
  titulo: string;
  nota?: string;
  atalhos: Atalho[];
}
export interface Servico {
  nome: string;
  para: string;
  configurado: boolean;
  faltando: string[];
}

const VERCEL_PADRAO = 'eu-73b2/hgsdental';
const GITHUB_PADRAO = 'hernani73/hgsdental';

/** Código do projeto no Supabase, tirado do endereço https://<código>.supabase.co */
export function refSupabase(url: string | undefined): string | null {
  return url?.match(/^https:\/\/([a-z0-9]+)\.supabase\.co\b/)?.[1] ?? null;
}

export function atalhos(env: Ambiente): GrupoAtalhos[] {
  const ref = refSupabase(env.NEXT_PUBLIC_SUPABASE_URL);
  const supabase = ref ? `https://supabase.com/dashboard/project/${ref}` : 'https://supabase.com/dashboard/projects';
  const vercel = `https://vercel.com/${VERCEL_PADRAO}`;
  const equipeVercel = VERCEL_PADRAO.split('/')[0];
  const github = `https://github.com/${GITHUB_PADRAO}`;
  const painel = (rotulo: string, caminho: string): Atalho => ({ rotulo, url: ref ? `${supabase}${caminho}` : supabase });

  return [
    {
      titulo: 'Supabase (banco de dados)',
      nota: 'Entre no Supabase com a conta do GitHub.',
      atalhos: [
        painel('Visão geral', ''),
        painel('Tabelas', '/editor'),
        painel('Editor SQL', '/sql/new'),
        painel('Usuários e senhas', '/auth/users'),
        painel('Arquivos', '/storage/buckets'),
        painel('Registros de erro', '/logs/explorer'),
      ],
    },
    {
      titulo: 'Vercel (hospedagem)',
      atalhos: [
        { rotulo: 'Visão geral', url: vercel },
        { rotulo: 'Publicações', url: `${vercel}/deployments` },
        { rotulo: 'Registros de erro', url: `${vercel}/logs` },
        { rotulo: 'Variáveis de ambiente', url: `${vercel}/settings/environment-variables` },
        { rotulo: 'Domínios', url: `${vercel}/settings/domains` },
        { rotulo: 'Uso e limites', url: `https://vercel.com/${equipeVercel}/~/usage` },
      ],
    },
    {
      titulo: 'Código (GitHub)',
      atalhos: [
        { rotulo: 'Repositório', url: github },
        { rotulo: 'Pedidos de mudança', url: `${github}/pulls` },
        { rotulo: 'Testes automáticos', url: `${github}/actions` },
      ],
    },
    {
      titulo: 'Cobrança, e-mail e site',
      atalhos: [
        { rotulo: 'Mercado Pago: assinaturas', url: 'https://www.mercadopago.com.br/subscriptions' },
        { rotulo: 'Mercado Pago: integração', url: 'https://www.mercadopago.com.br/developers/panel/app' },
        { rotulo: 'Resend: e-mails enviados', url: 'https://resend.com/emails' },
        { rotulo: 'Página de vendas', url: 'https://hernanisouza.com.br/sorrigo/' },
        { rotulo: 'Demonstração', url: 'https://sorrigodemo.vercel.app/login' },
      ],
    },
  ];
}

const SERVICOS: { nome: string; para: string; variaveis: string[] }[] = [
  { nome: 'Banco de dados', para: 'todo o sistema', variaveis: ['NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_ANON_KEY', 'SUPABASE_SERVICE_ROLE_KEY'] },
  { nome: 'E-mail (Resend)', para: 'lembretes, orçamentos e avisos', variaveis: ['RESEND_API_KEY'] },
  { nome: 'Rotinas diárias', para: 'resumo da agenda e lembretes', variaveis: ['CRON_SECRET'] },
  { nome: 'Assinaturas (Mercado Pago)', para: 'cobrança dos planos', variaveis: ['MERCADOPAGO_ACCESS_TOKEN', 'MERCADOPAGO_WEBHOOK_SECRET'] },
  { nome: 'Boletos (Mercado Pago)', para: 'boletos aos pacientes', variaveis: ['MERCADOPAGO_BOLETO_TOKEN'] },
  { nome: 'Prescrição (Memed)', para: 'receitas digitais', variaveis: ['MEMED_API_KEY', 'MEMED_SECRET_KEY'] },
  { nome: 'Fichas do site', para: 'cadastro vindo do site', variaveis: ['SITE_WEBHOOK_SECRET'] },
];

export function servicos(env: Ambiente): Servico[] {
  return SERVICOS.map(({ nome, para, variaveis }) => {
    const faltando = variaveis.filter((v) => !env[v]?.trim());
    return { nome, para, configurado: faltando.length === 0, faltando };
  });
}

/** CSV para planilha (separador ";", como o Excel em português espera). */
export function paraCsv(linhas: string[][]): string {
  const celula = (v: string) => {
    // Texto que começa com = + - @ viraria fórmula ao abrir a planilha.
    const seguro = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
    return `"${seguro.replace(/"/g, '""')}"`;
  };
  return '﻿' + linhas.map((l) => l.map(celula).join(';')).join('\r\n');
}
