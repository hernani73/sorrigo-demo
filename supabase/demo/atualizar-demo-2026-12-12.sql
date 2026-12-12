-- GERADO por supabase/demo/montar-sql.sh — não edite à mão.
-- Rode UMA vez no SQL Editor do projeto Supabase da DEMONSTRAÇÃO (atualização de 12/12/2026).

-- ===== 20261212_guarda_prontuario.sql =====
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
DROP POLICY IF EXISTS "Equipe consulta" ON public.backups_desenvolvedor;
CREATE POLICY "Equipe consulta" ON public.backups_desenvolvedor
  FOR SELECT TO authenticated USING (public.is_membro(auth.uid(), clinica_id));
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.backups_desenvolvedor FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS backups_desenvolvedor_imutavel ON public.backups_desenvolvedor;
DROP TRIGGER IF EXISTS backups_desenvolvedor_imutavel ON public.backups_desenvolvedor;
CREATE TRIGGER backups_desenvolvedor_imutavel BEFORE UPDATE OR DELETE ON public.backups_desenvolvedor
  FOR EACH ROW EXECUTE FUNCTION public.historico_imutavel();

NOTIFY pgrst, 'reload schema';

COMMIT;

-- ===== 20261213_exclusao_definitiva_opcional.sql =====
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
DROP POLICY IF EXISTS "Equipe consulta" ON public.exclusoes_pacientes;
CREATE POLICY "Equipe consulta" ON public.exclusoes_pacientes
  FOR SELECT TO authenticated USING (public.is_membro(auth.uid(), clinica_id));
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.exclusoes_pacientes FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS exclusoes_pacientes_imutavel ON public.exclusoes_pacientes;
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

-- ===== 20261214_assinatura_digital.sql =====
-- Assinatura digital: o paciente assina na aprovação do orçamento (desenho + data/hora + IP).
ALTER TABLE public.orcamentos ADD COLUMN IF NOT EXISTS assinatura_paciente text;
ALTER TABLE public.orcamentos ADD COLUMN IF NOT EXISTS assinado_em timestamptz;
ALTER TABLE public.orcamentos ADD COLUMN IF NOT EXISTS assinatura_ip text;
NOTIFY pgrst, 'reload schema';

-- ===== 20261215_memed.sql =====
-- Integração Memed (prescrição digital): dados do prescritor exigidos no cadastro dele na Memed.
-- O token do prescritor devolvido pela Memed fica guardado (só a equipe lê, como o resto da tabela).
ALTER TABLE public.profissionais ADD COLUMN IF NOT EXISTS cpf text;
ALTER TABLE public.profissionais ADD COLUMN IF NOT EXISTS data_nascimento date;
ALTER TABLE public.profissionais ADD COLUMN IF NOT EXISTS cidade text;
ALTER TABLE public.profissionais ADD COLUMN IF NOT EXISTS uf text;
ALTER TABLE public.profissionais ADD COLUMN IF NOT EXISTS memed_token text;
NOTIFY pgrst, 'reload schema';

-- ===== 20261216_memed_prescricoes.sql =====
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
DROP POLICY IF EXISTS "Equipe consulta" ON public.prescricoes_memed;
CREATE POLICY "Equipe consulta" ON public.prescricoes_memed
  FOR SELECT TO authenticated USING (public.is_membro(auth.uid(), clinica_id));
-- Só as rotas do servidor gravam.
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.prescricoes_memed FROM PUBLIC, anon, authenticated;

NOTIFY pgrst, 'reload schema';

-- ===== 20261217_profissional_sexo.sql =====
-- Sexo do profissional: define o tratamento "Dr." ou "Dra." nos documentos.
ALTER TABLE public.profissionais ADD COLUMN IF NOT EXISTS sexo text CHECK (sexo IN ('Feminino', 'Masculino'));

-- ===== 20261218_retornos.sql =====
-- Retornos programados: quando cada paciente deve voltar (revisão, profilaxia,
-- manutenção...). A tela Retornos separa atrasados, próximos e já agendados.
--
-- A tabela retornos já existe onde o backup do Easy Dental foi importado (ano, mês,
-- compareceu): ela ganha as colunas novas e os registros antigos são preenchidos a
-- partir desses campos. Nada é apagado. Rodar no SQL Editor. Idempotente.

