-- Dados para o contrato e o termo de consentimento (TCLE) saírem preenchidos do cadastro.
ALTER TABLE public.pacientes ADD COLUMN IF NOT EXISTS rg text;
ALTER TABLE public.pacientes ADD COLUMN IF NOT EXISTS responsavel_nome text;
ALTER TABLE public.pacientes ADD COLUMN IF NOT EXISTS responsavel_rg text;
ALTER TABLE public.pacientes ADD COLUMN IF NOT EXISTS responsavel_cpf text;

ALTER TABLE public.profissionais ADD COLUMN IF NOT EXISTS rg text;
ALTER TABLE public.profissionais ADD COLUMN IF NOT EXISTS endereco text;
ALTER TABLE public.profissionais ADD COLUMN IF NOT EXISTS cep text;
