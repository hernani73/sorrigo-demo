-- Memed, conforme a documentação oficial:
--  1) sexo do paciente (obrigatório no comando setPaciente);
--  2) prescrições emitidas (evento prescricaoImpressa) e exclusões (prescricaoExcluida),
--     exigidas na homologação. O token do prescritor não é mais guardado (ele muda;
--     a rota consulta o token válido a cada atendimento).
ALTER TABLE public.pacientes ADD COLUMN IF NOT EXISTS sexo text CHECK (sexo IN ('Feminino', 'Masculino'));
ALTER TABLE public.profissionais DROP COLUMN IF EXISTS memed_token;

CREATE TABLE IF NOT EXISTS public.prescricoes_memed (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  clinica_id uuid NOT NULL,
  paciente_id uuid REFERENCES public.pacientes(id) ON DELETE SET NULL,
  profissional_id uuid REFERENCES public.profissionais(id) ON DELETE SET NULL,
  memed_id text NOT NULL,
  dados jsonb NOT NULL,
  excluida_em timestamptz,
  criada_em timestamptz NOT NULL DEFAULT now(),
  UNIQUE (clinica_id, memed_id)
);
CREATE INDEX IF NOT EXISTS prescricoes_memed_paciente ON public.prescricoes_memed (paciente_id, criada_em DESC);

ALTER TABLE public.prescricoes_memed ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Equipe consulta" ON public.prescricoes_memed;
CREATE POLICY "Equipe consulta" ON public.prescricoes_memed
  FOR SELECT TO authenticated USING (public.is_membro(auth.uid(), clinica_id));
-- Só as rotas do servidor gravam.
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.prescricoes_memed FROM PUBLIC, anon, authenticated;

NOTIFY pgrst, 'reload schema';