BEGIN;

CREATE TABLE IF NOT EXISTS public.retornos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  clinica_id uuid NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
  id_easydental text,
  paciente_id uuid REFERENCES public.pacientes(id) ON DELETE CASCADE,
  paciente_nome text,
  ano integer,
  mes integer,
  motivo text,
  compareceu boolean NOT NULL DEFAULT false,
  prestador text,
  criado_em timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.retornos
  ADD COLUMN IF NOT EXISTS previsto_para date,
  ADD COLUMN IF NOT EXISTS status text,
  ADD COLUMN IF NOT EXISTS contatado_em timestamptz;

UPDATE public.retornos
   SET previsto_para = CASE
         WHEN ano BETWEEN 1900 AND 2999 AND mes BETWEEN 1 AND 12 THEN make_date(ano, mes, 1)
         ELSE criado_em::date
       END
 WHERE previsto_para IS NULL;

UPDATE public.retornos
   SET status = CASE WHEN compareceu THEN 'CONCLUIDO' ELSE 'PENDENTE' END
 WHERE status IS NULL;

ALTER TABLE public.retornos
  ALTER COLUMN previsto_para SET DEFAULT CURRENT_DATE,
  ALTER COLUMN previsto_para SET NOT NULL,
  ALTER COLUMN status SET DEFAULT 'PENDENTE',
  ALTER COLUMN status SET NOT NULL;

ALTER TABLE public.retornos DROP CONSTRAINT IF EXISTS retornos_status_check;
ALTER TABLE public.retornos ADD CONSTRAINT retornos_status_check
  CHECK (status IN ('PENDENTE', 'CONCLUIDO', 'DISPENSADO'));

CREATE INDEX IF NOT EXISTS retornos_paciente
  ON public.retornos (paciente_id);
CREATE INDEX IF NOT EXISTS retornos_clinica_status
  ON public.retornos (clinica_id, status, previsto_para);

DROP TRIGGER IF EXISTS set_clinica_id ON public.retornos;
DROP TRIGGER IF EXISTS set_clinica_id ON public.retornos;
CREATE TRIGGER set_clinica_id
  BEFORE INSERT ON public.retornos
  FOR EACH ROW EXECUTE FUNCTION public.preencher_clinica_id();

ALTER TABLE public.retornos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.retornos FROM anon;
DROP POLICY IF EXISTS "Somente equipe" ON public.retornos;
DROP POLICY IF EXISTS "Somente equipe" ON public.retornos;
CREATE POLICY "Somente equipe" ON public.retornos FOR ALL TO authenticated
  USING (public.is_membro(auth.uid(), clinica_id))
  WITH CHECK (public.is_membro(auth.uid(), clinica_id));

NOTIFY pgrst, 'reload schema';

COMMIT;

-- ===== 20261219_protese.sql =====
-- Controle de prótese: trabalhos que vão e voltam do laboratório.
-- Aditiva: nada existente é alterado. Rodar UMA vez no SQL Editor do projeto.

BEGIN;

