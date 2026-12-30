# SorriGo — gerenciador da clínica

[![CI](https://github.com/hernani73/sorrigo-demo/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/hernani73/sorrigo-demo/actions/workflows/ci.yml?query=branch%3Amain)

Sistema de gestão odontológica: painel, pacientes, prontuário com odontograma,
anamnese, orçamentos, agenda com confirmação pelo paciente, exames, financeiro,
comissões, estoque, cadastros e tabela de preços. Feito em Next.js 16 (App Router) +
Supabase (banco, login e arquivos), publicado na Vercel.

Criado por [Hernani Godinho de Souza](https://hernanisouza.com.br), cirurgião-dentista
e desenvolvedor, e usado todos os dias no próprio consultório. Este repositório é a
**versão de demonstração**: o código é o mesmo do sistema em produção, rodando num
banco separado com **dados 100% fictícios**.

**▶ Demo: [sorrigodemo.vercel.app](https://sorrigodemo.vercel.app)** — abre direto no sistema, sem login.

## Demonstração

Com `NEXT_PUBLIC_DEMO=true`, o sistema mostra o selo "Demonstração · dados fictícios",
entra sozinho com o usuário de demonstração (sem pedir login) e **não contata ninguém**: e-mails não saem
(`src/lib/enviar-email.ts`) e os links de WhatsApp abrem sem destinatário
(`src/lib/demo.ts`).

Para montar a sua:

1. Crie um projeto **novo** no Supabase (nunca use o banco de uma clínica real).
2. Em **Authentication → Users → Add user**, crie o usuário de demonstração
   (e-mail e senha, com "Auto Confirm User" marcado).
3. No **SQL Editor**, cole e rode [`supabase/demo/setup-demo.sql`](supabase/demo/setup-demo.sql).
   Ele cria as tabelas, as regras de acesso (o usuário do passo 2 vira admin) e os
   dados fictícios: 30 pacientes, agenda de três semanas, odontogramas, orçamentos,
   financeiro de três meses, estoque e funil do CRM. As datas são relativas a hoje.
4. Publique na Vercel com as variáveis `NEXT_PUBLIC_SUPABASE_URL`,
   `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`,
   `NEXT_PUBLIC_DEMO=true`, `NEXT_PUBLIC_DEMO_EMAIL` e `NEXT_PUBLIC_DEMO_SENHA`.

Quem já tinha a demonstração antes das várias clínicas roda **uma vez** o
[`supabase/demo/atualizar-demo.sql`](supabase/demo/atualizar-demo.sql), que atualiza as
tabelas e **recria os dados fictícios**.

Para restaurar os dados a qualquer momento: `SELECT public.demo_popular();` no SQL
Editor. Para a demonstração amanhecer sempre com a agenda do dia, rode **uma vez**
[`supabase/demo/agendar-restauracao.sql`](supabase/demo/agendar-restauracao.sql).
`setup-demo.sql` é gerado por `supabase/demo/montar-sql.sh` a partir de
`00_base.sql`, das migrations e de `90_dados_demo.sql`.

## Rodando na sua máquina

1. `npm install`
2. Copie `.env.example` para `.env.local` e preencha (veja abaixo).
3. `npm run dev` e abra <http://localhost:3000>.

Antes de enviar mudanças: `npm run lint`, `npm run typecheck`, `npm test` e `npm run build`.

## Testes e CI

Testes unitários com [Vitest](https://vitest.dev) ficam ao lado do código, em `src/lib/*.test.ts`:

| Arquivo | O que garante |
| --- | --- |
| `cpf.test.ts` | Validação de CPF (dígitos verificadores, sequências repetidas) e máscaras de CPF e telefone |
| `agenda.test.ts` | Conversão de horários da grade, texto dos lembretes e da avaliação, número do WhatsApp |
| `prontuario.test.ts` | Idade em anos e meses, dentes válidos na notação FDI, datas de procedimentos importados |
| `gestao.test.ts` | Parcelas do orçamento, alertas clínicos da anamnese e validade de 12 meses |
| `equipe.test.ts` | Proteção das rotas `/api`: sem token → 401, quem não é da equipe → 403 |
| `relatorios.test.ts` | Datas dos relatórios no fuso de São Paulo |

```bash
npm test            # roda uma vez
npm run test:watch  # roda de novo a cada alteração
```

Os testes rodam no fuso `America/Sao_Paulo` e não acessam o Supabase. O GitHub Actions
(`.github/workflows/ci.yml`) roda lint, tipos, testes e build em cada push na `main` e em
cada pull request.

## Variáveis de ambiente

Todas estão descritas em [`.env.example`](.env.example). As que começam com
`NEXT_PUBLIC_` vão para o navegador; as demais ficam só no servidor.
`SUPABASE_SERVICE_ROLE_KEY` passa por cima das regras de acesso do banco — use
apenas nas rotas de `src/app/api` (através de `src/lib/supabase-servidor.ts`).

## Estrutura

| Pasta | O que tem |
| --- | --- |
| `src/app` | Telas (painel, agenda, pacientes, prontuário, exames, financeiro, comissões, estoque, cadastros, tabela de preços, login) |
| `src/app/confirmar`, `src/app/orcamento` | Páginas abertas ao paciente (sem login), acessadas por link com token |
| `src/app/api` | Rotas do servidor: excluir paciente, webhook das fichas do site, e-mails da agenda, lembretes, envio de orçamento, rotas públicas (`api/publico`) |
| `src/components` | Componentes de tela (odontograma, agenda, prontuário, layout) |
| `src/lib` | Regras e utilitários (CPF, agenda, procedimentos, links de arquivos privados) |
| `supabase/migrations` | SQL para rodar no SQL Editor do Supabase, em ordem de nome |
| `vendor` | Pacote `xlsx` (SheetJS) usado nas importações de planilha |

## Acesso e segurança

- Só usuários com papel `admin` ou `equipe` em `public.user_roles` usam o
  gerenciador. Pacientes com conta no site (mesmo banco) ficam de fora, tanto
  na tela (`ProtetorAcesso`) quanto no banco (regras de RLS).
- Fotos e exames ficam em buckets privados; a tela gera links temporários
  (`src/lib/arquivosPrivados.ts`).
- Rotas de API exigem o token da sessão da equipe, o `CRON_SECRET` (cron) ou o
  `SITE_WEBHOOK_SECRET` (webhook).

## Integrações

- **Fichas do site:** cada ficha salva em `public.profiles` dispara
  `/api/pacientes/importar-site`, que cria ou atualiza o paciente. O vínculo é
  pelo id da ficha (`pacientes.site_profile_id`), não pelo CPF.
- **Resumo diário:** cron da Vercel (`vercel.json`) às 23h UTC (20h em Brasília)
  envia um único e-mail por dia com a agenda do dia seguinte, só se houver
  marcação nesse dia. Alterações na agenda durante o dia não disparam e-mail.
- **Lembretes e confirmação:** cron às 12h UTC (9h em Brasília) envia ao paciente
  com e-mail cadastrado o lembrete da consulta de amanhã, com o link
  `/confirmar/<token>` para confirmar ou desmarcar. Na agenda, os botões WhatsApp
  e E-mail mandam o mesmo link na hora. A cor do selo mostra a situação (sem
  lembrete, aguardando, confirmado, desmarcou).
- **Orçamentos:** montados na aba Orçamentos do prontuário; o paciente recebe o
  link `/orcamento/<token>` (WhatsApp ou e-mail), onde vê, imprime e aprova.
- **Procedimentos:** catálogo padrão em `src/lib/procedimentos.ts` (206 itens em 15
  especialidades) mais os que a clínica cadastra na Tabela de Preços. Preços e
  prontuários se ligam pelo nome: não renomeie nem remova itens do catálogo padrão,
  só acrescente (o teste `procedimentos.test.ts` confere).
- **Comissões:** percentual do profissional (Cadastros) sobre o valor dos
  procedimentos que passaram a REALIZADO no mês (`realizado_em`, preenchido por
  trigger). Procedimentos sem profissional contam para o profissional padrão.

As páginas do paciente usam rotas do servidor com `service_role` e o token
aleatório do link; o navegador anônimo não tem acesso às tabelas.

## Migrations

Os arquivos de `supabase/migrations` são rodados manualmente no SQL Editor do
Supabase, em ordem. Cada um diz no cabeçalho se tem pré-requisitos.
