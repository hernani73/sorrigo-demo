-- Retornos programados: quando cada paciente deve voltar (revisão, profilaxia,
-- manutenção...). A tela Retornos separa atrasados, próximos e já agendados.
--
-- A tabela retornos já existe onde o backup do Easy Dental foi importado (ano, mês,
-- compareceu): ela ganha as colunas novas e os registros antigos são preenchidos a
-- partir desses campos. Nada é apagado. Rodar no SQL Editor. Idempotente.

BEGIN;

CREATE TABLE IF NOT EXISTS public.retornos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  clinica_id uuid NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
  id_easydental text,
  paciente_id uuid REFERENCES public.pacientes(id) ON DELETE CASCADE,
  paciente_nome text,
  ano integer,
  mes integer,
  motivo text,
  compareceu boolean NOT NULL DEFAULT false,
  prestador text,
  criado_em timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.retornos
  ADD COLUMN IF NOT EXISTS previsto_para date,
  ADD COLUMN IF NOT EXISTS status text,
  ADD COLUMN IF NOT EXISTS contatado_em timestamptz;

UPDATE public.retornos
   SET previsto_para = CASE
         WHEN ano BETWEEN 1900 AND 2999 AND mes BETWEEN 1 AND 12 THEN make_date(ano, mes, 1)
         ELSE criado_em::date
       END
 WHERE previsto_para IS NULL;

UPDATE public.retornos
   SET status = CASE WHEN compareceu THEN 'CONCLUIDO' ELSE 'PENDENTE' END
 WHERE status IS NULL;

ALTER TABLE public.retornos
  ALTER COLUMN previsto_para SET DEFAULT CURRENT_DATE,
  ALTER COLUMN previsto_para SET NOT NULL,
  ALTER COLUMN status SET DEFAULT 'PENDENTE',
  ALTER COLUMN status SET NOT NULL;

ALTER TABLE public.retornos DROP CONSTRAINT IF EXISTS retornos_status_check;
ALTER TABLE public.retornos ADD CONSTRAINT retornos_status_check
  CHECK (status IN ('PENDENTE', 'CONCLUIDO', 'DISPENSADO'));

CREATE INDEX IF NOT EXISTS retornos_paciente
  ON public.retornos (paciente_id);
CREATE INDEX IF NOT EXISTS retornos_clinica_status
  ON public.retornos (clinica_id, status, previsto_para);

DROP TRIGGER IF EXISTS set_clinica_id ON public.retornos;
CREATE TRIGGER set_clinica_id
  BEFORE INSERT ON public.retornos
  FOR EACH ROW EXECUTE FUNCTION public.preencher_clinica_id();

ALTER TABLE public.retornos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.retornos FROM anon;
DROP POLICY IF EXISTS "Somente equipe" ON public.retornos;
CREATE POLICY "Somente equipe" ON public.retornos FOR ALL TO authenticated
  USING (public.is_membro(auth.uid(), clinica_id))
  WITH CHECK (public.is_membro(auth.uid(), clinica_id));

NOTIFY pgrst, 'reload schema';

COMMIT;