CREATE TABLE IF NOT EXISTS public.trabalhos_protese (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  clinica_id uuid REFERENCES public.clinicas(id),
  paciente_id uuid NOT NULL REFERENCES public.pacientes(id) ON DELETE CASCADE,
  tipo text NOT NULL,
  dentes text,
  cor text,
  laboratorio text,
  status text NOT NULL DEFAULT 'A_ENVIAR'
    CHECK (status IN ('A_ENVIAR', 'NO_LABORATORIO', 'RECEBIDO', 'INSTALADO', 'CANCELADO')),
  enviado_em date,
  previsto_para date,
  instalado_em date,
  custo numeric(10,2) CHECK (custo IS NULL OR custo >= 0),
  observacoes text,
  criado_em timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS trabalhos_protese_paciente
  ON public.trabalhos_protese (paciente_id);
CREATE INDEX IF NOT EXISTS trabalhos_protese_clinica_status
  ON public.trabalhos_protese (clinica_id, status);

DROP TRIGGER IF EXISTS trabalhos_protese_clinica ON public.trabalhos_protese;
DROP TRIGGER IF EXISTS trabalhos_protese_clinica ON public.trabalhos_protese;
CREATE TRIGGER trabalhos_protese_clinica
  BEFORE INSERT ON public.trabalhos_protese
  FOR EACH ROW EXECUTE FUNCTION public.preencher_clinica_id();

ALTER TABLE public.trabalhos_protese ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Somente equipe" ON public.trabalhos_protese;
DROP POLICY IF EXISTS "Somente equipe" ON public.trabalhos_protese;
CREATE POLICY "Somente equipe" ON public.trabalhos_protese FOR ALL TO authenticated
  USING (public.is_membro(auth.uid(), clinica_id))
  WITH CHECK (public.is_membro(auth.uid(), clinica_id));

COMMIT;

-- ===== 20261220_admin_desenvolvedor.sql =====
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
DROP POLICY IF EXISTS "Equipe consulta" ON public.acoes_desenvolvedor;
CREATE POLICY "Equipe consulta" ON public.acoes_desenvolvedor
  FOR SELECT TO authenticated USING (public.is_membro(auth.uid(), clinica_id));
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.acoes_desenvolvedor FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS acoes_desenvolvedor_imutavel ON public.acoes_desenvolvedor;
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

-- ===== 20261221_unidades.sql =====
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
DROP TRIGGER IF EXISTS set_clinica_id ON public.unidades;
CREATE TRIGGER set_clinica_id BEFORE INSERT ON public.unidades
  FOR EACH ROW EXECUTE FUNCTION public.preencher_clinica_id();

ALTER TABLE public.unidades ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Somente equipe" ON public.unidades;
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

-- ===== 20261222_lgpd_termos_aviso_privacidade.sql =====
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

-- ===== 20261223_cpf_unico_por_clinica.sql =====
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

-- ===== 20261224_dados_contrato_documentos.sql =====
-- Dados para o contrato e o termo de consentimento (TCLE) saírem preenchidos do cadastro.
ALTER TABLE public.pacientes ADD COLUMN IF NOT EXISTS rg text;
ALTER TABLE public.pacientes ADD COLUMN IF NOT EXISTS responsavel_nome text;
ALTER TABLE public.pacientes ADD COLUMN IF NOT EXISTS responsavel_rg text;
ALTER TABLE public.pacientes ADD COLUMN IF NOT EXISTS responsavel_cpf text;

ALTER TABLE public.profissionais ADD COLUMN IF NOT EXISTS rg text;
ALTER TABLE public.profissionais ADD COLUMN IF NOT EXISTS endereco text;
ALTER TABLE public.profissionais ADD COLUMN IF NOT EXISTS cep text;

-- ===== 20261225_cep_paciente.sql =====
-- CEP do paciente (preenche o endereço automaticamente e entra no contrato/TCLE).
ALTER TABLE public.pacientes ADD COLUMN IF NOT EXISTS cep text;

-- ===== 20261226_endereco_clinica.sql =====
-- Endereço próprio da clínica (usado no contrato e no TCLE quando o profissional não tem consultório cadastrado).
ALTER TABLE public.clinicas ADD COLUMN IF NOT EXISTS cep text;
ALTER TABLE public.clinicas ADD COLUMN IF NOT EXISTS endereco text;
ALTER TABLE public.clinicas ADD COLUMN IF NOT EXISTS cidade text;
ALTER TABLE public.clinicas ADD COLUMN IF NOT EXISTS uf text;

-- ===== 20261227_endereco_detalhado.sql =====
-- Endereço em campos separados (número, complemento, bairro) para paciente, profissional e clínica.
-- Cidade e UF passam a existir também no paciente.
ALTER TABLE public.pacientes ADD COLUMN IF NOT EXISTS numero text;
ALTER TABLE public.pacientes ADD COLUMN IF NOT EXISTS complemento text;
ALTER TABLE public.pacientes ADD COLUMN IF NOT EXISTS bairro text;
ALTER TABLE public.pacientes ADD COLUMN IF NOT EXISTS cidade text;
ALTER TABLE public.pacientes ADD COLUMN IF NOT EXISTS uf text;

ALTER TABLE public.profissionais ADD COLUMN IF NOT EXISTS numero text;
ALTER TABLE public.profissionais ADD COLUMN IF NOT EXISTS complemento text;
ALTER TABLE public.profissionais ADD COLUMN IF NOT EXISTS bairro text;

ALTER TABLE public.clinicas ADD COLUMN IF NOT EXISTS numero text;
ALTER TABLE public.clinicas ADD COLUMN IF NOT EXISTS complemento text;
ALTER TABLE public.clinicas ADD COLUMN IF NOT EXISTS bairro text;

-- ===== 20261228_limite_cadastro.sql =====
-- Limite de cadastros de clínica por IP (rota /api/clinicas/cadastrar), contra criação
-- de contas em massa. Guarda só um HMAC do IP (não o IP) e o momento da tentativa;
-- a própria rota apaga o que tem mais de 24 horas.
--
-- Só o servidor (service_role) lê e grava: RLS ligado e nenhuma policy para anon ou
-- authenticated. Enquanto esta migration não rodar, a rota usa um limite em memória.
-- Rodar no SQL Editor. Idempotente.

BEGIN;

CREATE TABLE IF NOT EXISTS public.tentativas_cadastro (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  ip_hash text NOT NULL,
  criado_em timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS tentativas_cadastro_ip_criado
  ON public.tentativas_cadastro (ip_hash, criado_em);

ALTER TABLE public.tentativas_cadastro ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.tentativas_cadastro FROM anon, authenticated;

COMMIT;

-- ===== 20261229_protecao_de_dados.sql =====
-- Proteção de dados (LGPD, art. 46): segundo fator no banco, papéis por função,
-- registro de quem consulta o prontuário.
--
-- O QUE MUDA
-- 1) Segundo fator (MFA/TOTP do Supabase Auth): para clínicas com exige_dois_fatores
--    (padrão: sim), os dados só aparecem para sessões que confirmaram o código (aal2).
--    A checagem fica dentro de is_membro/is_membro_com_plano, então vale para todas as
--    políticas que já usam essas funções, inclusive o Storage.
-- 2) Papéis: admin, dentista e recepcao (antes: admin e equipe).
--    - admin: tudo, como hoje.
--    - dentista: tudo, menos as ações de admin (mesmo acesso que "equipe" tinha).
--    - recepcao: agenda, cadastro, orçamentos, financeiro, CRM, estoque etc.;
--      vê o odontograma (precisa dele para orçar) mas não altera;
--      NÃO vê anamnese, exames/imagens, prescrições nem o histórico do prontuário.
--    Quem era "equipe" vira "dentista" (ninguém perde acesso ao aplicar). Depois,
--    marque como "recepcao" quem não é da área clínica.
-- 3) acessos_prontuario: quem abriu ou exportou o prontuário de qual paciente e quando.
--    Só ids, e-mail de quem acessou e o tipo de acesso; nenhum dado de saúde.
--    Só o admin da clínica consulta. Ninguém edita nem apaga.
--
-- ORDEM PARA APLICAR (importante)
--   a) Publique primeiro a versão do app deste PR: ela pede o cadastro do segundo fator
--      no próximo login e funciona com ou sem esta migração.
--   b) Rode esta migração no STAGING, faça o teste do rodapé, e só então na produção.
--   Se rodar a migração antes do app novo, quem estiver com o app antigo aberto deixa
--   de ver os dados (a sessão dele não tem o segundo fator).
--
-- Para desligar o segundo fator de uma clínica (ex.: emergência):
--   UPDATE public.clinicas SET exige_dois_fatores = false WHERE slug = '...';

