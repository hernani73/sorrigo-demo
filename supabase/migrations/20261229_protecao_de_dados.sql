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
CREATE POLICY "Equipe consulta" ON public.odontograma_registros
  FOR SELECT TO authenticated USING (public.is_membro(auth.uid(), clinica_id));
CREATE POLICY "Área clínica inclui" ON public.odontograma_registros
  FOR INSERT TO authenticated WITH CHECK (public.pode_ver_clinico(auth.uid(), clinica_id));
CREATE POLICY "Área clínica altera" ON public.odontograma_registros
  FOR UPDATE TO authenticated
  USING (public.pode_ver_clinico(auth.uid(), clinica_id))
  WITH CHECK (public.pode_ver_clinico(auth.uid(), clinica_id));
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

CREATE POLICY "Equipe lê arquivos da clínica" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id IN ('fotos_pacientes', 'exames') AND public.pode_usar_arquivo(bucket_id, name, false));

CREATE POLICY "Equipe envia arquivos da clínica" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id IN ('fotos_pacientes', 'exames') AND public.pode_usar_arquivo(bucket_id, name, true));

CREATE POLICY "Equipe altera arquivos da clínica" ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id IN ('fotos_pacientes', 'exames') AND public.pode_usar_arquivo(bucket_id, name, false))
  WITH CHECK (bucket_id IN ('fotos_pacientes', 'exames') AND public.pode_usar_arquivo(bucket_id, name, true));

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
CREATE POLICY "Admin consulta" ON public.acessos_prontuario
  FOR SELECT TO authenticated USING (public.e_admin_da_clinica(auth.uid(), clinica_id));

-- Grava só pela função abaixo (navegador) ou pela service_role (rotas do servidor).
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.acessos_prontuario FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.acessos_prontuario TO authenticated;
GRANT ALL ON public.acessos_prontuario TO service_role;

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
