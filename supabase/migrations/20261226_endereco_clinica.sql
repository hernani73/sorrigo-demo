-- Endereço próprio da clínica (usado no contrato e no TCLE quando o profissional não tem consultório cadastrado).
ALTER TABLE public.clinicas ADD COLUMN IF NOT EXISTS cep text;
ALTER TABLE public.clinicas ADD COLUMN IF NOT EXISTS endereco text;
ALTER TABLE public.clinicas ADD COLUMN IF NOT EXISTS cidade text;
ALTER TABLE public.clinicas ADD COLUMN IF NOT EXISTS uf text;