BEGIN;

-- 1) Segundo fator --------------------------------------------------------------

ALTER TABLE public.clinicas
  ADD COLUMN IF NOT EXISTS exige_dois_fatores boolean NOT NULL DEFAULT true;

-- A sessão do usuário logado cumpre a exigência de segundo fator desta clínica?
-- aal2 = entrou com senha + código do aplicativo autenticador.
CREATE OR REPLACE FUNCTION public.sessao_cumpre_dois_fatores(_clinica_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
      OR NOT coalesce((SELECT exige_dois_fatores FROM public.clinicas WHERE id = _clinica_id), true)
$$;

GRANT EXECUTE ON FUNCTION public.sessao_cumpre_dois_fatores(uuid) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.sessao_cumpre_dois_fatores(uuid) FROM anon, PUBLIC;

-- is_membro: igual à da Fase 3 + segundo fator quando quem pergunta é o próprio
-- usuário logado (é o caso de todas as políticas: is_membro(auth.uid(), ...)).
-- As rotas do servidor chamam com a service_role (auth.uid() nulo): para elas nada
-- muda, e a própria rota confere o segundo fator no token (src/lib/equipe.ts).
CREATE OR REPLACE FUNCTION public.is_membro(_user_id uuid, _clinica_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.clinica_usuarios cu
    JOIN public.clinicas c ON c.id = cu.clinica_id
    WHERE cu.user_id = _user_id AND cu.clinica_id = _clinica_id AND cu.ativo
      AND (
        c.status IN ('ativa', 'atrasada')
        OR (c.status = 'trial' AND (c.trial_ends_at IS NULL OR c.trial_ends_at > now()))
      )
  )
  AND (_user_id IS DISTINCT FROM auth.uid() OR public.sessao_cumpre_dois_fatores(_clinica_id))
$$;

CREATE OR REPLACE FUNCTION public.is_membro_com_plano(_user_id uuid, _clinica_id uuid, _planos text[])
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.clinica_usuarios cu
    JOIN public.clinicas c ON c.id = cu.clinica_id
    WHERE cu.user_id = _user_id
      AND cu.clinica_id = _clinica_id
      AND cu.ativo
      AND c.plano = ANY (_planos)
  )
  AND (_user_id IS DISTINCT FROM auth.uid() OR public.sessao_cumpre_dois_fatores(_clinica_id))
