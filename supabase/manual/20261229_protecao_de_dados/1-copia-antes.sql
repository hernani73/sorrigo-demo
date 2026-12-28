-- PASSO 1 (antes da migração 20261229_protecao_de_dados.sql), no SQL Editor do projeto de São Paulo.
-- Guarda, dentro do próprio banco, tudo o que a migração altera, para poder desfazer (4-desfazer.sql).
-- Não guarda dados de pacientes: só papéis da equipe, regras de acesso (RLS) e funções.
-- Pode rodar de novo: apaga a cópia anterior e faz outra.

BEGIN;

-- Se a migração já foi aplicada, a cópia guardaria o estado novo e não serviria para desfazer.
DO $$
BEGIN
  IF to_regprocedure('public.pode_ver_clinico(uuid, uuid)') IS NOT NULL THEN
    RAISE EXCEPTION 'A migração 20261229 já está aplicada neste banco. A cópia de antes não foi refeita.';
  END IF;
END $$;

DROP SCHEMA IF EXISTS copia_20261229 CASCADE;
CREATE SCHEMA copia_20261229;
REVOKE ALL ON SCHEMA copia_20261229 FROM PUBLIC;
DO $$ BEGIN
  EXECUTE 'REVOKE ALL ON SCHEMA copia_20261229 FROM anon, authenticated';
EXCEPTION WHEN undefined_object THEN NULL; END $$;

-- Papéis da equipe (quem era admin/equipe).
CREATE TABLE copia_20261229.clinica_usuarios AS
  SELECT clinica_id, user_id, papel, ativo FROM public.clinica_usuarios;

-- Regras de acesso das tabelas clínicas e dos arquivos (fotos_pacientes, exames).
CREATE TABLE copia_20261229.politicas AS
  SELECT schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
  FROM pg_policies
  WHERE (schemaname = 'public' AND tablename IN (
          'anamneses', 'exames_idoc', 'exames_idoc_backup_fase1', 'pacientes_excluidos',
          'prontuario_historico', 'prescricoes_memed', 'odontograma_registros'))
     OR (schemaname = 'storage' AND tablename = 'objects'
         AND (coalesce(qual, '') || coalesce(with_check, '')) ~ '(fotos_pacientes|exames)');

-- Funções que a migração reescreve.
CREATE TABLE copia_20261229.funcoes AS
  SELECT p.oid::regprocedure::text AS assinatura, pg_get_functiondef(p.oid) AS definicao
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public'
    AND p.proname IN ('is_membro', 'is_membro_com_plano', 'pode_usar_arquivo');

-- Regra do campo papel e o valor padrão.
CREATE TABLE copia_20261229.restricoes AS
  SELECT conname, pg_get_constraintdef(oid) AS definicao
  FROM pg_constraint
  WHERE conrelid = 'public.clinica_usuarios'::regclass AND contype = 'c'
    AND pg_get_constraintdef(oid) ILIKE '%papel%';
CREATE TABLE copia_20261229.padrao_papel AS
  SELECT column_default FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = 'clinica_usuarios' AND column_name = 'papel';

COMMIT;

-- Conferência: deve mostrar números maiores que zero em membros, políticas e funções (2 ou 3).
SELECT
  (SELECT count(*) FROM copia_20261229.clinica_usuarios) AS membros,
  (SELECT count(*) FROM copia_20261229.politicas)        AS politicas,
  (SELECT count(*) FROM copia_20261229.funcoes)          AS funcoes,
  (SELECT count(*) FROM copia_20261229.restricoes)       AS restricoes;

-- Cada clínica ativa precisa de pelo menos um admin ativo (quem libera a equipe depois).
SELECT c.slug, c.status,
       count(*) FILTER (WHERE cu.papel = 'admin' AND cu.ativo) AS admins_ativos
FROM public.clinicas c
LEFT JOIN public.clinica_usuarios cu ON cu.clinica_id = c.id
GROUP BY c.slug, c.status
ORDER BY admins_ativos, c.slug;
