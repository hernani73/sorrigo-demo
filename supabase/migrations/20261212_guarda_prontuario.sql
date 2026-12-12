-- Guarda do prontuário (Código de Ética Odontológica e Lei 13.787/2018):
--   1) Paciente deixa de ser excluído: passa a ser ARQUIVADO (some das listas, mas
--      prontuário, exames e fotos ficam guardados).
--   2) Histórico do prontuário: toda inclusão, alteração ou exclusão em pacientes,
--      odontograma, anamnese e exames fica gravada (quem, quando, antes e depois).
--      O histórico não pode ser alterado nem apagado pelo sistema.
--   3) Registro permanente de cada backup baixado pelo desenvolvedor.
--
-- Rodar UMA vez no SQL Editor, ANTES de publicar o código.
--
-- Exceção controlada: uma rotina que precise mesmo apagar (o reset da demonstração,
-- ou a eliminação após o prazo legal de guarda) roda antes, na mesma transação:
--   SELECT set_config('sorrigo.permitir_exclusao', 'on', true);

BEGIN;

-- Liberação explícita para apagar (só vale dentro da transação que a pediu).
CREATE OR REPLACE FUNCTION public.exclusao_liberada()
RETURNS boolean LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT coalesce(current_setting('sorrigo.permitir_exclusao', true), '') = 'on';
$$;

-- 1) Arquivamento do paciente ----------------------------------------------------

ALTER TABLE public.pacientes ADD COLUMN IF NOT EXISTS arquivado_em timestamptz;
ALTER TABLE public.pacientes ADD COLUMN IF NOT EXISTS arquivado_por uuid;
ALTER TABLE public.pacientes ADD COLUMN IF NOT EXISTS motivo_arquivamento text;
CREATE INDEX IF NOT EXISTS pacientes_ativos_idx ON public.pacientes (clinica_id, nome) WHERE arquivado_em IS NULL;

