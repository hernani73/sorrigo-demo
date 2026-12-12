-- Unidades de atendimento por clínica (antes fixas no código: "Clínica Principal" e
-- "Jardim Nova Manchest"). Clínica nova nasce SEM unidades; elas são cadastradas em
-- Cadastros → Unidades. A clínica "hgsodonto" (a primeira) recebe as duas que já usava.
-- Rodar UMA vez no SQL Editor, ANTES de publicar a versão do app que lê esta tabela.
-- Pré-requisito: fases 0 a 2 do multi-tenant (clinica_id, preencher_clinica_id, is_membro).

BEGIN;

CREATE TABLE IF NOT EXISTS public.unidades (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  clinica_id uuid NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
  nome text NOT NULL,
  ativo boolean NOT NULL DEFAULT true,
  criado_em timestamptz NOT NULL DEFAULT now(),
  UNIQUE (clinica_id, nome)
);

CREATE INDEX IF NOT EXISTS unidades_clinica_idx ON public.unidades (clinica_id);

DROP TRIGGER IF EXISTS set_clinica_id ON public.unidades;
CREATE TRIGGER set_clinica_id BEFORE INSERT ON public.unidades
  FOR EACH ROW EXECUTE FUNCTION public.preencher_clinica_id();

ALTER TABLE public.unidades ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Somente equipe" ON public.unidades;
CREATE POLICY "Somente equipe" ON public.unidades FOR ALL TO authenticated
  USING (public.is_membro(auth.uid(), clinica_id))
  WITH CHECK (public.is_membro(auth.uid(), clinica_id));

-- Clínica que já existia: mantém as duas unidades que ela usava.
INSERT INTO public.unidades (clinica_id, nome)
SELECT c.id, u.nome
FROM public.clinicas c
CROSS JOIN (VALUES ('Clínica Principal'), ('Jardim Nova Manchest')) AS u(nome)
WHERE c.slug = 'hgsodonto'
ON CONFLICT (clinica_id, nome) DO NOTHING;

NOTIFY pgrst, 'reload schema';

COMMIT;
