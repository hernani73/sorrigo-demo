# LGPD no SorriGo — guia do responsável

Base legal e normas consideradas (vigentes em dez/2026): Lei 13.709/2018 (LGPD), Lei 13.787/2018
(prontuário eletrônico, guarda mínima de 20 anos), Res. CD/ANPD 15/2024 (incidentes), Res. CD/ANPD 18/2024
(encarregado) e Res. CD/ANPD 2/2022 (agentes de pequeno porte). **Este material é um modelo técnico, não
parecer jurídico: peça revisão de um advogado de proteção de dados antes de divulgar os textos.**

## Papéis
- **Clínica = controladora** dos dados dos pacientes. **SorriGo = operador** (art. 5º, VII; art. 39).
- Para dados de cadastro da clínica/usuários e cobrança, o SorriGo é controlador.
- Os Termos de Uso (`/termos`, cláusula 3) fazem o papel de contrato controlador–operador.

## O que o sistema faz
- `/termos` e `/privacidade` públicas; o cadastro da clínica exige o aceite e grava versão, data e IP
  (`clinicas.termos_*`). Ao mudar os textos, altere `VERSAO_TERMOS` em `src/lib/legal.ts`.
- Ficha do paciente → "Privacidade (LGPD)": registra a **ciência** do aviso (`pacientes.aviso_privacidade_*`)
  e exporta os dados do paciente em JSON (acesso/portabilidade, art. 18, II e V).
- Atendimento de saúde **não depende de consentimento** (art. 7º, II; art. 11, II, "a" e "f"): por isso é
  "ciência", não "consentimento". Consentimento só para usos extras (ex.: divulgar fotos antes/depois).
- Prontuário: arquivar é o padrão; exclusão definitiva só pelo admin da clínica, com confirmação dupla e registro.
  Mesmo na exclusão definitiva, uma cópia completa fica no histórico (guarda de 20 anos), e a tela avisa isso.
- **Login com segundo fator** (aplicativo autenticador, MFA do Supabase). Obrigatório por padrão
  (`clinicas.exige_dois_fatores`); o banco não devolve dados sem ele. Quem perdeu o celular: remova o fator antigo
  no painel do Supabase (Authentication → Users → usuário → MFA) e a pessoa cadastra de novo no próximo login.
- **Senha** do cadastro com no mínimo 10 caracteres, letras e números. Para valer também na troca de senha e
  nas contas criadas pelo painel, ajuste em Supabase → Authentication → Policies (tamanho mínimo e exigências).
- **Saída automática** depois de 4 horas sem uso (`NEXT_PUBLIC_HORAS_INATIVIDADE` na Vercel; 0 desliga).
  Não vale para o aplicativo instalado no celular ou tablet, que fica conectado: proteja o aparelho com bloqueio de tela.
- **Papéis**: admin (tudo), dentista (tudo menos ações de admin) e recepção (sem anamnese, exames, prescrições e
  histórico do prontuário; vê o odontograma sem alterar). A regra vale no banco (RLS), não só na tela.
  O admin cadastra a equipe em Cadastros → Equipe e acessos: cada pessoa com o próprio login, senha provisória
  trocada no primeiro acesso e o aplicativo autenticador. Bloquear o acesso corta a entrada na hora.
- **Registro de acessos** (`acessos_prontuario`): quem abriu ou exportou cada prontuário e quando, só com ids e
  e-mail de quem acessou. Só o admin da clínica vê (aba Histórico do paciente). Não pode ser editado nem apagado.

## Inteligência artificial (Google Gemini)
- As funções de IA (`/api/ia/*`) rodam só no servidor; a `GEMINI_API_KEY` nunca chega ao navegador.
- **Suboperador:** o Google (API Gemini) processa os textos enviados. Use uma chave de projeto com faturamento
  (Cloud Billing) ativo — nos termos pagos da API, o Google não usa os dados para treinar modelos; no plano
  gratuito pode usar. Guarde o aceite dos termos e inclua o Google na lista de suboperadores de `/privacidade`.
