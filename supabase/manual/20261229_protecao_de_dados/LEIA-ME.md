# Migração de segurança no banco de São Paulo (20261229_protecao_de_dados)

Liga no banco o segundo fator (aplicativo autenticador), os papéis (admin, dentista, recepção) e o registro
de quem abre cada prontuário. O app publicado já está pronto para isso. O site da clínica não é afetado:
ele só usa `profiles` e `user_roles`, que a migração não toca.

## Antes
- Painel do Supabase do projeto **hgsdental-sp** → Authentication → Multi-Factor: **TOTP ligado**
  (sem isso ninguém consegue cadastrar o autenticador e a clínica fica sem acesso aos dados).
- Mesmo painel → Authentication → Policies/Passwords: tamanho mínimo **10**.
- Ter o celular com um aplicativo autenticador (Google Authenticator, Microsoft Authenticator, 1Password etc.).
- Avisar a equipe: no próximo login, cada pessoa cadastra o autenticador.

## Passos (SQL Editor do projeto hgsdental-sp, um arquivo por vez)
1. `1-copia-antes.sql`: guarda papéis, regras de acesso e funções. Confira que as contagens não são zero e
   que cada clínica ativa tem pelo menos 1 admin ativo.
2. `../../migrations/20261229_protecao_de_dados.sql`: a migração (numa transação: se der erro, nada muda).
3. `3-conferir-depois.sql`: só leitura. Ninguém como "equipe", 6 funções novas, regras novas listadas.
4. Entrar no app como admin: ele pede o autenticador; depois do código, a agenda e os pacientes aparecem.

## Se algo der errado
- Alguém não consegue entrar por causa do código: `4-emergencia-desligar-dois-fatores.sql`
  (desliga só a exigência da clínica), ou apagar o fator da pessoa em Authentication → Users.
- Desfazer tudo: `5-desfazer.sql` (volta às regras e papéis guardados no passo 1; mantém o registro de acessos).

## Testado
Num Postgres 16 local com as tabelas e regras de antes (sem dados reais): a cópia, a migração, a conferência,
a emergência e o desfazer. Sem segundo fator o admin não vê anamneses nem arquivos; com ele, vê. A recepção não
vê anamneses nem exames. Depois do desfazer, regras e funções ficaram idênticas às de antes.
