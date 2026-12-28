-- Controle da IA por clínica, feito só pelo desenvolvedor (painel /desenvolvedor).
-- Clínicas (authenticated) só têm SELECT na tabela, então a própria clínica não consegue alterar.
ALTER TABLE public.clinicas
  ADD COLUMN IF NOT EXISTS ia_ativa boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS ia_limite_diario integer;

ALTER TABLE public.clinicas
  DROP CONSTRAINT IF EXISTS clinicas_ia_limite_diario_ck;
ALTER TABLE public.clinicas
  ADD CONSTRAINT clinicas_ia_limite_diario_ck
  CHECK (ia_limite_diario IS NULL OR ia_limite_diario BETWEEN 0 AND 100000);

COMMENT ON COLUMN public.clinicas.ia_ativa IS 'false = IA bloqueada para a clínica';
COMMENT ON COLUMN public.clinicas.ia_limite_diario IS 'chamadas ok de IA nas últimas 24h; NULL = padrão do sistema (500)';
