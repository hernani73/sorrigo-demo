-- Endereço em campos separados (número, complemento, bairro) para paciente, profissional e clínica.
-- Cidade e UF passam a existir também no paciente.
ALTER TABLE public.pacientes ADD COLUMN IF NOT EXISTS numero text;
ALTER TABLE public.pacientes ADD COLUMN IF NOT EXISTS complemento text;
ALTER TABLE public.pacientes ADD COLUMN IF NOT EXISTS bairro text;
ALTER TABLE public.pacientes ADD COLUMN IF NOT EXISTS cidade text;
ALTER TABLE public.pacientes ADD COLUMN IF NOT EXISTS uf text;

ALTER TABLE public.profissionais ADD COLUMN IF NOT EXISTS numero text;
ALTER TABLE public.profissionais ADD COLUMN IF NOT EXISTS complemento text;
ALTER TABLE public.profissionais ADD COLUMN IF NOT EXISTS bairro text;

ALTER TABLE public.clinicas ADD COLUMN IF NOT EXISTS numero text;
ALTER TABLE public.clinicas ADD COLUMN IF NOT EXISTS complemento text;
ALTER TABLE public.clinicas ADD COLUMN IF NOT EXISTS bairro text;
