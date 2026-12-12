-- LGPD: prova do aceite dos Termos/Política pela clínica e da ciência do Aviso de
-- Privacidade pelo paciente. Aditiva e idempotente; rodar UMA vez no SQL Editor.
--
-- Por que registrar: o controlador deve demonstrar o que informou e quando (LGPD art. 8º, §2º
-- e art. 6º, X — responsabilização). A ciência do aviso NÃO é consentimento: o atendimento de
-- saúde se apoia na tutela da saúde e no cumprimento de obrigação legal (art. 11, II, "a" e "f").

BEGIN;

ALTER TABLE public.clinicas
  ADD COLUMN IF NOT EXISTS termos_versao text,
  ADD COLUMN IF NOT EXISTS termos_aceitos_em timestamptz,
  ADD COLUMN IF NOT EXISTS termos_aceitos_ip text;

ALTER TABLE public.pacientes
  ADD COLUMN IF NOT EXISTS aviso_privacidade_em timestamptz,
  ADD COLUMN IF NOT EXISTS aviso_privacidade_versao text;

NOTIFY pgrst, 'reload schema';
COMMIT;
