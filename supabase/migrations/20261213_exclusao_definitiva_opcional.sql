-- Exclusão definitiva de paciente, como opção ao arquivamento (que continua sendo o padrão).
-- Só a rota do servidor chama, depois de a equipe confirmar duas vezes.
-- Apaga o paciente e os dados ligados a ele, MAS O HISTÓRICO FICA (finalidade legal):
-- a exclusão do paciente e de cada registro dele é gravada em prontuario_historico,
-- com os dados que tinham, quem excluiu e quando. Também fica uma linha em
-- exclusoes_pacientes.
-- O histórico passa a cobrir também orçamentos, financeiro e agenda.
-- Rodar UMA vez no SQL Editor, depois da 20261212.

BEGIN;

CREATE TABLE IF NOT EXISTS public.exclusoes_pacientes (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  clinica_id uuid,
  paciente_id uuid NOT NULL,
  usuario_id uuid,
  usuario_email text,
  em timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.exclusoes_pacientes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Equipe consulta" ON public.exclusoes_pacientes;
CREATE POLICY "Equipe consulta" ON public.exclusoes_pacientes
  FOR SELECT TO authenticated USING (public.is_membro(auth.uid(), clinica_id));
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.exclusoes_pacientes FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS exclusoes_pacientes_imutavel ON public.exclusoes_pacientes;
CREATE TRIGGER exclusoes_pacientes_imutavel BEFORE UPDATE OR DELETE ON public.exclusoes_pacientes
  FOR EACH ROW EXECUTE FUNCTION public.historico_imutavel();

-- O gatilho do histórico só se cala no reset da demonstração; na exclusão de paciente
-- (sorrigo.manter_historico = on) ele continua gravando.
CREATE OR REPLACE FUNCTION public.registrar_historico_prontuario()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  antes jsonb := CASE WHEN TG_OP IN ('UPDATE', 'DELETE') THEN to_jsonb(OLD) END;
  depois jsonb := CASE WHEN TG_OP IN ('INSERT', 'UPDATE') THEN to_jsonb(NEW) END;
  linha jsonb := coalesce(depois, antes);
BEGIN
  IF public.exclusao_liberada()
     AND coalesce(current_setting('sorrigo.manter_historico', true), '') <> 'on' THEN
    RETURN NULL;
  END IF;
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
    coalesce(auth.uid(), nullif(current_setting('sorrigo.usuario_id', true), '')::uuid),
    coalesce(auth.jwt() ->> 'email', nullif(current_setting('sorrigo.usuario_email', true), ''))
  );
  RETURN NULL;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.registrar_historico_prontuario() FROM PUBLIC, anon, authenticated;

-- Histórico também para orçamentos, financeiro e agenda dos pacientes.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['orcamentos', 'financeiro_lancamentos', 'agendamentos'] LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN
      EXECUTE format('DROP TRIGGER IF EXISTS %I ON public.%I', t || '_historico', t);
      EXECUTE format(
        'CREATE TRIGGER %I AFTER INSERT OR UPDATE OR DELETE ON public.%I '
        'FOR EACH ROW EXECUTE FUNCTION public.registrar_historico_prontuario()',
        t || '_historico', t);
    END IF;
  END LOOP;
END $$;

CREATE OR REPLACE FUNCTION public.excluir_paciente(p_id uuid, p_usuario_id uuid, p_usuario_email text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_clinica uuid;
  fk record;
BEGIN
  SELECT clinica_id INTO v_clinica FROM public.pacientes WHERE id = p_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'paciente não encontrado';
  END IF;

  -- Libera a exclusão só dentro desta transação.
  PERFORM set_config('sorrigo.permitir_exclusao', 'on', true);
  PERFORM set_config('sorrigo.manter_historico', 'on', true);
  PERFORM set_config('sorrigo.usuario_id', coalesce(p_usuario_id::text, ''), true);
  PERFORM set_config('sorrigo.usuario_email', coalesce(p_usuario_email, ''), true);

  -- Tabelas ligadas ao paciente sem ON DELETE CASCADE/SET NULL: apaga as linhas antes.
  FOR fk IN
    SELECT c.conrelid::regclass AS tabela, a.attname AS coluna
      FROM pg_constraint c
      JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
     WHERE c.contype = 'f' AND c.confrelid = 'public.pacientes'::regclass
       AND c.confdeltype IN ('a', 'r') AND array_length(c.conkey, 1) = 1
  LOOP
    EXECUTE format('DELETE FROM %s WHERE %I = $1', fk.tabela, fk.coluna) USING p_id;
  END LOOP;

  DELETE FROM public.pacientes WHERE id = p_id;

  INSERT INTO public.exclusoes_pacientes (clinica_id, paciente_id, usuario_id, usuario_email)
  VALUES (v_clinica, p_id, p_usuario_id, p_usuario_email);
END;
$$;
REVOKE EXECUTE ON FUNCTION public.excluir_paciente(uuid, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.excluir_paciente(uuid, uuid, text) TO service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;
