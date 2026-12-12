-- Assinatura digital: o paciente assina na aprovação do orçamento (desenho + data/hora + IP).
ALTER TABLE public.orcamentos ADD COLUMN IF NOT EXISTS assinatura_paciente text;
ALTER TABLE public.orcamentos ADD COLUMN IF NOT EXISTS assinado_em timestamptz;
ALTER TABLE public.orcamentos ADD COLUMN IF NOT EXISTS assinatura_ip text;
NOTIFY pgrst, 'reload schema';
