-- Orçamento aprovado já pago por inteiro: a equipe marca como pago e ele deixa de entrar no
-- "saldo a receber" do paciente. Rodar no SQL Editor antes de publicar o código. Idempotente.
ALTER TABLE public.orcamentos ADD COLUMN IF NOT EXISTS quitado_em timestamptz;
NOTIFY pgrst, 'reload schema';
