-- CPF único POR CLÍNICA (antes era único no banco inteiro).
-- Problema: com várias clínicas, o UNIQUE(cpf) global (a) impedia duas clínicas de cadastrar o mesmo
-- paciente e (b) fazia o erro "CPF já cadastrado" revelar que a pessoa é paciente de OUTRA clínica
-- (vazamento de dado pessoal entre clínicas — LGPD art. 46).
-- Ordem segura: cria o índice novo primeiro, depois remove os antigos. Em uma transação: se falhar, nada muda.

BEGIN;

CREATE UNIQUE INDEX IF NOT EXISTS pacientes_clinica_cpf_unique
  ON public.pacientes (clinica_id, cpf)
  WHERE cpf IS NOT NULL;

-- O constraint pacientes_cpf_key leva junto o índice de mesmo nome.
ALTER TABLE public.pacientes DROP CONSTRAINT IF EXISTS pacientes_cpf_key;
DROP INDEX IF EXISTS public.pacientes_cpf_unique;

NOTIFY pgrst, 'reload schema';
COMMIT;
