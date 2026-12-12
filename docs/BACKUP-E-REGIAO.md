# Backup e região dos dados — o que o código faz e o que depende de decisão

Consultado em 11/12/2026 nas páginas do Supabase (preços e regras mudam; confira antes de contratar):
[Preços](https://supabase.com/pricing), [Backups](https://supabase.com/docs/guides/platform/backups),
[Regiões](https://supabase.com/docs/guides/platform/regions),
[Mudar a região de um projeto](https://supabase.com/docs/guides/troubleshooting/change-project-region-eWJo5Z).

## 1. Backup

### Situação hoje
- O plano gratuito do Supabase **não faz backup automático** do banco.
- O que existe: o backup por clínica no painel do desenvolvedor (ZIP com senha, dados + arquivos), feito à mão.
- Perder o banco = perder prontuários (incidente de disponibilidade, LGPD art. 46 e Res. CD/ANPD 15/2024).

### O que este repositório passa a ter (sem custo)
`scripts/backup-banco.sh`: copia o banco inteiro (todas as clínicas e os usuários) com `pg_dump`, criptografa
com AES-256 (gpg) e apaga cópias com mais de 35 dias. Roda no seu computador e pode ser agendado (cron).
Instruções no cabeçalho do script. Limites:
- depende de um computador ligado no horário agendado;
- não copia fotos e exames (Storage): para eles, continue usando o backup por clínica do painel;
- a senha do banco e a senha do backup ficam no computador que roda o script.

### Opções para levar ao Hubiz
| Opção | O que dá | Custo (11/12/2026) |
|---|---|---|
| Script deste repositório | 1 cópia por dia, guardada por você | sem custo |
| Supabase Pro | backup diário automático, guardado 7 dias | a partir de US$ 25/mês |
| Pro + PITR (recuperação a qualquer momento) | volta o banco a qualquer minuto dos últimos 7 dias | + US$ 100/mês por 7 dias de retenção |

Sugestão técnica: Supabase Pro (backup automático, sem depender de alguém lembrar) **e** o script semanal
guardado fora do Supabase, para ter uma cópia mesmo que a conta do Supabase tenha problema.
Depois de contratar, faça um teste de restauração num projeto de teste e anote a data em `docs/LGPD.md`.

## 2. Região dos dados

### Situação hoje
- Segundo a documentação do projeto (`docs/LGPD.md`), o banco do Supabase fica nos EUA.
  As funções da Vercel já rodam em São Paulo (`vercel.json`, região `gru1`).
- Transferência internacional de dado de saúde é permitida pela LGPD (art. 33), mas precisa estar documentada
  (cláusulas-padrão do fornecedor, registro das operações) e pesa na conversa com clínicas.

### Caminho para trazer o banco ao Brasil
O Supabase tem a região **South America (São Paulo), `sa-east-1`**. A região de um projeto **não pode ser mudada**:
é preciso criar um projeto novo lá e migrar. Passos:
1. Criar o projeto novo em `sa-east-1` (o plano precisa comportar o volume; ver item 1).
2. Rodar todas as migrações de `supabase/migrations` no projeto novo, em ordem.
3. Copiar os dados (o `scripts/backup-banco.sh` gera o arquivo; restaurar com `psql`) e os arquivos do Storage
   (`fotos_pacientes`, `exames`).
4. Refazer as configurações de Auth (URLs de redirecionamento, e-mails, segundo fator) e os webhooks.
5. Trocar na Vercel `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` e `SUPABASE_SERVICE_ROLE_KEY`.
6. Janela de manutenção curta (fora do expediente), conferência com duas clínicas e só então desligar o antigo.

Riscos: os usuários precisam entrar de novo (e cadastrar o segundo fator de novo, se os fatores não forem
migrados junto com o esquema `auth`); links públicos já enviados (orçamento, confirmação) apontam para o
domínio do app e continuam valendo.

Nada disso foi feito neste PR: depende de custo e de decisão.
