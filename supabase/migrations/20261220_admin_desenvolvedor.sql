-- Painel do desenvolvedor (/desenvolvedor): administração das clínicas do SorriGo.
--   1) resumo_clinicas(): números de cada clínica para a lista do painel.
--   2) acoes_desenvolvedor: registro imutável de tudo o que o desenvolvedor altera.
--   3) excluir_clinica(): apaga uma clínica e todos os dados dela, com salvaguardas:
--      - nunca a clínica legada (hgsodonto);
--      - só com um backup da clínica baixado nas últimas 24 horas;
--      - só com a clínica já cancelada ou suspensa.
--      Fica uma linha em exclusoes_clinicas (sem dados de pacientes).
-- Todas as funções são só para o servidor (service_role).
-- Rodar UMA vez no SQL Editor, depois da 20261213.

BEGIN;

-- 1) Resumo das clínicas --------------------------------------------------------

CREATE OR REPLACE FUNCTION public.resumo_clinicas()
RETURNS TABLE (
  clinica_id uuid,
  usuarios integer,
  usuarios_ativos integer,
  admins text[],
  ultimo_acesso timestamptz,
  pacientes integer,
  pacientes_arquivados integer,
  agendamentos_30d integer,
  ultimo_backup timestamptz
) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, auth AS $$
  SELECT c.id,
         (SELECT count(*)::int FROM clinica_usuarios cu WHERE cu.clinica_id = c.id),
         (SELECT count(*)::int FROM clinica_usuarios cu WHERE cu.clinica_id = c.id AND cu.ativo),
         (SELECT coalesce(array_agg(u.email ORDER BY u.email), '{}')
            FROM clinica_usuarios cu JOIN auth.users u ON u.id = cu.user_id
           WHERE cu.clinica_id = c.id AND cu.papel = 'admin'),
         (SELECT max(u.last_sign_in_at)
            FROM clinica_usuarios cu JOIN auth.users u ON u.id = cu.user_id
           WHERE cu.clinica_id = c.id),
         (SELECT count(*)::int FROM pacientes p WHERE p.clinica_id = c.id AND p.arquivado_em IS NULL),
         (SELECT count(*)::int FROM pacientes p WHERE p.clinica_id = c.id AND p.arquivado_em IS NOT NULL),
         (SELECT count(*)::int FROM agendamentos a
           WHERE a.clinica_id = c.id AND a.data_consulta >= current_date - 30),
         (SELECT max(b.em) FROM backups_desenvolvedor b WHERE b.clinica_id = c.id)
    FROM clinicas c;
$$;
REVOKE EXECUTE ON FUNCTION public.resumo_clinicas() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.resumo_clinicas() TO service_role;

-- 2) Registro das ações do desenvolvedor ----------------------------------------