$$;

-- O servidor pergunta se o usuário precisa do segundo fator (alguma clínica dele exige).
CREATE OR REPLACE FUNCTION public.usuario_exige_dois_fatores(_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.clinica_usuarios cu
    JOIN public.clinicas c ON c.id = cu.clinica_id
    WHERE cu.user_id = _user_id AND cu.ativo AND c.exige_dois_fatores
  )
$$;
REVOKE EXECUTE ON FUNCTION public.usuario_exige_dois_fatores(uuid) FROM anon, authenticated, PUBLIC;
GRANT EXECUTE ON FUNCTION public.usuario_exige_dois_fatores(uuid) TO service_role;

-- 2) Papéis -----------------------------------------------------------------------

DO $$
DECLARE r record;
BEGIN
  -- Remove a regra antiga (admin/equipe), seja qual for o nome dela.
  FOR r IN
    SELECT conname FROM pg_constraint
    WHERE conrelid = 'public.clinica_usuarios'::regclass AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%papel%'
  LOOP
    EXECUTE format('ALTER TABLE public.clinica_usuarios DROP CONSTRAINT %I', r.conname);
  END LOOP;
END $$;

UPDATE public.clinica_usuarios SET papel = 'dentista' WHERE papel = 'equipe';

ALTER TABLE public.clinica_usuarios
  ADD CONSTRAINT clinica_usuarios_papel_check CHECK (papel IN ('admin', 'dentista', 'recepcao'));
-- Quem entra sem papel definido começa com o menor acesso.
ALTER TABLE public.clinica_usuarios ALTER COLUMN papel SET DEFAULT 'recepcao';