- **Minimização:** antes do envio, `src/lib/ia/anonimizador.ts` troca CPF, CNPJ, CEP, telefone, e-mail e links por
  marcadores e remove os sobrenomes (fica só o primeiro nome). O nome completo nunca vai ao Gemini.
  Os marcadores voltam ao texto só no servidor, depois da resposta.
- **Quem pode:** assistente clínico (resumo da anamnese, alertas, evolução, extração) = admin e dentista;
  mensagens e explicação de orçamento = toda a equipe. A recepção não alcança dados clínicos por esse caminho.
- **Sem decisão automatizada:** a IA só sugere. Nada é gravado no prontuário nem enviado ao paciente sem a
  revisão de uma pessoa (art. 20 da LGPD).
- **Registro:** `ia_usos` guarda quem usou, quando, qual função e quantos tokens — nunca o conteúdo.
  Os logs de erro trazem só o código do erro.

## O que você (responsável pelo SorriGo) precisa fazer
1. A identificação (nome, CPF, endereço) e o e-mail de privacidade ficam em `src/lib/legal.ts`
   (`NEXT_PUBLIC_PRIVACIDADE_EMAIL` na Vercel substitui o e-mail). Confira que o e-mail chega: o domínio usa o
   ImprovMX para encaminhar.
2. O encarregado divulgado é o próprio responsável. Quando os textos mudam, o administrador de cada clínica vê
   o aviso de novo aceite no sistema.
3. Tenha um contrato/cláusulas com cada suboperador (Supabase, Vercel, Resend, Mercado Pago, Memed) — os
   termos padrão deles costumam incluir DPA; guarde as versões aceitas.
4. Transferência internacional (art. 33): desde 11/12/2026 o banco, o login e os arquivos ficam no Supabase de
   São Paulo (projeto hgsdental-sp) e o processamento da Vercel em gru1 (São Paulo). Seguem fora do Brasil: o
   Resend (e-mails, EUA, até mudar a região) e o suporte e a sede dos fornecedores. Documente a base (cláusulas-
   padrão do fornecedor) no seu registro de operações. O projeto antigo dos EUA (hgsdental) foi apagado pelo responsável
   (informado em 13/12/2026).
5. Mantenha o **registro das operações de tratamento** (art. 37) — uma planilha com dados, finalidade, base
   legal, fornecedores e prazo de guarda já basta.
6. **Backups:** o plano gratuito do Supabase não faz backup automático (o projeto de São Paulo está nele). Use `scripts/backup-banco.sh`
   (banco inteiro, criptografado) e o backup do painel do desenvolvedor (arquivos por clínica), e guarde-os em
   local protegido (contêm dados de saúde). Opções pagas e o caminho para mudar o banco para São Paulo:
   `docs/BACKUP-E-REGIAO.md`.
7. Depois de aplicar a migração `20261229_protecao_de_dados.sql`, marque como **Recepção** quem não é da área
   clínica (Cadastros → Equipe e acessos, como admin da clínica). Quem era "Equipe" virou "Dentista".

## Incidente de segurança (Res. CD/ANPD 15/2024)
Incidente = evento confirmado que viola confidencialidade, integridade, disponibilidade ou autenticidade de
dados pessoais. Se puder causar risco ou dano relevante aos titulares:
1. **Contenha** (troque chaves, revogue sessões, bloqueie o acesso) e preserve evidências (logs da Vercel/Supabase).
2. **Avise a clínica afetada sem demora** — é ela (controladora) quem comunica.
3. A controladora comunica **ANPD e titulares em até 3 dias úteis** do conhecimento (art. 6º e 9º da Res. 15);
   complemento à ANPD em até 20 dias úteis. Formulário: gov.br/anpd.
4. **Registre o incidente e guarde por no mínimo 5 anos** (art. 10), mesmo que não precise comunicar.
Agentes de pequeno porte têm prazo em dobro em alguns casos (Res. 2/2022) — confirme com o advogado.

## Pedidos de titulares (art. 18)
- O paciente pede à clínica; a clínica usa "Exportar dados do paciente" (acesso/portabilidade) e a ficha
  (correção). Prazo: imediato em formato simplificado ou até 15 dias com declaração completa (art. 19).
- Eliminação: pode ser negada durante a guarda obrigatória do prontuário (art. 16, I; Lei 13.787, art. 6º).
