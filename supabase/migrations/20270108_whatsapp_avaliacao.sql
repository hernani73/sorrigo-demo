-- Link de avaliação no Google por clínica e marca de "avaliação pedida" no agendamento (aditiva).
BEGIN;
ALTER TABLE public.clinicas ADD COLUMN IF NOT EXISTS link_avaliacao_google text;
ALTER TABLE public.agendamentos ADD COLUMN IF NOT EXISTS avaliacao_pedida_em timestamptz;
NOTIFY pgrst, 'reload schema';
COMMIT;