-- Membro (com segundo fator) que pode ver dados clínicos: admin ou dentista.
CREATE OR REPLACE FUNCTION public.pode_ver_clinico(_user_id uuid, _clinica_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.is_membro(_user_id, _clinica_id)
     AND EXISTS (
       SELECT 1 FROM public.clinica_usuarios
       WHERE user_id = _user_id AND clinica_id = _clinica_id AND ativo
         AND papel IN ('admin', 'dentista')
     )
$$;

-- Membro (com segundo fator) que é admin da clínica.
CREATE OR REPLACE FUNCTION public.e_admin_da_clinica(_user_id uuid, _clinica_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.is_membro(_user_id, _clinica_id)
     AND EXISTS (
       SELECT 1 FROM public.clinica_usuarios
       WHERE user_id = _user_id AND clinica_id = _clinica_id AND ativo AND papel = 'admin'
     )
$$;

GRANT EXECUTE ON FUNCTION public.pode_ver_clinico(uuid, uuid), public.e_admin_da_clinica(uuid, uuid)
  TO authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.pode_ver_clinico(uuid, uuid), public.e_admin_da_clinica(uuid, uuid)
  FROM anon, PUBLIC;

-- Tabelas só da área clínica: tira TODAS as políticas atuais (políticas se somam,
-- então uma antiga esquecida liberaria o acesso) e cria a nova.
DO $$
DECLARE
  t text;
  pol record;
  tabelas_tudo text[] := ARRAY['anamneses', 'exames_idoc', 'exames_idoc_backup_fase1', 'pacientes_excluidos'];
  tabelas_leitura text[] := ARRAY['prontuario_historico', 'prescricoes_memed'];
BEGIN
  FOREACH t IN ARRAY tabelas_tudo || tabelas_leitura || ARRAY['odontograma_registros'] LOOP
    IF to_regclass('public.' || t) IS NULL THEN
      RAISE NOTICE 'tabela % não existe, pulando', t;
      CONTINUE;
    END IF;
    FOR pol IN SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = t LOOP
      EXECUTE format('DROP POLICY %I ON public.%I', pol.policyname, t);
    END LOOP;
  END LOOP;

  FOREACH t IN ARRAY tabelas_tudo LOOP
    IF to_regclass('public.' || t) IS NULL THEN CONTINUE; END IF;
    EXECUTE format(
      'CREATE POLICY "Somente área clínica" ON public.%I FOR ALL TO authenticated '
      'USING (public.pode_ver_clinico(auth.uid(), clinica_id)) '
      'WITH CHECK (public.pode_ver_clinico(auth.uid(), clinica_id))', t);
  END LOOP;

  -- Só leitura (quem grava é o gatilho ou a rota do servidor).
  FOREACH t IN ARRAY tabelas_leitura LOOP
    IF to_regclass('public.' || t) IS NULL THEN CONTINUE; END IF;
    EXECUTE format(
      'CREATE POLICY "Área clínica consulta" ON public.%I FOR SELECT TO authenticated '
      'USING (public.pode_ver_clinico(auth.uid(), clinica_id))', t);
  END LOOP;
END $$;

-- Odontograma: toda a equipe vê (orçamentos, painel, retornos); só a área clínica altera.
DROP POLICY IF EXISTS "Equipe consulta" ON public.odontograma_registros;
CREATE POLICY "Equipe consulta" ON public.odontograma_registros
  FOR SELECT TO authenticated USING (public.is_membro(auth.uid(), clinica_id));
DROP POLICY IF EXISTS "Área clínica inclui" ON public.odontograma_registros;
CREATE POLICY "Área clínica inclui" ON public.odontograma_registros
  FOR INSERT TO authenticated WITH CHECK (public.pode_ver_clinico(auth.uid(), clinica_id));
DROP POLICY IF EXISTS "Área clínica altera" ON public.odontograma_registros;
CREATE POLICY "Área clínica altera" ON public.odontograma_registros
  FOR UPDATE TO authenticated
  USING (public.pode_ver_clinico(auth.uid(), clinica_id))
  WITH CHECK (public.pode_ver_clinico(auth.uid(), clinica_id));
DROP POLICY IF EXISTS "Área clínica apaga" ON public.odontograma_registros;
CREATE POLICY "Área clínica apaga" ON public.odontograma_registros
  FOR DELETE TO authenticated USING (public.pode_ver_clinico(auth.uid(), clinica_id));

-- Arquivos: fotos de identificação (fotos_pacientes) seguem para toda a equipe;
-- exames e radiografias (bucket exames) só para a área clínica.
-- _estrito = true (envio/gravação): exige o prefixo clinica_id/ no caminho.
-- _estrito = false (leitura/apagar): aceita também os arquivos antigos sem prefixo,
-- que pertencem à clínica #1 (mesma regra da Fase 2b).
CREATE OR REPLACE FUNCTION public.pode_usar_arquivo(_bucket text, _name text, _estrito boolean)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE c uuid := public.clinica_do_caminho(_name);
BEGIN
  IF c IS NULL THEN
    IF _estrito THEN RETURN false; END IF;
    c := (SELECT id FROM public.clinicas WHERE slug = 'hgsodonto');
    IF c IS NULL THEN RETURN false; END IF;
  END IF;
  IF _bucket = 'exames' THEN
    RETURN public.pode_ver_clinico(auth.uid(), c);
  END IF;
  RETURN public.is_membro(auth.uid(), c);
END $$;

GRANT EXECUTE ON FUNCTION public.pode_usar_arquivo(text, text, boolean) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.pode_usar_arquivo(text, text, boolean) FROM anon, PUBLIC;

DO $$
DECLARE pol record;
BEGIN
  FOR pol IN
    SELECT policyname FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects'
      AND (coalesce(qual, '') || coalesce(with_check, '')) ~ '(fotos_pacientes|exames)'
  LOOP
    EXECUTE format('DROP POLICY %I ON storage.objects', pol.policyname);
  END LOOP;
END $$;

DROP POLICY IF EXISTS "Equipe lê arquivos da clínica" ON storage.objects;
CREATE POLICY "Equipe lê arquivos da clínica" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id IN ('fotos_pacientes', 'exames') AND public.pode_usar_arquivo(bucket_id, name, false));

DROP POLICY IF EXISTS "Equipe envia arquivos da clínica" ON storage.objects;
CREATE POLICY "Equipe envia arquivos da clínica" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id IN ('fotos_pacientes', 'exames') AND public.pode_usar_arquivo(bucket_id, name, true));

