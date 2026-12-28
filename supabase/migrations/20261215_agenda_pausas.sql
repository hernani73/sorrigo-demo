-- Pausas e fechamentos da agenda (rodar no SQL Editor do Supabase; pode rodar mais de uma vez).
--
-- Dois tipos:
--   semanal: repete toda semana nos dias escolhidos, num horário (ex.: Almoço, seg a sex, 12:00–14:00).
--   datas:   de uma data até outra, o dia todo ou num horário (ex.: Férias de 05/01 a 20/01).
-- profissional_id vazio = vale para todos os dentistas (a clínica toda).
-- A agenda mostra as pausas e avisa ao marcar; o robô (API externa) não oferece esses horários.

CREATE TABLE IF NOT EXISTS public.agenda_pausas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  clinica_id uuid REFERENCES public.clinicas(id) ON DELETE CASCADE,
  profissional_id uuid REFERENCES public.profissionais(id) ON DELETE CASCADE,
  motivo text NOT NULL CHECK (length(btrim(motivo)) BETWEEN 1 AND 80),
  tipo text NOT NULL CHECK (tipo IN ('semanal', 'datas')),
  dias_semana smallint[],          -- semanal: 0 = domingo ... 6 = sábado
  data_inicio date,                -- datas
  data_fim date,                   -- datas
  inicio time,                     -- vazio (com fim vazio) = o dia todo
  fim time,
  observacao text,
  criado_em timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT agenda_pausas_horas CHECK ((inicio IS NULL AND fim IS NULL) OR (inicio IS NOT NULL AND fim IS NOT NULL AND fim > inicio)),
  CONSTRAINT agenda_pausas_semanal CHECK (
    tipo <> 'semanal' OR (inicio IS NOT NULL AND dias_semana IS NOT NULL AND cardinality(dias_semana) BETWEEN 1 AND 7
      AND dias_semana <@ ARRAY[0,1,2,3,4,5,6]::smallint[])
  ),
  CONSTRAINT agenda_pausas_datas CHECK (
    tipo <> 'datas' OR (data_inicio IS NOT NULL AND data_fim IS NOT NULL AND data_fim >= data_inicio
      AND data_fim - data_inicio <= 366)
  )
);
CREATE INDEX IF NOT EXISTS agenda_pausas_clinica ON public.agenda_pausas (clinica_id, tipo, data_fim);

DROP TRIGGER IF EXISTS set_clinica_id ON public.agenda_pausas;
CREATE TRIGGER set_clinica_id
  BEFORE INSERT ON public.agenda_pausas
  FOR EACH ROW EXECUTE FUNCTION public.preencher_clinica_id();

ALTER TABLE public.agenda_pausas ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Somente equipe" ON public.agenda_pausas;
CREATE POLICY "Somente equipe" ON public.agenda_pausas FOR ALL TO authenticated
  USING (public.is_membro(auth.uid(), clinica_id))
  WITH CHECK (public.is_membro(auth.uid(), clinica_id));
GRANT SELECT, INSERT, UPDATE, DELETE ON public.agenda_pausas TO authenticated;
GRANT ALL ON public.agenda_pausas TO service_role;
