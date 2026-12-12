-- Controle de prótese: trabalhos que vão e voltam do laboratório.
-- Aditiva: nada existente é alterado. Rodar UMA vez no SQL Editor do projeto.

BEGIN;

CREATE TABLE IF NOT EXISTS public.trabalhos_protese (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  clinica_id uuid REFERENCES public.clinicas(id),
  paciente_id uuid NOT NULL REFERENCES public.pacientes(id) ON DELETE CASCADE,
  tipo text NOT NULL,
  dentes text,
  cor text,
  laboratorio text,
  status text NOT NULL DEFAULT 'A_ENVIAR'
    CHECK (status IN ('A_ENVIAR', 'NO_LABORATORIO', 'RECEBIDO', 'INSTALADO', 'CANCELADO')),
  enviado_em date,
  previsto_para date,
  instalado_em date,
  custo numeric(10,2) CHECK (custo IS NULL OR custo >= 0),
  observacoes text,
  criado_em timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS trabalhos_protese_paciente
  ON public.trabalhos_protese (paciente_id);
CREATE INDEX IF NOT EXISTS trabalhos_protese_clinica_status
  ON public.trabalhos_protese (clinica_id, status);

DROP TRIGGER IF EXISTS trabalhos_protese_clinica ON public.trabalhos_protese;
CREATE TRIGGER trabalhos_protese_clinica
  BEFORE INSERT ON public.trabalhos_protese
  FOR EACH ROW EXECUTE FUNCTION public.preencher_clinica_id();

ALTER TABLE public.trabalhos_protese ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Somente equipe" ON public.trabalhos_protese;
CREATE POLICY "Somente equipe" ON public.trabalhos_protese FOR ALL TO authenticated
  USING (public.is_membro(auth.uid(), clinica_id))
  WITH CHECK (public.is_membro(auth.uid(), clinica_id));

COMMIT;