DROP POLICY IF EXISTS "Equipe altera arquivos da clínica" ON storage.objects;
CREATE POLICY "Equipe altera arquivos da clínica" ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id IN ('fotos_pacientes', 'exames') AND public.pode_usar_arquivo(bucket_id, name, false))
  WITH CHECK (bucket_id IN ('fotos_pacientes', 'exames') AND public.pode_usar_arquivo(bucket_id, name, true));

DROP POLICY IF EXISTS "Equipe apaga arquivos da clínica" ON storage.objects;
CREATE POLICY "Equipe apaga arquivos da clínica" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id IN ('fotos_pacientes', 'exames') AND public.pode_usar_arquivo(bucket_id, name, false));

-- 3) Registro de acessos ao prontuário ---------------------------------------------

CREATE TABLE IF NOT EXISTS public.acessos_prontuario (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  clinica_id uuid NOT NULL,
  paciente_id uuid NOT NULL,
  usuario_id uuid,
  usuario_email text,
  acao text NOT NULL CHECK (acao IN ('consulta', 'exportacao')),
  em timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS acessos_prontuario_paciente_idx
  ON public.acessos_prontuario (paciente_id, em DESC);
CREATE INDEX IF NOT EXISTS acessos_prontuario_usuario_idx
  ON public.acessos_prontuario (usuario_id, paciente_id, acao, em DESC);

ALTER TABLE public.acessos_prontuario ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admin consulta" ON public.acessos_prontuario;
DROP POLICY IF EXISTS "Admin consulta" ON public.acessos_prontuario;
CREATE POLICY "Admin consulta" ON public.acessos_prontuario
  FOR SELECT TO authenticated USING (public.e_admin_da_clinica(auth.uid(), clinica_id));

-- Grava só pela função abaixo (navegador) ou pela service_role (rotas do servidor).
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.acessos_prontuario FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.acessos_prontuario TO authenticated;
GRANT ALL ON public.acessos_prontuario TO service_role;

DROP TRIGGER IF EXISTS acessos_prontuario_imutavel ON public.acessos_prontuario;
DROP TRIGGER IF EXISTS acessos_prontuario_imutavel ON public.acessos_prontuario;
CREATE TRIGGER acessos_prontuario_imutavel BEFORE UPDATE OR DELETE ON public.acessos_prontuario
  FOR EACH ROW EXECUTE FUNCTION public.historico_imutavel();

-- Chamada pelo app ao abrir a ficha do paciente. Só registra para quem é membro da
-- clínica do paciente; ignora repetições do mesmo usuário no mesmo paciente em 10 min
-- (o app recarrega a ficha a cada navegação).
CREATE OR REPLACE FUNCTION public.registrar_acesso_prontuario(_paciente_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  c uuid;
  u uuid := auth.uid();
BEGIN
  IF u IS NULL THEN RETURN; END IF;
  SELECT clinica_id INTO c FROM public.pacientes WHERE id = _paciente_id;
  IF c IS NULL OR NOT public.is_membro(u, c) THEN RETURN; END IF;
  IF EXISTS (
    SELECT 1 FROM public.acessos_prontuario
    WHERE usuario_id = u AND paciente_id = _paciente_id AND acao = 'consulta'
      AND em > now() - interval '10 minutes'
  ) THEN
    RETURN;
  END IF;
  INSERT INTO public.acessos_prontuario (clinica_id, paciente_id, usuario_id, usuario_email, acao)
  VALUES (c, _paciente_id, u, auth.jwt() ->> 'email', 'consulta');
END $$;

GRANT EXECUTE ON FUNCTION public.registrar_acesso_prontuario(uuid) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.registrar_acesso_prontuario(uuid) FROM anon, PUBLIC;

NOTIFY pgrst, 'reload schema';

COMMIT;

-- =====================================================================
-- Teste (rode no STAGING, fora desta transação). Use o app ou o PostgREST com o
-- token de cada usuário.
--
-- A) Isolamento entre duas clínicas (o teste da Fase 2, agora com segundo fator):
--    1. Crie a clínica B e um usuário B admin dela (ver rodapé da 20261203).
--    2. Cadastre um paciente em cada clínica.
--    3. Entre como B, cadastre o segundo fator e confira: só aparecem pacientes da B,
--       em pacientes, odontograma, anamnese, exames, financeiro e agenda.
--    4. Entre como A (Dr. Hernani): continua vendo tudo da clínica A e nada da B.
--
-- B) Segundo fator: com a sessão só de senha (aal1), GET /rest/v1/pacientes devolve
--    lista vazia. Depois do código (aal2), devolve os pacientes.
--
-- C) Papéis: crie o usuário R na clínica A com papel 'recepcao'.
--    - vê pacientes, agenda, orçamentos, financeiro e o odontograma;
--    - anamneses, exames_idoc, prontuario_historico e prescricoes_memed voltam vazios;
--    - tentar gravar em anamneses ou odontograma_registros dá erro de permissão;
--    - abrir um arquivo do bucket exames falha; a foto do paciente abre.
--
-- D) Registro de acesso: abra a ficha de um paciente como R e depois como A.
--    SELECT * FROM public.acessos_prontuario ORDER BY em DESC LIMIT 5;
--    -> duas linhas 'consulta' (R e A). Como R, a tabela volta vazia (só admin vê).
--    UPDATE/DELETE nela devem falhar.
-- =====================================================================