-- Arquiva ou reativa (chamada só pela rota do servidor, que já conferiu o usuário).
-- Informa ao gatilho do histórico quem fez a mudança.
CREATE OR REPLACE FUNCTION public.arquivar_paciente(
  p_id uuid, p_arquivar boolean, p_motivo text, p_usuario_id uuid, p_usuario_email text
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM set_config('sorrigo.usuario_id', coalesce(p_usuario_id::text, ''), true);
  PERFORM set_config('sorrigo.usuario_email', coalesce(p_usuario_email, ''), true);
  UPDATE public.pacientes
     SET arquivado_em = CASE WHEN p_arquivar THEN now() END,
         arquivado_por = CASE WHEN p_arquivar THEN p_usuario_id END,
         motivo_arquivamento = CASE WHEN p_arquivar THEN left(nullif(trim(p_motivo), ''), 500) END
   WHERE id = p_id;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.arquivar_paciente(uuid, boolean, text, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.arquivar_paciente(uuid, boolean, text, uuid, text) TO service_role;

-- A exclusão definitiva saiu do sistema.
DROP FUNCTION IF EXISTS public.excluir_paciente(uuid);

CREATE OR REPLACE FUNCTION public.bloquear_exclusao_prontuario()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF public.exclusao_liberada() THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'O prontuário deve ser guardado: arquive o paciente em vez de excluir.'
    USING ERRCODE = 'P0001';
END;
$$;

DROP TRIGGER IF EXISTS pacientes_sem_exclusao ON public.pacientes;
CREATE TRIGGER pacientes_sem_exclusao BEFORE DELETE ON public.pacientes
  FOR EACH ROW EXECUTE FUNCTION public.bloquear_exclusao_prontuario();

-- 2) Histórico do prontuário -----------------------------------------------------

CREATE TABLE IF NOT EXISTS public.prontuario_historico (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  -- Sem chave estrangeira de propósito: o histórico sobrevive ao registro.
  clinica_id uuid,
  paciente_id uuid,
  tabela text NOT NULL,
  registro_id uuid NOT NULL,
  operacao text NOT NULL CHECK (operacao IN ('INSERT', 'UPDATE', 'DELETE')),
  dados_antes jsonb,
  dados_depois jsonb,
  usuario_id uuid,
  usuario_email text,
  em timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS prontuario_historico_paciente_idx
  ON public.prontuario_historico (paciente_id, em DESC);

ALTER TABLE public.prontuario_historico ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Equipe consulta" ON public.prontuario_historico;
CREATE POLICY "Equipe consulta" ON public.prontuario_historico
  FOR SELECT TO authenticated USING (public.is_membro(auth.uid(), clinica_id));

-- Só o gatilho (SECURITY DEFINER) grava; ninguém edita.
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.prontuario_historico FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.historico_imutavel()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF TG_OP = 'DELETE' AND public.exclusao_liberada() THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'Registros de histórico não podem ser alterados nem apagados.'
    USING ERRCODE = 'P0001';
END;
$$;

DROP TRIGGER IF EXISTS prontuario_historico_imutavel ON public.prontuario_historico;
CREATE TRIGGER prontuario_historico_imutavel BEFORE UPDATE OR DELETE ON public.prontuario_historico
  FOR EACH ROW EXECUTE FUNCTION public.historico_imutavel();

CREATE OR REPLACE FUNCTION public.registrar_historico_prontuario()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  antes jsonb := CASE WHEN TG_OP IN ('UPDATE', 'DELETE') THEN to_jsonb(OLD) END;
  depois jsonb := CASE WHEN TG_OP IN ('INSERT', 'UPDATE') THEN to_jsonb(NEW) END;
  linha jsonb := coalesce(depois, antes);
BEGIN
  -- O reset da demonstração não deixa rastro.
  IF public.exclusao_liberada() THEN
    RETURN NULL;
  END IF;
  -- Alteração que não mudou nada: não registra.
  IF TG_OP = 'UPDATE' AND antes = depois THEN
    RETURN NULL;
  END IF;

  INSERT INTO public.prontuario_historico
    (clinica_id, paciente_id, tabela, registro_id, operacao, dados_antes, dados_depois,
     usuario_id, usuario_email)
  VALUES (
    nullif(linha ->> 'clinica_id', '')::uuid,
    CASE WHEN TG_TABLE_NAME = 'pacientes' THEN (linha ->> 'id')::uuid
         ELSE nullif(linha ->> 'paciente_id', '')::uuid END,
    TG_TABLE_NAME,
    (linha ->> 'id')::uuid,
    TG_OP,
    antes,
    depois,
    -- Pelo navegador: o usuário logado. Pelas rotas do servidor (service_role):
    -- quem a rota informou em sorrigo.usuario_id / sorrigo.usuario_email.
    coalesce(auth.uid(), nullif(current_setting('sorrigo.usuario_id', true), '')::uuid),
    coalesce(auth.jwt() ->> 'email', nullif(current_setting('sorrigo.usuario_email', true), ''))
  );
  RETURN NULL;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.registrar_historico_prontuario() FROM PUBLIC, anon, authenticated;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['pacientes', 'odontograma_registros', 'anamneses', 'exames_idoc'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS %I ON public.%I', t || '_historico', t);
    EXECUTE format(
      'CREATE TRIGGER %I AFTER INSERT OR UPDATE OR DELETE ON public.%I '
      'FOR EACH ROW EXECUTE FUNCTION public.registrar_historico_prontuario()',
      t || '_historico', t);
  END LOOP;
END $$;

-- 3) Backups baixados pelo desenvolvedor ----------------------------------------

CREATE TABLE IF NOT EXISTS public.backups_desenvolvedor (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  clinica_id uuid NOT NULL,
  usuario_id uuid NOT NULL,
  em timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.backups_desenvolvedor ENABLE ROW LEVEL SECURITY;
-- A clínica vê quando os dados dela foram copiados.
DROP POLICY IF EXISTS "Equipe consulta" ON public.backups_desenvolvedor;
CREATE POLICY "Equipe consulta" ON public.backups_desenvolvedor
  FOR SELECT TO authenticated USING (public.is_membro(auth.uid(), clinica_id));
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.backups_desenvolvedor FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS backups_desenvolvedor_imutavel ON public.backups_desenvolvedor;
CREATE TRIGGER backups_desenvolvedor_imutavel BEFORE UPDATE OR DELETE ON public.backups_desenvolvedor
  FOR EACH ROW EXECUTE FUNCTION public.historico_imutavel();

NOTIFY pgrst, 'reload schema';

COMMIT;
