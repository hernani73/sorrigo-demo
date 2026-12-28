-- DESFAZER a migração 20261229_protecao_de_dados.sql, voltando ao que 1-copia-antes.sql guardou.
-- Use só se algo der errado e a emergência (4) não bastar. Tudo numa transação: se falhar, nada muda.
-- O registro de acessos (acessos_prontuario) é mantido, com o que já registrou.
-- Depois de desfazer, todo membro volta a ver tudo e o segundo fator deixa de ser exigido pelo banco.

BEGIN;

DO $$
BEGIN
  IF to_regclass('copia_20261229.politicas') IS NULL THEN
    RAISE EXCEPTION 'Não há cópia (1-copia-antes.sql não foi rodado). Nada foi alterado.';
  END IF;
END $$;

-- 1) Funções is_membro e is_membro_com_plano voltam à versão de antes (sem segundo fator).
DO $$
DECLARE f record;
BEGIN
  FOR f IN SELECT definicao FROM copia_20261229.funcoes LOOP
    EXECUTE f.definicao;
  END LOOP;
END $$;

-- 2) Regras de acesso: tira as atuais das mesmas tabelas e recria as de antes.
DO $$
DECLARE pol record; r record; sql text;
BEGIN
  FOR pol IN
    SELECT schemaname, tablename, policyname FROM pg_policies
    WHERE (schemaname = 'public' AND tablename IN (
            'anamneses', 'exames_idoc', 'exames_idoc_backup_fase1', 'pacientes_excluidos',
            'prontuario_historico', 'prescricoes_memed', 'odontograma_registros'))
       OR (schemaname = 'storage' AND tablename = 'objects'
           AND (coalesce(qual, '') || coalesce(with_check, '')) ~ '(fotos_pacientes|exames)')
  LOOP
    EXECUTE format('DROP POLICY %I ON %I.%I', pol.policyname, pol.schemaname, pol.tablename);
  END LOOP;

  FOR r IN SELECT * FROM copia_20261229.politicas LOOP
    sql := format('CREATE POLICY %I ON %I.%I AS %s FOR %s TO %s',
                  r.policyname, r.schemaname, r.tablename, r.permissive, r.cmd,
                  (SELECT string_agg(quote_ident(x), ', ') FROM unnest(r.roles) x));
    IF r.qual IS NOT NULL THEN sql := sql || ' USING (' || r.qual || ')'; END IF;
    IF r.with_check IS NOT NULL THEN sql := sql || ' WITH CHECK (' || r.with_check || ')'; END IF;
    EXECUTE sql;
  END LOOP;
END $$;

-- 3) Papéis: volta a regra admin/equipe. Quem entrou depois como dentista ou recepção vira "equipe".
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT conname FROM pg_constraint
    WHERE conrelid = 'public.clinica_usuarios'::regclass AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%papel%'
  LOOP
    EXECUTE format('ALTER TABLE public.clinica_usuarios DROP CONSTRAINT %I', r.conname);
  END LOOP;
END $$;

UPDATE public.clinica_usuarios cu SET papel = c.papel
FROM copia_20261229.clinica_usuarios c
WHERE cu.clinica_id = c.clinica_id AND cu.user_id = c.user_id;
UPDATE public.clinica_usuarios SET papel = 'equipe' WHERE papel NOT IN ('admin', 'equipe');

DO $$
DECLARE r record; padrao text;
BEGIN
  FOR r IN SELECT * FROM copia_20261229.restricoes LOOP
    EXECUTE format('ALTER TABLE public.clinica_usuarios ADD CONSTRAINT %I %s', r.conname, r.definicao);
  END LOOP;
  SELECT column_default INTO padrao FROM copia_20261229.padrao_papel;
  IF padrao IS NOT NULL THEN
    EXECUTE 'ALTER TABLE public.clinica_usuarios ALTER COLUMN papel SET DEFAULT ' || padrao;
  END IF;
END $$;

-- 4) Funções que só a migração criou. O app volta a funcionar no modo "antes da migração"
--    (ele confere se pode_ver_clinico existe). A política do registro de acessos passa a ser
--    só do admin pela regra antiga.
DROP POLICY IF EXISTS "Admin consulta" ON public.acessos_prontuario;
DROP FUNCTION IF EXISTS public.pode_ver_clinico(uuid, uuid);
DROP FUNCTION IF EXISTS public.e_admin_da_clinica(uuid, uuid);
DROP FUNCTION IF EXISTS public.usuario_exige_dois_fatores(uuid);
DROP FUNCTION IF EXISTS public.sessao_cumpre_dois_fatores(uuid);
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM copia_20261229.funcoes WHERE assinatura LIKE 'pode_usar_arquivo(%') THEN
    DROP FUNCTION IF EXISTS public.pode_usar_arquivo(text, text, boolean);
  END IF;
END $$;
CREATE POLICY "Admin consulta" ON public.acessos_prontuario FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.clinica_usuarios cu
                 WHERE cu.user_id = auth.uid() AND cu.clinica_id = acessos_prontuario.clinica_id
                   AND cu.ativo AND cu.papel = 'admin'));

ALTER TABLE public.clinicas DROP COLUMN IF EXISTS exige_dois_fatores;

NOTIFY pgrst, 'reload schema';

COMMIT;