-- ===== 80_permissoes.sql =====
-- Demonstração: permissões básicas das tabelas criadas pelas migrations.
-- Projetos novos do Supabase não dão acesso automático às tabelas novas para os
-- papéis da API. Quem pode ver o quê continua decidido pelas regras de acesso
-- (RLS: só a equipe); aqui só se libera o uso das tabelas pela API.

BEGIN;

GRANT USAGE ON SCHEMA public TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated, service_role;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_staff(uuid) TO authenticated;
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;

COMMIT;

-- ===== 85_clinica_demo.sql =====
-- Demonstração: a clínica única, fictícia, com todos os recursos liberados.
UPDATE public.clinicas
   SET nome = 'Clínica Demonstração', plano = 'sistema_site', status = 'ativa', trial_ends_at = NULL
 WHERE slug = 'hgsodonto';

-- O servidor (service_role) confere o acesso por estas funções; projetos novos do
-- Supabase não liberam isso sozinhos.
GRANT EXECUTE ON FUNCTION public.tem_acesso(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.is_membro(uuid, uuid) TO service_role;

-- Unidades fictícias da demonstração (a migration de unidades copia as da clínica real).
DELETE FROM public.unidades
 WHERE nome = 'Jardim Nova Manchest'
   AND clinica_id = (SELECT id FROM public.clinicas WHERE slug = 'hgsodonto');
INSERT INTO public.unidades (clinica_id, nome)
SELECT c.id, u.nome
  FROM public.clinicas c
 CROSS JOIN (VALUES ('Clínica Principal'), ('Unidade Centro')) AS u(nome)
 WHERE c.slug = 'hgsodonto'
ON CONFLICT (clinica_id, nome) DO NOTHING;

SELECT public.demo_popular();