CREATE TABLE IF NOT EXISTS public.acoes_desenvolvedor (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  -- Sem chave estrangeira: o registro sobrevive à exclusão da clínica.
  clinica_id uuid,
  acao text NOT NULL,
  detalhes jsonb NOT NULL DEFAULT '{}',
  usuario_id uuid,
  usuario_email text,
  em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS acoes_desenvolvedor_clinica_idx ON public.acoes_desenvolvedor (clinica_id, em DESC);

ALTER TABLE public.acoes_desenvolvedor ENABLE ROW LEVEL SECURITY;
-- A clínica vê o que o desenvolvedor mudou nela.
DROP POLICY IF EXISTS "Equipe consulta" ON public.acoes_desenvolvedor;
CREATE POLICY "Equipe consulta" ON public.acoes_desenvolvedor
  FOR SELECT TO authenticated USING (public.is_membro(auth.uid(), clinica_id));
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.acoes_desenvolvedor FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS acoes_desenvolvedor_imutavel ON public.acoes_desenvolvedor;
CREATE TRIGGER acoes_desenvolvedor_imutavel BEFORE UPDATE OR DELETE ON public.acoes_desenvolvedor
  FOR EACH ROW EXECUTE FUNCTION public.historico_imutavel();

-- 3) Exclusão de clínica ---------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.exclusoes_clinicas (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  clinica_id uuid NOT NULL,
  nome text NOT NULL,
  slug text NOT NULL,
  backup_em timestamptz NOT NULL,
  linhas_apagadas integer NOT NULL,
  usuario_id uuid,
  usuario_email text,
  em timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.exclusoes_clinicas ENABLE ROW LEVEL SECURITY;
-- Sem política: só o servidor lê.
REVOKE ALL ON public.exclusoes_clinicas FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS exclusoes_clinicas_imutavel ON public.exclusoes_clinicas;
CREATE TRIGGER exclusoes_clinicas_imutavel BEFORE UPDATE OR DELETE ON public.exclusoes_clinicas
  FOR EACH ROW EXECUTE FUNCTION public.historico_imutavel();

-- Apaga a clínica e devolve os usuários que ficaram sem nenhuma clínica
-- (a rota do servidor apaga essas contas do Auth e os arquivos do Storage).
CREATE OR REPLACE FUNCTION public.excluir_clinica(p_id uuid, p_usuario_id uuid, p_usuario_email text)
RETURNS TABLE (usuario_sem_clinica uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_clinica record;
  v_backup timestamptz;
  v_usuarios uuid[];
  v_tabelas text[];
  v_tabela text;
  v_pendentes text[];
  v_apagou boolean;
  v_n integer;
  v_total integer := 0;
  v_erro text;
BEGIN
  SELECT * INTO v_clinica FROM clinicas WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'clínica não encontrada';
  END IF;
  IF v_clinica.slug = 'hgsodonto' THEN
    RAISE EXCEPTION 'a clínica principal (hgsodonto) não pode ser excluída';
  END IF;
  IF v_clinica.status NOT IN ('cancelada', 'suspensa') THEN
    RAISE EXCEPTION 'cancele ou suspenda a clínica antes de excluir';
  END IF;
  SELECT max(em) INTO v_backup FROM backups_desenvolvedor WHERE clinica_id = p_id;
  IF v_backup IS NULL OR v_backup < now() - interval '24 hours' THEN
    RAISE EXCEPTION 'baixe um backup da clínica antes de excluir (exigido nas últimas 24 horas)';
  END IF;

  SELECT coalesce(array_agg(user_id), '{}') INTO v_usuarios FROM clinica_usuarios WHERE clinica_id = p_id;

  -- Libera a exclusão só nesta transação, sem gravar histórico da limpeza.
  PERFORM set_config('sorrigo.permitir_exclusao', 'on', true);
  PERFORM set_config('sorrigo.manter_historico', 'off', true);

  -- Todas as tabelas com clinica_id, menos os registros que precisam sobreviver.
  SELECT array_agg(format('%I.%I', c.table_schema, c.table_name))
    INTO v_tabelas
    FROM information_schema.columns c
    JOIN information_schema.tables t
      ON t.table_schema = c.table_schema AND t.table_name = c.table_name AND t.table_type = 'BASE TABLE'
   WHERE c.table_schema = 'public' AND c.column_name = 'clinica_id'
     AND c.table_name NOT IN ('clinicas', 'clinica_usuarios', 'acoes_desenvolvedor', 'exclusoes_clinicas');

  -- Apaga em passadas: uma tabela que ainda é referenciada por outra tenta de novo na próxima.
  v_pendentes := coalesce(v_tabelas, '{}');
  LOOP
    EXIT WHEN cardinality(v_pendentes) = 0;
    v_apagou := false;
    v_tabelas := v_pendentes;
    v_pendentes := '{}';
    FOREACH v_tabela IN ARRAY v_tabelas LOOP
      BEGIN
        EXECUTE format('DELETE FROM %s WHERE clinica_id = $1', v_tabela) USING p_id;
        GET DIAGNOSTICS v_n = ROW_COUNT;
        v_total := v_total + v_n;
        v_apagou := true;
      EXCEPTION WHEN foreign_key_violation THEN
        v_pendentes := v_pendentes || v_tabela;
        v_erro := SQLERRM;
      END;
    END LOOP;
    IF NOT v_apagou THEN
      RAISE EXCEPTION 'não foi possível apagar % (%)', array_to_string(v_pendentes, ', '), v_erro;
    END IF;
  END LOOP;

  DELETE FROM clinica_usuarios WHERE clinica_id = p_id;
  DELETE FROM clinicas WHERE id = p_id;

  INSERT INTO exclusoes_clinicas (clinica_id, nome, slug, backup_em, linhas_apagadas, usuario_id, usuario_email)
  VALUES (p_id, v_clinica.nome, v_clinica.slug, v_backup, v_total, p_usuario_id, p_usuario_email);
  INSERT INTO acoes_desenvolvedor (clinica_id, acao, detalhes, usuario_id, usuario_email)
  VALUES (p_id, 'excluir_clinica',
          jsonb_build_object('nome', v_clinica.nome, 'slug', v_clinica.slug, 'linhas', v_total),
          p_usuario_id, p_usuario_email);

  RETURN QUERY
    SELECT u FROM unnest(v_usuarios) AS u
     WHERE NOT EXISTS (SELECT 1 FROM clinica_usuarios cu WHERE cu.user_id = u);
END;
$$;
REVOKE EXECUTE ON FUNCTION public.excluir_clinica(uuid, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.excluir_clinica(uuid, uuid, text) TO service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
