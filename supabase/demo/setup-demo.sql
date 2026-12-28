-- GERADO por supabase/demo/montar-sql.sh — não edite à mão.
-- Rode SÓ em um projeto novo do Supabase criado para a demonstração.

-- ===== 00_base.sql =====
-- Demonstração: tabelas-base do gerenciador.
-- No banco original estas tabelas foram criadas pelo painel do Supabase, antes das
-- migrations. Aqui elas são recriadas com a mesma estrutura, para que um projeto
-- novo do Supabase rode o sistema inteiro. Depois vêm as migrations normais.

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS public.pacientes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome varchar NOT NULL,
  cpf varchar,
  telefone varchar,
  endereco text,
  profissao text,
  data_nascimento date,
  alergias text,
  criado_em timestamptz DEFAULT now(),
  foto_url text,
  email text,
  convenio text,
  area_interesse text,
  observacoes_site text,
  consentimento_lgpd boolean NOT NULL DEFAULT false,
  consentimento_em timestamptz,
  origem text NOT NULL DEFAULT 'manual'
);

CREATE TABLE IF NOT EXISTS public.pacientes_excluidos (
  cpf_hash text PRIMARY KEY,
  excluido_em timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.agendamentos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  paciente_id uuid REFERENCES public.pacientes(id) ON DELETE CASCADE,
  data_consulta date,
  hora_inicio time,
  duracao_minutos integer DEFAULT 30,
  procedimento varchar,
  dentista varchar DEFAULT 'Dr(a). Principal',
  status varchar DEFAULT 'AGENDADO',
  observacoes text,
  criado_em timestamptz DEFAULT now(),
  categoria text DEFAULT 'paciente',
  motivo text,
  assunto text,
  fone_1 text,
  fone_2 text,
  unidade_sala text,
  duracao_min integer DEFAULT 30,
  cor text DEFAULT '#facc15',
  data date,
  paciente_nome text,
  prestador text DEFAULT 'Dr. Hernani',
  unidade text DEFAULT 'Clínica Principal'
);
CREATE INDEX IF NOT EXISTS agendamentos_data ON public.agendamentos (data);

CREATE TABLE IF NOT EXISTS public.odontograma_registros (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  paciente_id uuid REFERENCES public.pacientes(id) ON DELETE CASCADE,
  numero_dente integer NOT NULL,
  face text,
  procedimento text NOT NULL,
  status text DEFAULT 'PLANEJADO',
  valor numeric,
  criado_em timestamptz DEFAULT now()
);
CREATE INDEX IF NOT EXISTS odontograma_registros_paciente ON public.odontograma_registros (paciente_id);

CREATE TABLE IF NOT EXISTS public.financeiro_lancamentos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  paciente_id uuid REFERENCES public.pacientes(id) ON DELETE CASCADE,
  tipo varchar NOT NULL,
  categoria varchar NOT NULL,
  descricao varchar NOT NULL,
  valor numeric NOT NULL,
  forma_pagamento varchar DEFAULT 'PIX',
  status varchar DEFAULT 'PAGO',
  data_vencimento date DEFAULT CURRENT_DATE
);

CREATE TABLE IF NOT EXISTS public.paciente_pagamentos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  paciente_id uuid NOT NULL REFERENCES public.pacientes(id) ON DELETE CASCADE,
  data_pagamento date NOT NULL DEFAULT CURRENT_DATE,
  valor numeric NOT NULL,
  forma_pagamento text NOT NULL,
  parcelas integer DEFAULT 1,
  observacao text
);

CREATE TABLE IF NOT EXISTS public.procedimentos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome text NOT NULL,
  especialidade text NOT NULL,
  valor numeric NOT NULL DEFAULT 0.00,
  ativo boolean DEFAULT true,
  updated_at timestamptz DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.procedimentos_valores (
  procedimento text PRIMARY KEY,
  especialidade text NOT NULL,
  valor numeric NOT NULL DEFAULT 0,
  atualizado_em timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.exames_idoc (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  paciente_id uuid REFERENCES public.pacientes(id) ON DELETE CASCADE,
  titulo varchar NOT NULL,
  tipo varchar,
  dente_relacionado integer,
  url_idoc text,
  imagem_url text,
  data_exame date DEFAULT CURRENT_DATE
);

-- Exclusão completa do paciente (chamada só pelo servidor). As tabelas ligadas ao
-- paciente apagam em cascata.
CREATE OR REPLACE FUNCTION public.excluir_paciente(p_id uuid)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  DELETE FROM public.pacientes WHERE id = p_id;
$$;

GRANT ALL ON ALL TABLES IN SCHEMA public TO authenticated, service_role;

-- Arquivos dos pacientes (privados: a tela gera links temporários).
INSERT INTO storage.buckets (id, name, public)
VALUES ('fotos_pacientes', 'fotos_pacientes', false), ('exames', 'exames', false)
ON CONFLICT (id) DO NOTHING;

COMMIT;

-- ===== 20261120a_acesso_somente_equipe_papeis.sql =====
-- PARTE 1 de 2: papéis da equipe. Rode esta primeiro, sozinha.
-- Depois rode 20261120b_acesso_somente_equipe_regras.sql.
-- Rodar UMA vez no SQL Editor do projeto hgsdental (Supabase → SQL Editor → New query).
--
-- Por quê: hoje qualquer usuário logado enxerga todos os dados. Quando o site
-- souzas-odonto-fisio passar a usar este mesmo banco, pacientes que criarem conta
-- no site também seriam "usuários logados". A partir daqui, só quem tiver papel
-- 'admin' ou 'equipe' em public.user_roles acessa os dados do gerenciador.
--
-- As definições de app_role, user_roles, has_role e is_staff são as mesmas do site
-- (souza-integrated-care/drizzle/migrations/0001_*.sql), para os dois sistemas
-- compartilharem o mesmo controle de papéis.

BEGIN;

-- 1) Papéis -------------------------------------------------------------------

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'app_role' AND typnamespace = 'public'::regnamespace) THEN
    CREATE TYPE public.app_role AS ENUM ('admin', 'equipe');
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.user_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role public.app_role NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, role)
);

GRANT SELECT, INSERT, DELETE ON public.user_roles TO authenticated;
GRANT ALL ON public.user_roles TO service_role;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role)
$$;

CREATE OR REPLACE FUNCTION public.is_staff(_user_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role IN ('admin', 'equipe'))
$$;

GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_staff(uuid) TO authenticated;

DROP POLICY IF EXISTS "Usuário vê os próprios papéis" ON public.user_roles;
DROP POLICY IF EXISTS "Admin vê todos os papéis" ON public.user_roles;
DROP POLICY IF EXISTS "Admin adiciona papéis" ON public.user_roles;
DROP POLICY IF EXISTS "Admin remove papéis de outros" ON public.user_roles;

DROP POLICY IF EXISTS "Usuário vê os próprios papéis" ON public.user_roles;
CREATE POLICY "Usuário vê os próprios papéis" ON public.user_roles
  FOR SELECT TO authenticated USING (user_id = auth.uid());
DROP POLICY IF EXISTS "Admin vê todos os papéis" ON public.user_roles;
CREATE POLICY "Admin vê todos os papéis" ON public.user_roles
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));
DROP POLICY IF EXISTS "Admin adiciona papéis" ON public.user_roles;
CREATE POLICY "Admin adiciona papéis" ON public.user_roles
  FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(), 'admin'));
DROP POLICY IF EXISTS "Admin remove papéis de outros" ON public.user_roles;
CREATE POLICY "Admin remove papéis de outros" ON public.user_roles
  FOR DELETE TO authenticated USING (public.has_role(auth.uid(), 'admin') AND user_id <> auth.uid());

-- Quem já usa o gerenciador hoje vira admin (hoje existe só 1 usuário).
INSERT INTO public.user_roles (user_id, role)
SELECT id, 'admin' FROM auth.users
ON CONFLICT (user_id, role) DO NOTHING;

COMMIT;

-- ===== 20261120b_acesso_somente_equipe_regras.sql =====
-- PARTE 2 de 2: regras de acesso. Rode só depois da parte 1.

BEGIN;

-- 2) Tabelas do gerenciador: só a equipe -------------------------------------
-- Apaga as regras antigas (que liberavam para qualquer logado) e cria uma única
-- regra: lê e escreve quem for da equipe. O servidor (service_role) continua
-- passando por cima das regras, como hoje.

DO $$
DECLARE
  tabela text;
  pol record;
BEGIN
  FOREACH tabela IN ARRAY ARRAY[
    'pacientes', 'pacientes_excluidos', 'agendamentos', 'odontograma_registros',
    'paciente_pagamentos', 'financeiro_lancamentos', 'exames_idoc',
    'exames_idoc_backup_fase1', 'procedimentos', 'procedimentos_valores'
  ]
  LOOP
    IF to_regclass('public.' || tabela) IS NULL THEN
      RAISE NOTICE 'tabela % não existe, pulando', tabela;
      CONTINUE;
    END IF;

    FOR pol IN SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = tabela LOOP
      EXECUTE format('DROP POLICY %I ON public.%I', pol.policyname, tabela);
    END LOOP;

    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tabela);
    EXECUTE format('REVOKE ALL ON public.%I FROM anon', tabela);
    EXECUTE format(
      'CREATE POLICY "Somente equipe" ON public.%I FOR ALL TO authenticated '
      'USING (public.is_staff(auth.uid())) WITH CHECK (public.is_staff(auth.uid()))',
      tabela
    );
  END LOOP;
END $$;

-- Exclusão de paciente: só pelo servidor (rota /api/pacientes/[id]).
DO $$
DECLARE f regprocedure;
BEGIN
  FOR f IN SELECT p.oid::regprocedure FROM pg_proc p
           WHERE p.proname = 'excluir_paciente' AND p.pronamespace = 'public'::regnamespace LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f);
  END LOOP;
END $$;

-- 3) Arquivos (fotos e exames): enviar, trocar e apagar só a equipe -----------
-- Observação: os buckets estão como "public", então quem tiver o link de um
-- arquivo ainda consegue abri-lo. Tornar os buckets privados é um passo à parte.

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

DROP POLICY IF EXISTS "Equipe lê arquivos do gerenciador" ON storage.objects;
CREATE POLICY "Equipe lê arquivos do gerenciador" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id IN ('fotos_pacientes', 'exames') AND public.is_staff(auth.uid()));
DROP POLICY IF EXISTS "Equipe envia arquivos do gerenciador" ON storage.objects;
CREATE POLICY "Equipe envia arquivos do gerenciador" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id IN ('fotos_pacientes', 'exames') AND public.is_staff(auth.uid()));
DROP POLICY IF EXISTS "Equipe altera arquivos do gerenciador" ON storage.objects;
CREATE POLICY "Equipe altera arquivos do gerenciador" ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id IN ('fotos_pacientes', 'exames') AND public.is_staff(auth.uid()))
  WITH CHECK (bucket_id IN ('fotos_pacientes', 'exames') AND public.is_staff(auth.uid()));
DROP POLICY IF EXISTS "Equipe apaga arquivos do gerenciador" ON storage.objects;
CREATE POLICY "Equipe apaga arquivos do gerenciador" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id IN ('fotos_pacientes', 'exames') AND public.is_staff(auth.uid()));

COMMIT;

-- Conferência (rode depois, separado):
-- SELECT u.email, r.role FROM public.user_roles r JOIN auth.users u ON u.id = r.user_id;
-- SELECT tablename, policyname FROM pg_policies WHERE schemaname IN ('public','storage') ORDER BY 1;

-- ===== 20261120c_fichas_do_site.sql =====
-- Fichas dos pacientes do site souzas-odonto-fisio, agora no banco do hgsdental.
-- Rodar UMA vez no SQL Editor do projeto hgsdental, depois das partes a e b.
--
-- Mesmo esquema de souza-integrated-care/drizzle/migrations/0000 e 0001
-- (tabela profiles, regras de acesso e gatilho que cria a ficha no cadastro).
-- Os papéis (user_roles, has_role, is_staff) já foram criados na parte a.

BEGIN;

CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  nome_completo text,
  email text,
  telefone text,
  cpf text,
  data_nascimento date,
  endereco text,
  cidade text,
  convenio text,
  area_interesse text,
  observacoes text,
  consentimento_lgpd boolean NOT NULL DEFAULT false,
  consentimento_em timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;
REVOKE ALL ON public.profiles FROM anon;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Paciente vê o próprio cadastro" ON public.profiles;
DROP POLICY IF EXISTS "Paciente cria o próprio cadastro" ON public.profiles;
DROP POLICY IF EXISTS "Paciente atualiza o próprio cadastro" ON public.profiles;
DROP POLICY IF EXISTS "Equipe vê todas as fichas" ON public.profiles;
DROP POLICY IF EXISTS "Equipe atualiza fichas" ON public.profiles;

DROP POLICY IF EXISTS "Paciente vê o próprio cadastro" ON public.profiles;
CREATE POLICY "Paciente vê o próprio cadastro" ON public.profiles
  FOR SELECT TO authenticated USING (auth.uid() = id);
DROP POLICY IF EXISTS "Paciente cria o próprio cadastro" ON public.profiles;
CREATE POLICY "Paciente cria o próprio cadastro" ON public.profiles
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = id);
DROP POLICY IF EXISTS "Paciente atualiza o próprio cadastro" ON public.profiles;
CREATE POLICY "Paciente atualiza o próprio cadastro" ON public.profiles
  FOR UPDATE TO authenticated USING (auth.uid() = id) WITH CHECK (auth.uid() = id);
DROP POLICY IF EXISTS "Equipe vê todas as fichas" ON public.profiles;
CREATE POLICY "Equipe vê todas as fichas" ON public.profiles
  FOR SELECT TO authenticated USING (public.is_staff(auth.uid()));
DROP POLICY IF EXISTS "Equipe atualiza fichas" ON public.profiles;
CREATE POLICY "Equipe atualiza fichas" ON public.profiles
  FOR UPDATE TO authenticated USING (public.is_staff(auth.uid())) WITH CHECK (public.is_staff(auth.uid()));

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS profiles_updated_at ON public.profiles;
DROP TRIGGER IF EXISTS profiles_updated_at ON public.profiles;
CREATE TRIGGER profiles_updated_at BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Cria a ficha vazia quando alguém se cadastra no site (e-mail ou Google).
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.profiles (id, nome_completo, email)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'nome_completo', NEW.raw_user_meta_data->>'full_name', NEW.raw_user_meta_data->>'name'),
    NEW.email
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

COMMIT;

-- Conferência (rode depois, separado):
-- SELECT policyname FROM pg_policies WHERE tablename = 'profiles';
-- SELECT tgname FROM pg_trigger WHERE tgname IN ('on_auth_user_created', 'profiles_updated_at');

-- ===== 20261121_vinculo_ficha_site.sql =====
-- Vínculo entre a ficha do site (public.profiles) e o paciente (public.pacientes).
-- Rodar UMA vez no SQL Editor do projeto hgsdental, depois das partes a–d.
-- IMPORTANTE: rode ANTES de publicar a versão nova da rota
-- /api/pacientes/importar-site, que já usa a coluna site_profile_id.
--
-- Por quê: o CPF da ficha é digitado pelo próprio paciente no site e ninguém
-- confere. Antes, a rota casava ficha e paciente pelo CPF, então quem criasse
-- uma conta no site com o CPF de outra pessoa sobrescrevia o cadastro dela
-- (nome, telefone, e-mail, endereço) no gerenciador. Agora o vínculo é pelo id
-- da ficha, e uma ficha nova com CPF já existente só completa campos vazios.

BEGIN;

ALTER TABLE public.pacientes
  ADD COLUMN IF NOT EXISTS site_profile_id uuid UNIQUE
  REFERENCES public.profiles(id) ON DELETE SET NULL;

-- Vincula os pacientes que já vieram do site à ficha de mesmo CPF.
-- Se mais de uma ficha tiver o mesmo CPF, fica a mais antiga.
UPDATE public.pacientes pa
SET site_profile_id = f.id
FROM (
  SELECT DISTINCT ON (regexp_replace(cpf, '\D', '', 'g'))
         id, regexp_replace(cpf, '\D', '', 'g') AS cpf_numeros
  FROM public.profiles
  WHERE cpf IS NOT NULL
  ORDER BY regexp_replace(cpf, '\D', '', 'g'), created_at
) f
WHERE pa.origem = 'site'
  AND pa.site_profile_id IS NULL
  AND regexp_replace(pa.cpf, '\D', '', 'g') = f.cpf_numeros
  AND NOT EXISTS (SELECT 1 FROM public.pacientes x WHERE x.site_profile_id = f.id);

COMMIT;

-- Conferência (rode depois, separado):
-- SELECT count(*) FILTER (WHERE site_profile_id IS NOT NULL) AS vinculados,
--        count(*) FILTER (WHERE origem = 'site') AS do_site
-- FROM public.pacientes;

-- ===== 20261122_gestao_clinica.sql =====
-- Gestão clínica: profissionais, convênios, anamnese, orçamentos, confirmação
-- de consultas, comissões e estoque.
-- Rodar UMA vez no SQL Editor do projeto hgsdental, depois de 20261121.
-- IMPORTANTE: rode ANTES de publicar a versão do gerenciador que usa estas
-- tabelas (telas Painel, Cadastros, Estoque, Comissões e abas Anamnese/Orçamentos).
-- Pré-requisito: função public.is_staff (migration 20261120a).

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1) Profissionais --------------------------------------------------------------
-- "nome" é o que aparece na agenda (agendamentos.prestador guarda esse texto).
CREATE TABLE IF NOT EXISTS public.profissionais (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome text NOT NULL UNIQUE,
  nome_completo text,
  cro text,
  especialidade text,
  telefone text,
  email text,
  cor text NOT NULL DEFAULT '#facc15',
  percentual_comissao numeric(5,2) NOT NULL DEFAULT 0
    CHECK (percentual_comissao >= 0 AND percentual_comissao <= 100),
  padrao boolean NOT NULL DEFAULT false,
  ativo boolean NOT NULL DEFAULT true,
  criado_em timestamptz NOT NULL DEFAULT now()
);
-- No máximo um profissional padrão (recebe os procedimentos sem profissional).
CREATE UNIQUE INDEX IF NOT EXISTS profissionais_um_padrao
  ON public.profissionais (padrao) WHERE padrao;

INSERT INTO public.profissionais (nome, nome_completo, cor, padrao)
VALUES ('Dr. Hernani', 'Hernani Godinho de Souza', '#facc15', true)
ON CONFLICT (nome) DO NOTHING;

-- 2) Convênios -----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.convenios (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome text NOT NULL UNIQUE,
  registro_ans text,
  telefone text,
  email text,
  desconto_percentual numeric(5,2) NOT NULL DEFAULT 0
    CHECK (desconto_percentual >= 0 AND desconto_percentual <= 100),
  prazo_recebimento_dias integer,
  observacoes text,
  ativo boolean NOT NULL DEFAULT true,
  criado_em timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.pacientes
  ADD COLUMN IF NOT EXISTS convenio_id uuid REFERENCES public.convenios(id) ON DELETE SET NULL;

-- 3) Anamnese ------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.anamnese_perguntas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  texto text NOT NULL,
  -- SIM_NAO: resposta Sim/Não com detalhe opcional; TEXTO: resposta livre.
  tipo text NOT NULL DEFAULT 'SIM_NAO' CHECK (tipo IN ('SIM_NAO', 'TEXTO')),
  -- Resposta "Sim" (ou texto preenchido) vira alerta clínico no prontuário.
  gera_alerta boolean NOT NULL DEFAULT false,
  ordem integer NOT NULL DEFAULT 0,
  ativo boolean NOT NULL DEFAULT true,
  criado_em timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.anamnese_perguntas (texto, tipo, gera_alerta, ordem)
SELECT v.texto, v.tipo, v.gera_alerta, v.ordem
FROM (VALUES
  ('Está em tratamento médico atualmente?', 'SIM_NAO', false, 10),
  ('Toma algum medicamento de uso contínuo? Quais?', 'SIM_NAO', true, 20),
  ('Tem alergia a algum medicamento, anestésico ou látex?', 'SIM_NAO', true, 30),
  ('Tem pressão alta (hipertensão)?', 'SIM_NAO', true, 40),
  ('Tem diabetes?', 'SIM_NAO', true, 50),
  ('Tem problema cardíaco ou usa marca-passo?', 'SIM_NAO', true, 60),
  ('Usa anticoagulante ou tem problema de coagulação/sangramento?', 'SIM_NAO', true, 70),
  ('Tem ou teve hepatite, HIV ou outra doença infecciosa?', 'SIM_NAO', true, 80),
  ('Tem asma, bronquite ou outro problema respiratório?', 'SIM_NAO', true, 90),
  ('Já teve reação ruim com anestesia odontológica?', 'SIM_NAO', true, 100),
  ('Usa ou já usou bisfosfonatos (medicamento para osteoporose)?', 'SIM_NAO', true, 110),
  ('Está grávida ou amamentando?', 'SIM_NAO', true, 120),
  ('É fumante?', 'SIM_NAO', false, 130),
  ('Sente dor ou sensibilidade nos dentes atualmente?', 'SIM_NAO', false, 140),
  ('Range ou aperta os dentes (bruxismo)?', 'SIM_NAO', false, 150),
  ('Outras informações de saúde importantes', 'TEXTO', true, 160)
) AS v(texto, tipo, gera_alerta, ordem)
WHERE NOT EXISTS (SELECT 1 FROM public.anamnese_perguntas);

-- Uma anamnese (a vigente) por paciente. As respostas guardam também o texto da
-- pergunta, para continuarem legíveis se a pergunta for alterada depois.
-- respostas: [{ pergunta_id, pergunta, tipo, gera_alerta, resposta, detalhe }]
CREATE TABLE IF NOT EXISTS public.anamneses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  paciente_id uuid NOT NULL UNIQUE REFERENCES public.pacientes(id) ON DELETE CASCADE,
  respostas jsonb NOT NULL DEFAULT '[]'::jsonb,
  observacoes text,
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_por text
);

-- 4) Orçamentos ----------------------------------------------------------------
-- itens: [{ registro_id, procedimento, dente, face, valor }]
CREATE TABLE IF NOT EXISTS public.orcamentos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  numero bigint GENERATED BY DEFAULT AS IDENTITY UNIQUE,
  paciente_id uuid NOT NULL REFERENCES public.pacientes(id) ON DELETE CASCADE,
  profissional_id uuid REFERENCES public.profissionais(id) ON DELETE SET NULL,
  tipo text NOT NULL DEFAULT 'PARTICULAR' CHECK (tipo IN ('PARTICULAR', 'CONVENIO')),
  convenio_id uuid REFERENCES public.convenios(id) ON DELETE SET NULL,
  itens jsonb NOT NULL DEFAULT '[]'::jsonb,
  subtotal numeric(12,2) NOT NULL DEFAULT 0,
  desconto numeric(12,2) NOT NULL DEFAULT 0,
  total numeric(12,2) NOT NULL DEFAULT 0,
  entrada numeric(12,2) NOT NULL DEFAULT 0,
  parcelas integer NOT NULL DEFAULT 1 CHECK (parcelas BETWEEN 1 AND 48),
  forma_pagamento text,
  validade date,
  observacoes text,
  status text NOT NULL DEFAULT 'RASCUNHO'
    CHECK (status IN ('RASCUNHO', 'ENVIADO', 'APROVADO', 'RECUSADO')),
  -- Link público (/orcamento/<token>) para o paciente ver e aprovar.
  token uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  enviado_em timestamptz,
  aprovado_em timestamptz,
  aprovado_pelo_paciente boolean NOT NULL DEFAULT false,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS orcamentos_paciente ON public.orcamentos (paciente_id);

-- 5) Confirmação de consultas --------------------------------------------------
ALTER TABLE public.agendamentos
  ADD COLUMN IF NOT EXISTS confirmacao_token uuid NOT NULL DEFAULT gen_random_uuid(),
  ADD COLUMN IF NOT EXISTS lembrete_enviado_em timestamptz,
  ADD COLUMN IF NOT EXISTS lembrete_canal text,
  ADD COLUMN IF NOT EXISTS confirmado_em timestamptz,
  ADD COLUMN IF NOT EXISTS confirmado_por text;
CREATE UNIQUE INDEX IF NOT EXISTS agendamentos_confirmacao_token
  ON public.agendamentos (confirmacao_token);

-- Novo status DESMARCADO (paciente desmarcou pelo link). Se a coluna status
-- tiver uma regra CHECK antiga, ela é trocada por uma que inclui o novo valor.
DO $$
DECLARE c record;
BEGIN
  FOR c IN
    SELECT conname FROM pg_constraint
    WHERE conrelid = 'public.agendamentos'::regclass AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%status%'
  LOOP
    EXECUTE format('ALTER TABLE public.agendamentos DROP CONSTRAINT %I', c.conname);
  END LOOP;
END $$;
ALTER TABLE public.agendamentos ADD CONSTRAINT agendamentos_status_check
  CHECK (status IN ('AGENDADO', 'CONFIRMADO', 'ATENDIDO', 'FALTOU', 'DESMARCADO')) NOT VALID;

-- 6) Profissional e data de realização nos procedimentos ----------------------
ALTER TABLE public.odontograma_registros
  ADD COLUMN IF NOT EXISTS profissional_id uuid REFERENCES public.profissionais(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS realizado_em timestamptz;

-- Data que os prontuários importados do Easy Dental trazem no texto
-- ("... (11/05/2026 15:58 - Fulano)"). Devolve NULL se não houver ou for inválida.
CREATE OR REPLACE FUNCTION public.odontograma_data_do_texto(texto text)
RETURNS timestamptz LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE trecho text := substring(texto FROM '\((\d{2}/\d{2}/\d{4})');
BEGIN
  IF trecho IS NULL THEN RETURN NULL; END IF;
  RETURN to_date(trecho, 'DD/MM/YYYY') + interval '12 hours';
EXCEPTION WHEN others THEN
  RETURN NULL;
END $$;

-- Marca a data em que o procedimento passou a REALIZADO (base das comissões),
-- seja qual for a tela que alterou o status.
CREATE OR REPLACE FUNCTION public.odontograma_marcar_realizado()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status = 'REALIZADO' THEN
    IF TG_OP = 'UPDATE' AND OLD.status = 'REALIZADO' THEN
      NEW.realizado_em := coalesce(NEW.realizado_em, OLD.realizado_em);
    ELSE
      NEW.realizado_em := coalesce(
        NEW.realizado_em, public.odontograma_data_do_texto(NEW.procedimento), now()
      );
    END IF;
  ELSE
    NEW.realizado_em := NULL;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS odontograma_marcar_realizado ON public.odontograma_registros;
DROP TRIGGER IF EXISTS odontograma_marcar_realizado ON public.odontograma_registros;
CREATE TRIGGER odontograma_marcar_realizado
  BEFORE INSERT OR UPDATE OF status ON public.odontograma_registros
  FOR EACH ROW EXECUTE FUNCTION public.odontograma_marcar_realizado();

-- Procedimentos já realizados: usa a data do texto importado do Easy Dental
-- ("... (11/05/2026 15:58 - Fulano)") ou, sem ela, a data de criação.
UPDATE public.odontograma_registros
SET realizado_em = coalesce(public.odontograma_data_do_texto(procedimento), criado_em)
WHERE status = 'REALIZADO' AND realizado_em IS NULL;

-- 7) Comissões pagas -----------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.comissoes_pagamentos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profissional_id uuid NOT NULL REFERENCES public.profissionais(id) ON DELETE CASCADE,
  periodo_inicio date NOT NULL,
  periodo_fim date NOT NULL,
  valor_base numeric(12,2) NOT NULL,
  percentual numeric(5,2) NOT NULL,
  valor numeric(12,2) NOT NULL,
  pago_em date NOT NULL DEFAULT current_date,
  financeiro_lancamento_id uuid,
  observacao text,
  criado_em timestamptz NOT NULL DEFAULT now()
);

-- 8) Estoque -------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.estoque_itens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome text NOT NULL,
  categoria text,
  unidade text NOT NULL DEFAULT 'un',
  quantidade numeric(12,2) NOT NULL DEFAULT 0,
  quantidade_minima numeric(12,2) NOT NULL DEFAULT 0,
  custo_unitario numeric(12,2),
  fornecedor text,
  validade date,
  ativo boolean NOT NULL DEFAULT true,
  criado_em timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.estoque_movimentos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  item_id uuid NOT NULL REFERENCES public.estoque_itens(id) ON DELETE CASCADE,
  tipo text NOT NULL CHECK (tipo IN ('ENTRADA', 'SAIDA', 'AJUSTE')),
  -- ENTRADA/SAIDA: quantidade movimentada (positiva). AJUSTE: novo saldo.
  quantidade numeric(12,2) NOT NULL CHECK (quantidade >= 0),
  motivo text,
  criado_por text,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS estoque_movimentos_item ON public.estoque_movimentos (item_id, criado_em DESC);

-- O saldo do item é atualizado pelo próprio banco a cada movimento.
CREATE OR REPLACE FUNCTION public.estoque_aplicar_movimento()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE public.estoque_itens
  SET quantidade = CASE NEW.tipo
    WHEN 'ENTRADA' THEN quantidade + NEW.quantidade
    WHEN 'SAIDA' THEN quantidade - NEW.quantidade
    ELSE NEW.quantidade
  END
  WHERE id = NEW.item_id;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS estoque_aplicar_movimento ON public.estoque_movimentos;
DROP TRIGGER IF EXISTS estoque_aplicar_movimento ON public.estoque_movimentos;
CREATE TRIGGER estoque_aplicar_movimento
  AFTER INSERT ON public.estoque_movimentos
  FOR EACH ROW EXECUTE FUNCTION public.estoque_aplicar_movimento();

-- 9) Regras de acesso: só a equipe ---------------------------------------------
-- As páginas públicas (confirmação de consulta e orçamento) passam pelas rotas
-- do servidor com service_role e o token; o navegador anônimo não lê nada.
DO $$
DECLARE tabela text;
BEGIN
  FOREACH tabela IN ARRAY ARRAY[
    'profissionais', 'convenios', 'anamnese_perguntas', 'anamneses', 'orcamentos',
    'comissoes_pagamentos', 'estoque_itens', 'estoque_movimentos'
  ]
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tabela);
    EXECUTE format('REVOKE ALL ON public.%I FROM anon', tabela);
    EXECUTE format('DROP POLICY IF EXISTS "Somente equipe" ON public.%I', tabela);
    EXECUTE format(
      'CREATE POLICY "Somente equipe" ON public.%I FOR ALL TO authenticated '
      'USING (public.is_staff(auth.uid())) WITH CHECK (public.is_staff(auth.uid()))',
      tabela
    );
  END LOOP;
END $$;

COMMIT;

-- Conferência (rode depois, separado):
-- SELECT nome, padrao FROM public.profissionais;
-- SELECT count(*) FROM public.anamnese_perguntas;
-- SELECT count(*) FILTER (WHERE realizado_em IS NOT NULL) FROM public.odontograma_registros WHERE status = 'REALIZADO';

-- ===== 20261123_relatorios_caixa.sql =====

BEGIN;

ALTER TABLE public.paciente_pagamentos
  ADD COLUMN IF NOT EXISTS criado_em timestamptz,
  ADD COLUMN IF NOT EXISTS criado_por text;
ALTER TABLE public.paciente_pagamentos ALTER COLUMN criado_em SET DEFAULT now();

ALTER TABLE public.financeiro_lancamentos
  ADD COLUMN IF NOT EXISTS criado_em timestamptz,
  ADD COLUMN IF NOT EXISTS criado_por text,
  ADD COLUMN IF NOT EXISTS baixado_em timestamptz,
  ADD COLUMN IF NOT EXISTS baixado_por text;
ALTER TABLE public.financeiro_lancamentos ALTER COLUMN criado_em SET DEFAULT now();

CREATE OR REPLACE FUNCTION public.usuario_atual_email()
RETURNS text LANGUAGE sql STABLE AS $$
  SELECT nullif(auth.jwt() ->> 'email', '')
$$;

CREATE OR REPLACE FUNCTION public.caixa_registrar_autor()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.criado_em := now();
    NEW.criado_por := coalesce(public.usuario_atual_email(), NEW.criado_por, 'sistema');
  END IF;

  IF TG_TABLE_NAME = 'financeiro_lancamentos' THEN
    IF NEW.status = 'PAGO' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'PAGO') THEN
      NEW.baixado_em := now();
      NEW.baixado_por := coalesce(public.usuario_atual_email(), 'sistema');
    ELSIF NEW.status <> 'PAGO' THEN
      NEW.baixado_em := NULL;
      NEW.baixado_por := NULL;
    END IF;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS caixa_registrar_autor ON public.paciente_pagamentos;
DROP TRIGGER IF EXISTS caixa_registrar_autor ON public.paciente_pagamentos;
CREATE TRIGGER caixa_registrar_autor
  BEFORE INSERT ON public.paciente_pagamentos
  FOR EACH ROW EXECUTE FUNCTION public.caixa_registrar_autor();

DROP TRIGGER IF EXISTS caixa_registrar_autor ON public.financeiro_lancamentos;
DROP TRIGGER IF EXISTS caixa_registrar_autor ON public.financeiro_lancamentos;
CREATE TRIGGER caixa_registrar_autor
  BEFORE INSERT OR UPDATE OF status ON public.financeiro_lancamentos
  FOR EACH ROW EXECUTE FUNCTION public.caixa_registrar_autor();

CREATE TABLE IF NOT EXISTS public.financeiro_cancelamentos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  origem text NOT NULL CHECK (origem IN ('PAGAMENTO_PACIENTE', 'LANCAMENTO')),
  registro_id uuid,
  acao text NOT NULL CHECK (acao IN ('EXCLUIDO', 'ESTORNADO')),
  tipo text,
  status_anterior text,
  paciente_id uuid,
  descricao text,
  valor numeric(12,2),
  forma_pagamento text,
  data_movimento date,
  dados jsonb NOT NULL,
  usuario text NOT NULL,
  em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS financeiro_cancelamentos_em ON public.financeiro_cancelamentos (em DESC);

CREATE OR REPLACE FUNCTION public.caixa_registrar_cancelamento()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  usuario text := coalesce(public.usuario_atual_email(), 'sistema');
BEGIN
  IF TG_TABLE_NAME = 'paciente_pagamentos' THEN
    INSERT INTO public.financeiro_cancelamentos
      (origem, registro_id, acao, tipo, status_anterior, paciente_id, descricao, valor,
       forma_pagamento, data_movimento, dados, usuario)
    VALUES
      ('PAGAMENTO_PACIENTE', OLD.id, 'EXCLUIDO', 'RECEITA', 'PAGO', OLD.paciente_id,
       coalesce(nullif(OLD.observacao, ''), 'Pagamento de paciente'), OLD.valor,
       OLD.forma_pagamento, OLD.data_pagamento, to_jsonb(OLD), usuario);
    RETURN OLD;
  END IF;

  IF TG_OP = 'DELETE' THEN
    INSERT INTO public.financeiro_cancelamentos
      (origem, registro_id, acao, tipo, status_anterior, paciente_id, descricao, valor,
       forma_pagamento, data_movimento, dados, usuario)
    VALUES
      ('LANCAMENTO', OLD.id, 'EXCLUIDO', OLD.tipo, OLD.status, OLD.paciente_id, OLD.descricao,
       OLD.valor, OLD.forma_pagamento, OLD.data_vencimento, to_jsonb(OLD), usuario);
    RETURN OLD;
  END IF;

  IF OLD.status = 'PAGO' AND NEW.status IS DISTINCT FROM 'PAGO' THEN
    INSERT INTO public.financeiro_cancelamentos
      (origem, registro_id, acao, tipo, status_anterior, paciente_id, descricao, valor,
       forma_pagamento, data_movimento, dados, usuario)
    VALUES
      ('LANCAMENTO', OLD.id, 'ESTORNADO', OLD.tipo, OLD.status, OLD.paciente_id, OLD.descricao,
       OLD.valor, OLD.forma_pagamento, OLD.data_vencimento, to_jsonb(OLD), usuario);
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS caixa_registrar_cancelamento ON public.paciente_pagamentos;
DROP TRIGGER IF EXISTS caixa_registrar_cancelamento ON public.paciente_pagamentos;
CREATE TRIGGER caixa_registrar_cancelamento
  AFTER DELETE ON public.paciente_pagamentos
  FOR EACH ROW EXECUTE FUNCTION public.caixa_registrar_cancelamento();

DROP TRIGGER IF EXISTS caixa_registrar_cancelamento ON public.financeiro_lancamentos;
DROP TRIGGER IF EXISTS caixa_registrar_cancelamento ON public.financeiro_lancamentos;
CREATE TRIGGER caixa_registrar_cancelamento
  AFTER DELETE OR UPDATE OF status ON public.financeiro_lancamentos
  FOR EACH ROW EXECUTE FUNCTION public.caixa_registrar_cancelamento();

ALTER TABLE public.financeiro_cancelamentos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.financeiro_cancelamentos FROM anon;
REVOKE INSERT, UPDATE, DELETE ON public.financeiro_cancelamentos FROM authenticated;
DROP POLICY IF EXISTS "Equipe consulta" ON public.financeiro_cancelamentos;
DROP POLICY IF EXISTS "Equipe consulta" ON public.financeiro_cancelamentos;
CREATE POLICY "Equipe consulta" ON public.financeiro_cancelamentos
  FOR SELECT TO authenticated USING (public.is_staff(auth.uid()));

COMMIT;

-- ===== 20261124_detalhes_procedimentos.sql =====

BEGIN;

ALTER TABLE public.odontograma_registros
  ADD COLUMN IF NOT EXISTS detalhes jsonb;

COMMENT ON COLUMN public.odontograma_registros.detalhes IS
  'Dados técnicos do procedimento: {"endodontia": {...}} ou {"implante": {...}}.';

CREATE INDEX IF NOT EXISTS odontograma_registros_detalhes
  ON public.odontograma_registros USING gin (detalhes);

ALTER TABLE public.odontograma_registros ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.odontograma_registros FROM anon;
DROP POLICY IF EXISTS "Somente equipe" ON public.odontograma_registros;
DROP POLICY IF EXISTS "Somente equipe" ON public.odontograma_registros;
CREATE POLICY "Somente equipe" ON public.odontograma_registros
  FOR ALL TO authenticated
  USING (public.is_staff(auth.uid()))
  WITH CHECK (public.is_staff(auth.uid()));

NOTIFY pgrst, 'reload schema';

COMMIT;

-- ===== 20261124b_crm_vendas.sql =====

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS public.crm_etapas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome text NOT NULL,
  ordem integer NOT NULL DEFAULT 0,
  cor text NOT NULL DEFAULT '#94a3b8',
  tipo text NOT NULL DEFAULT 'ABERTA' CHECK (tipo IN ('ABERTA', 'GANHO', 'PERDIDO')),
  criado_em timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.crm_etapas (nome, ordem, cor, tipo)
SELECT v.nome, v.ordem, v.cor, v.tipo
FROM (VALUES
  ('Novo lead', 1, '#38bdf8', 'ABERTA'),
  ('Contato feito', 2, '#a78bfa', 'ABERTA'),
  ('Avaliação agendada', 3, '#facc15', 'ABERTA'),
  ('Orçamento apresentado', 4, '#fb923c', 'ABERTA'),
  ('Em negociação', 5, '#f472b6', 'ABERTA'),
  ('Fechado (ganho)', 6, '#22c55e', 'GANHO'),
  ('Perdido', 7, '#94a3b8', 'PERDIDO')
) AS v(nome, ordem, cor, tipo)
WHERE NOT EXISTS (SELECT 1 FROM public.crm_etapas);

CREATE TABLE IF NOT EXISTS public.crm_negociacoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  etapa_id uuid NOT NULL REFERENCES public.crm_etapas(id) ON DELETE RESTRICT,
  nome text NOT NULL,
  telefone text,
  email text,
  origem text,
  campanha text,
  paciente_id uuid REFERENCES public.pacientes(id) ON DELETE SET NULL,
  orcamento_id uuid REFERENCES public.orcamentos(id) ON DELETE SET NULL,
  site_profile_id uuid,
  procedimento_interesse text,
  valor_estimado numeric(12,2) NOT NULL DEFAULT 0,
  responsavel_id uuid REFERENCES public.profissionais(id) ON DELETE SET NULL,
  proxima_acao text,
  proxima_acao_em date,
  motivo_perda text,
  observacoes text,
  fechado_em timestamptz,
  criado_por text,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS crm_negociacoes_etapa ON public.crm_negociacoes (etapa_id);
CREATE INDEX IF NOT EXISTS crm_negociacoes_paciente ON public.crm_negociacoes (paciente_id);
-- Evita importar o mesmo orçamento, a mesma ficha do site ou a mesma campanha duas vezes.
CREATE UNIQUE INDEX IF NOT EXISTS crm_negociacoes_orcamento_unico
  ON public.crm_negociacoes (orcamento_id) WHERE orcamento_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS crm_negociacoes_site_unico
  ON public.crm_negociacoes (site_profile_id) WHERE site_profile_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS crm_negociacoes_campanha_unica
  ON public.crm_negociacoes (paciente_id, campanha)
  WHERE paciente_id IS NOT NULL AND campanha IS NOT NULL;

-- 3) Atividades (histórico de contatos e mudanças) -----------------------------
CREATE TABLE IF NOT EXISTS public.crm_atividades (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  negociacao_id uuid NOT NULL REFERENCES public.crm_negociacoes(id) ON DELETE CASCADE,
  tipo text NOT NULL DEFAULT 'NOTA'
    CHECK (tipo IN ('NOTA', 'LIGACAO', 'WHATSAPP', 'EMAIL', 'REUNIAO', 'ETAPA', 'AGENDAMENTO', 'SISTEMA')),
  descricao text NOT NULL,
  autor text,
  em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS crm_atividades_negociacao ON public.crm_atividades (negociacao_id, em DESC);

-- 4) Automação: autor, datas e registro da troca de etapa ----------------------
CREATE OR REPLACE FUNCTION public.crm_email_atual()
RETURNS text LANGUAGE sql STABLE AS $$
  SELECT nullif(auth.jwt() ->> 'email', '')
$$;

CREATE OR REPLACE FUNCTION public.crm_negociacao_antes()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  tipo_etapa text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.criado_em := now();
    NEW.criado_por := coalesce(public.crm_email_atual(), NEW.criado_por, 'sistema');
  END IF;
  NEW.atualizado_em := now();

  IF TG_OP = 'INSERT' OR NEW.etapa_id IS DISTINCT FROM OLD.etapa_id THEN
    SELECT tipo INTO tipo_etapa FROM public.crm_etapas WHERE id = NEW.etapa_id;
    IF tipo_etapa IN ('GANHO', 'PERDIDO') THEN
      NEW.fechado_em := coalesce(NEW.fechado_em, now());
    ELSE
      NEW.fechado_em := NULL;
      NEW.motivo_perda := NULL;
    END IF;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS crm_negociacao_antes ON public.crm_negociacoes;
DROP TRIGGER IF EXISTS crm_negociacao_antes ON public.crm_negociacoes;
CREATE TRIGGER crm_negociacao_antes
  BEFORE INSERT OR UPDATE ON public.crm_negociacoes
  FOR EACH ROW EXECUTE FUNCTION public.crm_negociacao_antes();

CREATE OR REPLACE FUNCTION public.crm_negociacao_depois()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  autor text := coalesce(public.crm_email_atual(), 'sistema');
  etapa_nova text;
  etapa_antiga text;
BEGIN
  SELECT nome INTO etapa_nova FROM public.crm_etapas WHERE id = NEW.etapa_id;
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.crm_atividades (negociacao_id, tipo, descricao, autor)
    VALUES (NEW.id, 'SISTEMA',
            'Negociação criada em "' || coalesce(etapa_nova, '?') || '"'
              || coalesce(' (origem: ' || NEW.origem || ')', ''),
            autor);
  ELSIF NEW.etapa_id IS DISTINCT FROM OLD.etapa_id THEN
    SELECT nome INTO etapa_antiga FROM public.crm_etapas WHERE id = OLD.etapa_id;
    INSERT INTO public.crm_atividades (negociacao_id, tipo, descricao, autor)
    VALUES (NEW.id, 'ETAPA',
            'Movida de "' || coalesce(etapa_antiga, '?') || '" para "' || coalesce(etapa_nova, '?') || '"'
              || coalesce(' — motivo: ' || nullif(NEW.motivo_perda, ''), ''),
            autor);
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS crm_negociacao_depois ON public.crm_negociacoes;
DROP TRIGGER IF EXISTS crm_negociacao_depois ON public.crm_negociacoes;
CREATE TRIGGER crm_negociacao_depois
  AFTER INSERT OR UPDATE OF etapa_id ON public.crm_negociacoes
  FOR EACH ROW EXECUTE FUNCTION public.crm_negociacao_depois();

CREATE OR REPLACE FUNCTION public.crm_atividade_autor()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.autor := coalesce(public.crm_email_atual(), NEW.autor, 'sistema');
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS crm_atividade_autor ON public.crm_atividades;
DROP TRIGGER IF EXISTS crm_atividade_autor ON public.crm_atividades;
CREATE TRIGGER crm_atividade_autor
  BEFORE INSERT ON public.crm_atividades
  FOR EACH ROW EXECUTE FUNCTION public.crm_atividade_autor();

-- 5) Regras de acesso: só a equipe ---------------------------------------------
DO $$
DECLARE tabela text;
BEGIN
  FOREACH tabela IN ARRAY ARRAY['crm_etapas', 'crm_negociacoes', 'crm_atividades']
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tabela);
    EXECUTE format('REVOKE ALL ON public.%I FROM anon', tabela);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated', tabela);
    EXECUTE format('DROP POLICY IF EXISTS "Somente equipe" ON public.%I', tabela);
    EXECUTE format(
      'CREATE POLICY "Somente equipe" ON public.%I FOR ALL TO authenticated '
      'USING (public.is_staff(auth.uid())) WITH CHECK (public.is_staff(auth.uid()))',
      tabela
    );
  END LOOP;
END $$;

NOTIFY pgrst, 'reload schema';

COMMIT;

-- ===== 20261201_hardening_search_path.sql =====
-- Endurecimento (auditoria de segurança, item F4): fixa o search_path das duas
-- funções auxiliares de gatilho que liam o e-mail do usuário sem defini-lo.
-- Sem search_path fixo, uma função é avaliada com o search_path de quem a chama;
-- as demais funções do projeto já usam "SET search_path = public", então aqui
-- só igualamos a convenção. auth.jwt() já vem qualificado pelo schema, então a
-- função continua resolvendo normalmente.
-- Rodar UMA vez no SQL Editor do projeto hgsdental. Idempotente (CREATE OR REPLACE).

BEGIN;

CREATE OR REPLACE FUNCTION public.usuario_atual_email()
RETURNS text LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT nullif(auth.jwt() ->> 'email', '')
$$;

CREATE OR REPLACE FUNCTION public.crm_email_atual()
RETURNS text LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT nullif(auth.jwt() ->> 'email', '')
$$;

COMMIT;

-- Conferência (rode depois, separado):
-- SELECT proname, proconfig FROM pg_proc
-- WHERE proname IN ('usuario_atual_email', 'crm_email_atual');
-- Espera-se proconfig = {search_path=public} para as duas.

-- ===== 20261202_fase0_multi_tenant.sql =====
-- SaaS multi-tenant — FASE 0: fundação (aditiva, SEM mudar o comportamento atual).
-- Cria a noção de "clínica" (tenant) e a associação usuário↔clínica, semeia a
-- clínica atual (Dr. Hernani) e cria as funções que a Fase 2 usará na RLS.
-- A RLS das tabelas de dados AINDA usa is_staff(auth.uid()) — nada muda nesta fase.
--
-- Rodar UMA vez no SQL Editor do projeto hgsdental, DEPOIS de 20261201.
-- Recomendado: testar antes num projeto Supabase de staging (dados de produção/LGPD).

BEGIN;

-- 1) Clínica (tenant) ---------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.clinicas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome text NOT NULL,
  slug text NOT NULL UNIQUE,
  plano text NOT NULL DEFAULT 'consultorio'
    CHECK (plano IN ('essencial', 'consultorio', 'sistema_site')),
  status text NOT NULL DEFAULT 'trial'
    CHECK (status IN ('trial', 'ativa', 'atrasada', 'suspensa', 'cancelada')),
  trial_ends_at timestamptz,
  -- Vínculo com a assinatura do Mercado Pago (preenchido na Fase 4).
  mp_preapproval_id text,
  mp_payer_id text,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);

-- 2) Associação usuário ↔ clínica --------------------------------------------
-- Substitui, na prática, o papel GLOBAL de public.user_roles: a partir da Fase 2,
-- o que vale é ser membro ativo de UMA clínica específica.
CREATE TABLE IF NOT EXISTS public.clinica_usuarios (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  clinica_id uuid NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  papel text NOT NULL DEFAULT 'equipe' CHECK (papel IN ('admin', 'equipe')),
  ativo boolean NOT NULL DEFAULT true,
  criado_em timestamptz NOT NULL DEFAULT now(),
  UNIQUE (clinica_id, user_id)
);
CREATE INDEX IF NOT EXISTS clinica_usuarios_user ON public.clinica_usuarios (user_id) WHERE ativo;

-- 3) Semear a clínica #1 (HGSOdonto) e migrar os usuários de equipe de hoje ----
DO $$
DECLARE cid uuid;
BEGIN
  SELECT id INTO cid FROM public.clinicas WHERE slug = 'hgsodonto';
  IF cid IS NULL THEN
    INSERT INTO public.clinicas (nome, slug, plano, status)
    VALUES ('HGSOdonto', 'hgsodonto', 'sistema_site', 'ativa')
    RETURNING id INTO cid;
  END IF;

  -- Quem já é equipe (user_roles) vira membro da clínica #1, preservando o admin.
  INSERT INTO public.clinica_usuarios (clinica_id, user_id, papel)
  SELECT cid, ur.user_id,
         CASE WHEN bool_or(ur.role = 'admin') THEN 'admin' ELSE 'equipe' END
  FROM public.user_roles ur
  GROUP BY ur.user_id
  ON CONFLICT (clinica_id, user_id) DO NOTHING;
END $$;

-- 4) Funções (SECURITY DEFINER) que a Fase 2 usará na RLS ----------------------
-- Clínica "atual" do usuário: a mais antiga em que ele é membro ativo.
CREATE OR REPLACE FUNCTION public.clinica_atual(_user_id uuid)
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT clinica_id
  FROM public.clinica_usuarios
  WHERE user_id = _user_id AND ativo
  ORDER BY criado_em
  LIMIT 1
$$;

-- É membro ativo DAQUELA clínica?
CREATE OR REPLACE FUNCTION public.is_membro(_user_id uuid, _clinica_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.clinica_usuarios
    WHERE user_id = _user_id AND clinica_id = _clinica_id AND ativo
  )
$$;

GRANT EXECUTE ON FUNCTION public.clinica_atual(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_membro(uuid, uuid) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.clinica_atual(uuid), public.is_membro(uuid, uuid) FROM anon, PUBLIC;

-- 5) RLS das tabelas novas ----------------------------------------------------
ALTER TABLE public.clinicas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clinica_usuarios ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.clinicas FROM anon;
REVOKE ALL ON public.clinica_usuarios FROM anon;
GRANT SELECT ON public.clinicas TO authenticated;
GRANT SELECT ON public.clinica_usuarios TO authenticated;
GRANT ALL ON public.clinicas TO service_role;
GRANT ALL ON public.clinica_usuarios TO service_role;

DROP POLICY IF EXISTS "Membro vê a própria clínica" ON public.clinicas;
DROP POLICY IF EXISTS "Membro vê a própria clínica" ON public.clinicas;
CREATE POLICY "Membro vê a própria clínica" ON public.clinicas
  FOR SELECT TO authenticated USING (public.is_membro(auth.uid(), id));

DROP POLICY IF EXISTS "Membro vê a equipe da clínica" ON public.clinica_usuarios;
DROP POLICY IF EXISTS "Membro vê a equipe da clínica" ON public.clinica_usuarios;
CREATE POLICY "Membro vê a equipe da clínica" ON public.clinica_usuarios
  FOR SELECT TO authenticated USING (public.is_membro(auth.uid(), clinica_id));

NOTIFY pgrst, 'reload schema';

COMMIT;

-- Conferência (rode depois, separado):
-- SELECT nome, slug, plano, status FROM public.clinicas;
-- SELECT c.slug, u.email, cu.papel
--   FROM public.clinica_usuarios cu
--   JOIN public.clinicas c ON c.id = cu.clinica_id
--   JOIN auth.users u ON u.id = cu.user_id;

-- ===== 20261202b_fase1_clinica_id.sql =====
-- SaaS multi-tenant — FASE 1: coluna clinica_id em todas as tabelas de dados.
-- Aditiva e segura: adiciona a coluna (nula) → backfill para a clínica #1 →
-- trigger que preenche clinica_id nos próximos inserts → SET NOT NULL.
-- A RLS AINDA é is_staff(auth.uid()) (trocada na Fase 2); o app continua igual.
--
-- Rodar UMA vez no SQL Editor do projeto hgsdental, DEPOIS de 20261202 (Fase 0).
-- Recomendado: testar antes num projeto Supabase de staging.

BEGIN;

-- Preenche clinica_id automaticamente quando o insert não informa.
-- Pelo usuário logado (clinica_atual); sem usuário (service_role), usa a clínica
-- padrão ENQUANTO houver só uma — comportamento de clínica única da transição.
-- Quando existir mais de uma clínica, os inserts via service_role (ex.: webhook
-- importar-site) deverão passar clinica_id explicitamente (tratado na Fase 3/4).
CREATE OR REPLACE FUNCTION public.preencher_clinica_id()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE cid uuid;
BEGIN
  IF NEW.clinica_id IS NOT NULL THEN
    RETURN NEW;
  END IF;
  cid := public.clinica_atual(auth.uid());
  IF cid IS NULL THEN
    SELECT id INTO cid FROM public.clinicas ORDER BY criado_em LIMIT 1;
  END IF;
  IF cid IS NULL THEN
    RAISE EXCEPTION 'clinica_id não resolvido: nenhuma clínica para o insert em %', TG_TABLE_NAME;
  END IF;
  NEW.clinica_id := cid;
  RETURN NEW;
END $$;

DO $$
DECLARE
  cid uuid;
  t text;
  tabelas text[] := ARRAY[
    'pacientes', 'pacientes_excluidos', 'agendamentos', 'odontograma_registros',
    'paciente_pagamentos', 'financeiro_lancamentos', 'financeiro_cancelamentos',
    'exames_idoc', 'exames_idoc_backup_fase1', 'procedimentos', 'procedimentos_valores',
    'profissionais', 'convenios', 'anamnese_perguntas', 'anamneses', 'orcamentos',
    'comissoes_pagamentos', 'estoque_itens', 'estoque_movimentos',
    'crm_etapas', 'crm_negociacoes', 'crm_atividades', 'profiles'
  ];
BEGIN
  SELECT id INTO cid FROM public.clinicas WHERE slug = 'hgsodonto';
  IF cid IS NULL THEN
    RAISE EXCEPTION 'clínica "hgsodonto" não encontrada — rode a Fase 0 (20261202) primeiro';
  END IF;

  FOREACH t IN ARRAY tabelas LOOP
    IF to_regclass('public.' || t) IS NULL THEN
      RAISE NOTICE 'tabela % não existe, pulando', t;
      CONTINUE;
    END IF;

    -- coluna (nula por enquanto), com FK para clinicas
    EXECUTE format(
      'ALTER TABLE public.%I ADD COLUMN IF NOT EXISTS clinica_id uuid '
      'REFERENCES public.clinicas(id) ON DELETE CASCADE', t);

    -- backfill: tudo que já existe pertence à clínica #1
    EXECUTE format('UPDATE public.%I SET clinica_id = %L WHERE clinica_id IS NULL', t, cid);

    -- índice por clínica (filtro padrão das consultas multi-tenant)
    EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON public.%I (clinica_id)', t || '_clinica_idx', t);

    -- trigger que preenche clinica_id nos próximos inserts
    EXECUTE format('DROP TRIGGER IF EXISTS set_clinica_id ON public.%I', t);
    EXECUTE format(
      'CREATE TRIGGER set_clinica_id BEFORE INSERT ON public.%I '
      'FOR EACH ROW EXECUTE FUNCTION public.preencher_clinica_id()', t);

    -- agora que não há mais nulos e o trigger garante valor, exige NOT NULL
    EXECUTE format('ALTER TABLE public.%I ALTER COLUMN clinica_id SET NOT NULL', t);
  END LOOP;
END $$;

NOTIFY pgrst, 'reload schema';

COMMIT;

-- Conferência (rode depois, separado):
-- SELECT c.relname AS tabela,
--        (SELECT count(*) FROM public.clinicas) AS clinicas,
--        EXISTS (SELECT 1 FROM information_schema.columns
--                WHERE table_name = c.relname AND column_name = 'clinica_id') AS tem_clinica_id
-- FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
-- WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relname = 'pacientes';
-- -- Deve não haver nenhuma linha com clinica_id nulo em nenhuma tabela.

-- ===== 20261203_fase2_rls_por_clinica.sql =====
-- SaaS multi-tenant — FASE 2: RLS por clínica (PASSO CRÍTICO DE SEGURANÇA).
-- Troca o predicado de todas as políticas de dados de is_staff(auth.uid())
-- para is_membro(auth.uid(), clinica_id): cada membro só enxerga/escreve as
-- linhas da SUA clínica. Depois desta fase o isolamento multi-tenant está ativo.
--
-- Pré-requisito: Fases 0 e 1 aplicadas (clinica_id existe e está preenchido em todas
-- as tabelas, e as funções clinica_atual/is_membro existem).
-- Rodar UMA vez no SQL Editor. TESTAR NO STAGING com 2 clínicas antes da produção
-- (ver "Teste de isolamento" no rodapé).
--
-- Observação sobre o service_role: as rotas do servidor (importar-site, excluir,
-- rotas públicas por token) usam a chave service_role, que PASSA POR CIMA da RLS —
-- o comportamento delas não muda. Os triggers de clinica_id continuam valendo.
--
-- Storage (buckets fotos_pacientes/exames) NÃO é alterado aqui: continua em
-- is_staff. O isolamento de arquivos por clínica é a Fase 2b (precisa mudar o
-- esquema de caminhos para clinica_id/… e migrar os objetos existentes).

BEGIN;

-- 1) Tabelas FOR ALL "Somente equipe" -> por clínica --------------------------
DO $$
DECLARE
  t text;
  tabelas text[] := ARRAY[
    'pacientes', 'pacientes_excluidos', 'agendamentos', 'odontograma_registros',
    'paciente_pagamentos', 'financeiro_lancamentos', 'exames_idoc',
    'exames_idoc_backup_fase1', 'procedimentos', 'procedimentos_valores',
    'profissionais', 'convenios', 'anamnese_perguntas', 'anamneses', 'orcamentos',
    'comissoes_pagamentos', 'estoque_itens', 'estoque_movimentos',
    'crm_etapas', 'crm_negociacoes', 'crm_atividades'
  ];
BEGIN
  FOREACH t IN ARRAY tabelas LOOP
    IF to_regclass('public.' || t) IS NULL THEN
      RAISE NOTICE 'tabela % não existe, pulando', t;
      CONTINUE;
    END IF;
    EXECUTE format('DROP POLICY IF EXISTS "Somente equipe" ON public.%I', t);
    EXECUTE format(
      'CREATE POLICY "Somente equipe" ON public.%I FOR ALL TO authenticated '
      'USING (public.is_membro(auth.uid(), clinica_id)) '
      'WITH CHECK (public.is_membro(auth.uid(), clinica_id))', t);
  END LOOP;
END $$;

-- 2) financeiro_cancelamentos: "Equipe consulta" (somente SELECT) -------------
DROP POLICY IF EXISTS "Equipe consulta" ON public.financeiro_cancelamentos;
DROP POLICY IF EXISTS "Equipe consulta" ON public.financeiro_cancelamentos;
CREATE POLICY "Equipe consulta" ON public.financeiro_cancelamentos
  FOR SELECT TO authenticated USING (public.is_membro(auth.uid(), clinica_id));

-- 3) profiles: trocar as políticas da EQUIPE (as do paciente continuam) --------
-- Paciente continua vendo/criando/atualizando a própria ficha (auth.uid() = id).
-- A equipe passa a ver/atualizar só as fichas da SUA clínica.
DROP POLICY IF EXISTS "Equipe vê todas as fichas" ON public.profiles;
DROP POLICY IF EXISTS "Equipe atualiza fichas" ON public.profiles;
DROP POLICY IF EXISTS "Equipe vê as fichas da clínica" ON public.profiles;
CREATE POLICY "Equipe vê as fichas da clínica" ON public.profiles
  FOR SELECT TO authenticated USING (public.is_membro(auth.uid(), clinica_id));
DROP POLICY IF EXISTS "Equipe atualiza as fichas da clínica" ON public.profiles;
CREATE POLICY "Equipe atualiza as fichas da clínica" ON public.profiles
  FOR UPDATE TO authenticated
  USING (public.is_membro(auth.uid(), clinica_id))
  WITH CHECK (public.is_membro(auth.uid(), clinica_id));

NOTIFY pgrst, 'reload schema';

COMMIT;

-- =====================================================================
-- Teste de isolamento (rode no STAGING, fora desta transação):
--
-- 1) Crie uma 2ª clínica e um 2º usuário membro dela:
--    INSERT INTO public.clinicas (nome, slug, status) VALUES ('Clínica Teste B','teste-b','ativa');
--    -- crie um usuário B no Auth (dashboard) e pegue o id dele, então:
--    INSERT INTO public.clinica_usuarios (clinica_id, user_id, papel)
--    SELECT id, '<UUID_DO_USUARIO_B>', 'admin' FROM public.clinicas WHERE slug='teste-b';
--
-- 2) Insira uma linha de cada clínica (ex.: um paciente para cada) — pelo app
--    logado como cada usuário, ou via service_role informando clinica_id.
--
-- 3) Logado como o usuário B (JWT dele), via PostgREST:
--    GET /rest/v1/pacientes?select=id,clinica_id
--    -> deve retornar SÓ os pacientes da clínica B. Nenhuma linha da clínica A (Dr. Hernani).
--    Repita para orcamentos, financeiro_lancamentos, agendamentos, etc.
--
-- 4) Confirme também que o Dr. Hernani (usuário A) continua vendo TODOS os dados
--    da clínica dele, sem mudança.
-- =====================================================================

-- ===== 20261203b_fase2b_storage.sql =====
-- SaaS multi-tenant — FASE 2b: isolamento do Storage por clínica.
-- Os buckets fotos_pacientes/exames passam a isolar por clínica usando o 1º
-- segmento do caminho do arquivo como clinica_id (ex.: "<clinica_id>/<paciente>_...").
-- Enquanto os arquivos antigos (sem prefixo de clínica) não forem migrados, um
-- FALLBACK os mantém acessíveis apenas à clínica #1 (hgsodonto). Assim nada quebra.
--
-- Pré-requisito: Fases 0, 1 e 2 aplicadas. Rodar UMA vez no SQL Editor (staging antes).
-- O código do app passa a enviar os arquivos já com o prefixo clinica_id/ (ver src/lib/clinica.ts).

BEGIN;

-- Extrai a clínica do caminho: devolve o id SÓ se o 1º segmento for uma clínica real.
-- Caminhos antigos (flat "<paciente>_ts.jpg" ou folder "<paciente>/arquivo") devolvem NULL.
CREATE OR REPLACE FUNCTION public.clinica_do_caminho(_name text)
RETURNS uuid LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE seg text := split_part(_name, '/', 1); c uuid;
BEGIN
  BEGIN c := seg::uuid; EXCEPTION WHEN others THEN RETURN NULL; END;
  RETURN (SELECT id FROM public.clinicas WHERE id = c);
END $$;

GRANT EXECUTE ON FUNCTION public.clinica_do_caminho(text) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.clinica_do_caminho(text) FROM anon, PUBLIC;

-- Remove as policies antigas (is_staff) dos buckets do gerenciador.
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

-- Novas policies: isola pelo prefixo de clínica; fallback só p/ arquivos legados da clínica #1.
-- (SELECT/UPDATE/DELETE têm o fallback; INSERT exige o prefixo correto — novos uploads já vêm certos.)
DROP POLICY IF EXISTS "Equipe lê arquivos da clínica" ON storage.objects;
CREATE POLICY "Equipe lê arquivos da clínica" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id IN ('fotos_pacientes', 'exames') AND (
      public.is_membro(auth.uid(), public.clinica_do_caminho(name))
      OR (public.clinica_do_caminho(name) IS NULL
          AND public.is_membro(auth.uid(), (SELECT id FROM public.clinicas WHERE slug = 'hgsodonto')))
    )
  );

DROP POLICY IF EXISTS "Equipe envia arquivos da clínica" ON storage.objects;
CREATE POLICY "Equipe envia arquivos da clínica" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id IN ('fotos_pacientes', 'exames')
    AND public.is_membro(auth.uid(), public.clinica_do_caminho(name))
  );

DROP POLICY IF EXISTS "Equipe altera arquivos da clínica" ON storage.objects;
CREATE POLICY "Equipe altera arquivos da clínica" ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id IN ('fotos_pacientes', 'exames') AND (
      public.is_membro(auth.uid(), public.clinica_do_caminho(name))
      OR (public.clinica_do_caminho(name) IS NULL
          AND public.is_membro(auth.uid(), (SELECT id FROM public.clinicas WHERE slug = 'hgsodonto')))
    )
  )
  WITH CHECK (
    bucket_id IN ('fotos_pacientes', 'exames')
    AND public.is_membro(auth.uid(), public.clinica_do_caminho(name))
  );

DROP POLICY IF EXISTS "Equipe apaga arquivos da clínica" ON storage.objects;
CREATE POLICY "Equipe apaga arquivos da clínica" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id IN ('fotos_pacientes', 'exames') AND (
      public.is_membro(auth.uid(), public.clinica_do_caminho(name))
      OR (public.clinica_do_caminho(name) IS NULL
          AND public.is_membro(auth.uid(), (SELECT id FROM public.clinicas WHERE slug = 'hgsodonto')))
    )
  );

COMMIT;

-- Depois de migrar os arquivos legados (scripts/migrar-arquivos-clinica.mjs) para o
-- prefixo clinica_id/, dá para remover o ramo de fallback (clinica_do_caminho IS NULL)
-- destas policies, deixando o isolamento estrito.

-- ===== 20261204_fase3_onboarding.sql =====
-- SaaS multi-tenant — FASE 3: onboarding de clínica nova + gate por status.
-- 1) Separa associação pura (e_membro) de "associação + clínica ativa" (is_membro):
--    a RLS dos dados passa a exigir que a clínica esteja ATIVA/trial válido/atrasada,
--    então uma clínica suspensa/cancelada/trial vencido perde acesso aos dados —
--    é o enforcement de cobrança no banco. O dono ainda enxerga a própria clínica
--    (para ver o aviso e pagar), porque as policies de clinicas usam e_membro.
-- 2) Função que cria a clínica nova (trial 14 dias) + o admin, usada pela rota
--    /api/clinicas/cadastrar (service_role).
--
-- Pré-requisito: Fases 0/1/2 aplicadas. Aditiva; testar no staging antes da produção.
-- A clínica #1 (hgsodonto) é 'ativa' — nada muda para ela.

BEGIN;

-- Associação PURA (ignora status) — para as policies de clinicas/clinica_usuarios,
-- assim o dono de uma clínica suspensa ainda vê a própria clínica para regularizar.
CREATE OR REPLACE FUNCTION public.e_membro(_user_id uuid, _clinica_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.clinica_usuarios
    WHERE user_id = _user_id AND clinica_id = _clinica_id AND ativo
  )
$$;

-- is_membro agora é "membro E clínica com acesso liberado" (status).
-- Usada por TODA a RLS de dados e de storage, então controla o acesso por cobrança.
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
$$;

GRANT EXECUTE ON FUNCTION public.e_membro(uuid, uuid) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.e_membro(uuid, uuid) FROM anon, PUBLIC;

-- As policies de clinicas/clinica_usuarios passam a usar e_membro (mostram a clínica
-- mesmo suspensa). As de DADOS continuam em is_membro (status-aware) sem mudança.
DROP POLICY IF EXISTS "Membro vê a própria clínica" ON public.clinicas;
DROP POLICY IF EXISTS "Membro vê a própria clínica" ON public.clinicas;
CREATE POLICY "Membro vê a própria clínica" ON public.clinicas
  FOR SELECT TO authenticated USING (public.e_membro(auth.uid(), id));

DROP POLICY IF EXISTS "Membro vê a equipe da clínica" ON public.clinica_usuarios;
DROP POLICY IF EXISTS "Membro vê a equipe da clínica" ON public.clinica_usuarios;
CREATE POLICY "Membro vê a equipe da clínica" ON public.clinica_usuarios
  FOR SELECT TO authenticated USING (public.e_membro(auth.uid(), clinica_id));

-- Cria clínica nova (trial de 14 dias) + o usuário admin, de forma atômica.
-- Só o service_role chama (via /api/clinicas/cadastrar).
CREATE OR REPLACE FUNCTION public.criar_clinica_com_admin(
  _nome text, _slug text, _plano text, _admin_id uuid
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE cid uuid;
BEGIN
  INSERT INTO public.clinicas (nome, slug, plano, status, trial_ends_at)
  VALUES (_nome, _slug, _plano, 'trial', now() + interval '14 days')
  RETURNING id INTO cid;

  INSERT INTO public.clinica_usuarios (clinica_id, user_id, papel)
  VALUES (cid, _admin_id, 'admin');

  RETURN cid;
END $$;

REVOKE EXECUTE ON FUNCTION public.criar_clinica_com_admin(text, text, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.criar_clinica_com_admin(text, text, text, uuid) TO service_role;

-- Gate de acesso: o usuário é membro ativo de ALGUMA clínica com acesso liberado?
-- Usada no lugar de is_staff pelo app (login) e pelas rotas de API.
CREATE OR REPLACE FUNCTION public.tem_acesso(_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.clinica_usuarios cu
    JOIN public.clinicas c ON c.id = cu.clinica_id
    WHERE cu.user_id = _user_id AND cu.ativo
      AND (
        c.status IN ('ativa', 'atrasada')
        OR (c.status = 'trial' AND (c.trial_ends_at IS NULL OR c.trial_ends_at > now()))
      )
  )
$$;

GRANT EXECUTE ON FUNCTION public.tem_acesso(uuid) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.tem_acesso(uuid) FROM anon, PUBLIC;

NOTIFY pgrst, 'reload schema';

COMMIT;

-- Conferência:
-- SELECT public.is_membro(u.id, c.id), public.e_membro(u.id, c.id)
--   FROM public.clinica_usuarios cu
--   JOIN auth.users u ON u.id=cu.user_id JOIN public.clinicas c ON c.id=cu.clinica_id;
-- (clínica ativa: ambos true; clínica suspensa: e_membro true, is_membro false)

-- ===== 20261205_fase5_gating_por_plano.sql =====
-- SaaS multi-tenant — FASE 5: gating por plano (aditiva, reversível).
-- O plano Essencial (R$89) não inclui Financeiro/Comissões/Estoque/CRM
-- (ver hernanisouza.com.br/sorrigo/index.html, seção #planos). Até aqui essas
-- telas só eram escondidas no menu (Fase 5 do app); esta migração faz o mesmo
-- valer no banco, para que a restrição não dependa só do cliente confiar na UI.
--
-- Rodar UMA vez no SQL Editor, depois da Fase 4 (billing).

BEGIN;

-- Alguma clínica membro de _user_id, com clinica_id = _clinica_id, cujo plano
-- esteja em _planos? (replica is_membro + confere o plano numa função só, pra
-- não acrescentar mais uma viagem ao banco nas políticas.)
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
$$;

GRANT EXECUTE ON FUNCTION public.is_membro_com_plano(uuid, uuid, text[]) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.is_membro_com_plano(uuid, uuid, text[]) FROM anon, PUBLIC;

-- Tabelas que exigem plano Consultório ou Sistema+site (tudo que o Essencial
-- não inclui): Financeiro, Comissões, Estoque e CRM.
DO $$
DECLARE
  t text;
  tabelas text[] := ARRAY[
    'financeiro_lancamentos', 'comissoes_pagamentos',
    'estoque_itens', 'estoque_movimentos',
    'crm_etapas', 'crm_negociacoes', 'crm_atividades'
  ];
BEGIN
  FOREACH t IN ARRAY tabelas LOOP
    IF to_regclass('public.' || t) IS NULL THEN
      RAISE NOTICE 'tabela % não existe, pulando', t;
      CONTINUE;
    END IF;
    EXECUTE format('DROP POLICY IF EXISTS "Somente equipe" ON public.%I', t);
    EXECUTE format(
      'CREATE POLICY "Somente equipe" ON public.%I FOR ALL TO authenticated '
      'USING (public.is_membro_com_plano(auth.uid(), clinica_id, ARRAY[''consultorio'',''sistema_site''])) '
      'WITH CHECK (public.is_membro_com_plano(auth.uid(), clinica_id, ARRAY[''consultorio'',''sistema_site'']))', t);
  END LOOP;
END $$;

-- financeiro_cancelamentos é só leitura ("Equipe consulta" na Fase 2).
DROP POLICY IF EXISTS "Equipe consulta" ON public.financeiro_cancelamentos;
DROP POLICY IF EXISTS "Equipe consulta" ON public.financeiro_cancelamentos;
CREATE POLICY "Equipe consulta" ON public.financeiro_cancelamentos
  FOR SELECT TO authenticated
  USING (public.is_membro_com_plano(auth.uid(), clinica_id, ARRAY['consultorio','sistema_site']));

NOTIFY pgrst, 'reload schema';

COMMIT;

-- =====================================================================
-- Nota: isto só filtra LINHAS (RLS) — uma clínica Essencial passa a ver 0
-- resultados nessas tabelas, sem erro. O app (Fase 5) também esconde esses
-- itens do menu e mostra uma tela de "disponível no plano Consultório" ao
-- acessar a rota direto. O Painel continua liberado para todos os planos;
-- os widgets que dependem de financeiro/estoque simplesmente ficam vazios
-- para quem está no Essencial — é o comportamento esperado.
--
-- Reversão: recriar as mesmas políticas usando public.is_membro(...) em vez
-- de public.is_membro_com_plano(...) (volta ao predicado da Fase 2).

-- ===== 20261206_aviso_trial_vencendo.sql =====
-- SaaS multi-tenant — lembrete de trial vencendo por e-mail (aditiva).
-- Marca quando já avisamos o dono da clínica, para o cron diário não mandar
-- o mesmo e-mail duas vezes.

BEGIN;

ALTER TABLE public.clinicas
  ADD COLUMN IF NOT EXISTS trial_aviso_enviado_em timestamptz;

COMMIT;

-- ===== 20261207_tiss_preparo_convenios.sql =====
-- Preparo para integração TISS (futura): colunas não-sensíveis que identificam
-- a operadora no padrão TISS, sem armazenar nenhuma credencial ainda (isso só
-- entra quando houver uma operadora real homologada). Aditiva.

BEGIN;

ALTER TABLE public.convenios
  ADD COLUMN IF NOT EXISTS tiss_codigo_operadora text,
  ADD COLUMN IF NOT EXISTS tiss_webservice_url text;

COMMIT;

-- ===== 20261207b_denticao_overrides.sql =====
-- Override manual de dentição por posição no odontograma: quando a cronologia
-- por idade não bate com a boca real do paciente (dente decíduo retido,
-- sucessor que nunca vai nascer etc.), o dentista pode travar, por posição, se
-- mostra o dente permanente ou o decíduo correspondente. Chave é sempre o
-- número do dente permanente da posição; valor é 'PERMANENTE' ou 'DECIDUA'.
-- Aditiva.

BEGIN;

ALTER TABLE public.pacientes
  ADD COLUMN IF NOT EXISTS denticao_overrides jsonb NOT NULL DEFAULT '{}'::jsonb;

COMMIT;

-- ===== 20261208_autorizacao_convenios.sql =====
-- Autorização de procedimentos por convênio.
-- 1) Regras de autorização de cada convênio (canal, prazo, perícia, documentos).
-- 2) Solicitações de autorização por paciente (status, senha, prazo, validade).
-- Aditiva: nada existente é alterado. Rodar UMA vez no SQL Editor do projeto.

BEGIN;

ALTER TABLE public.convenios
  ADD COLUMN IF NOT EXISTS autorizacao_canal text
    CHECK (autorizacao_canal IS NULL OR autorizacao_canal IN
      ('PORTAL', 'TELEFONE', 'EMAIL', 'PRESENCIAL', 'NAO_EXIGE')),
  ADD COLUMN IF NOT EXISTS autorizacao_url text,
  ADD COLUMN IF NOT EXISTS autorizacao_prazo_dias_uteis integer
    CHECK (autorizacao_prazo_dias_uteis IS NULL OR autorizacao_prazo_dias_uteis >= 0),
  ADD COLUMN IF NOT EXISTS autorizacao_prazo_complexo_dias_uteis integer
    CHECK (autorizacao_prazo_complexo_dias_uteis IS NULL OR autorizacao_prazo_complexo_dias_uteis >= 0),
  ADD COLUMN IF NOT EXISTS autorizacao_urgencia_dispensa boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS autorizacao_urgencia_prazo_dias_uteis integer
    CHECK (autorizacao_urgencia_prazo_dias_uteis IS NULL OR autorizacao_urgencia_prazo_dias_uteis >= 0),
  ADD COLUMN IF NOT EXISTS autorizacao_pericia_inicial boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS autorizacao_pericia_final boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS autorizacao_documentos text,
  ADD COLUMN IF NOT EXISTS autorizacao_instrucoes text;

CREATE TABLE IF NOT EXISTS public.autorizacoes_convenio (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  clinica_id uuid REFERENCES public.clinicas(id),
  paciente_id uuid NOT NULL REFERENCES public.pacientes(id) ON DELETE CASCADE,
  convenio_id uuid REFERENCES public.convenios(id) ON DELETE SET NULL,
  procedimentos text NOT NULL,
  dentes text,
  urgencia boolean NOT NULL DEFAULT false,
  alta_complexidade boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'A_SOLICITAR' CHECK (status IN
    ('A_SOLICITAR', 'AGUARDANDO', 'PERICIA_INICIAL', 'AUTORIZADA', 'NEGADA',
     'PERICIA_FINAL', 'CONCLUIDA', 'CANCELADA')),
  senha text,
  solicitada_em date,
  prazo_limite date,
  validade date,
  observacoes text,
  criado_em timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS autorizacoes_convenio_paciente
  ON public.autorizacoes_convenio (paciente_id);
CREATE INDEX IF NOT EXISTS autorizacoes_convenio_clinica_status
  ON public.autorizacoes_convenio (clinica_id, status);

DROP TRIGGER IF EXISTS autorizacoes_convenio_clinica ON public.autorizacoes_convenio;
DROP TRIGGER IF EXISTS autorizacoes_convenio_clinica ON public.autorizacoes_convenio;
CREATE TRIGGER autorizacoes_convenio_clinica
  BEFORE INSERT ON public.autorizacoes_convenio
  FOR EACH ROW EXECUTE FUNCTION public.preencher_clinica_id();

ALTER TABLE public.autorizacoes_convenio ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Somente equipe" ON public.autorizacoes_convenio;
DROP POLICY IF EXISTS "Somente equipe" ON public.autorizacoes_convenio;
CREATE POLICY "Somente equipe" ON public.autorizacoes_convenio FOR ALL TO authenticated
  USING (public.is_membro(auth.uid(), clinica_id))
  WITH CHECK (public.is_membro(auth.uid(), clinica_id));

COMMIT;

-- ===== 20261208_importacao_easydental_ajustes.sql =====
-- Ajustes para a importação completa do Easy Dental, conforme diagnóstico do banco.
-- RLS e a regra "Somente equipe" já existiam nas tabelas novas; aqui entra só o
-- que faltava. Rodar UMA vez no SQL Editor. Idempotente.

BEGIN;

-- 1) Tirar o acesso anônimo (mesmo padrão das demais tabelas) ------------------

-- 2) autorizacoes_convenio: clinica_id obrigatório, índice e trigger -----------
UPDATE public.autorizacoes_convenio a
   SET clinica_id = p.clinica_id
  FROM public.pacientes p
 WHERE a.paciente_id = p.id AND a.clinica_id IS NULL;
ALTER TABLE public.autorizacoes_convenio ALTER COLUMN clinica_id SET NOT NULL;
CREATE INDEX IF NOT EXISTS autorizacoes_convenio_clinica_idx
  ON public.autorizacoes_convenio (clinica_id);
DROP TRIGGER IF EXISTS set_clinica_id ON public.autorizacoes_convenio;
DROP TRIGGER IF EXISTS set_clinica_id ON public.autorizacoes_convenio;
CREATE TRIGGER set_clinica_id BEFORE INSERT ON public.autorizacoes_convenio
  FOR EACH ROW EXECUTE FUNCTION public.preencher_clinica_id();

-- 3) id_easydental onde falta, com o mesmo índice único parcial já usado -------
DO $$
DECLARE
  t text;
  tabelas text[] := ARRAY[
    'pacientes', 'odontograma_registros', 'financeiro_lancamentos',
    'paciente_pagamentos', 'exames_idoc', 'convenios', 'procedimentos',
    'anamneses', 'profissionais'
  ];
BEGIN
  FOREACH t IN ARRAY tabelas LOOP
    EXECUTE format('ALTER TABLE public.%I ADD COLUMN IF NOT EXISTS id_easydental text', t);
    EXECUTE format(
      'CREATE UNIQUE INDEX IF NOT EXISTS %I ON public.%I (clinica_id, id_easydental) '
      'WHERE id_easydental IS NOT NULL', t || '_id_easydental', t);
  END LOOP;
END $$;

NOTIFY pgrst, 'reload schema';

COMMIT;

-- ===== 20261209_boletos.sql =====
-- Boletos do paciente emitidos pelo Mercado Pago (à vista ou parcelado).
-- Rodar UMA vez no SQL Editor, antes de configurar MERCADOPAGO_BOLETO_TOKEN.
-- A equipe só LÊ pelo navegador; quem grava são as rotas do servidor (service_role),
-- para ninguém marcar boleto como pago à mão.

BEGIN;

CREATE TABLE IF NOT EXISTS public.paciente_boletos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  clinica_id uuid NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
  paciente_id uuid NOT NULL REFERENCES public.pacientes(id) ON DELETE CASCADE,
  grupo_id uuid NOT NULL,
  parcela integer NOT NULL CHECK (parcela >= 1),
  total_parcelas integer NOT NULL CHECK (total_parcelas >= parcela),
  valor numeric(12,2) NOT NULL CHECK (valor > 0),
  vencimento date NOT NULL,
  descricao text NOT NULL,
  pagador jsonb NOT NULL,
  -- agendado: aguardando a data de emissão; emitindo: pedido em andamento.
  status text NOT NULL DEFAULT 'agendado'
    CHECK (status IN ('agendado', 'emitindo', 'pendente', 'pago', 'cancelado')),
  mp_payment_id text UNIQUE,
  link text,
  linha_digitavel text,
  erro text,
  pago_em date,
  criado_em timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS paciente_boletos_paciente_idx ON public.paciente_boletos (paciente_id, vencimento);
CREATE INDEX IF NOT EXISTS paciente_boletos_agendados_idx ON public.paciente_boletos (vencimento) WHERE status = 'agendado';

ALTER TABLE public.paciente_boletos ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Equipe consulta" ON public.paciente_boletos;
DROP POLICY IF EXISTS "Equipe consulta" ON public.paciente_boletos;
CREATE POLICY "Equipe consulta" ON public.paciente_boletos
  FOR SELECT TO authenticated USING (public.is_membro(auth.uid(), clinica_id));

NOTIFY pgrst, 'reload schema';

COMMIT;

-- ===== 20261210_boletos_segunda_via.sql =====
-- 2ª via automática de boleto vencido, com multa e juros.
-- Rodar UMA vez no SQL Editor, ANTES de publicar o código.

BEGIN;

ALTER TABLE public.paciente_boletos
  ADD COLUMN IF NOT EXISTS segunda_via integer NOT NULL DEFAULT 0,
  -- Valor e vencimento da primeira emissão: base do cálculo (não há juro sobre juro).
  ADD COLUMN IF NOT EXISTS valor_original numeric(12,2),
  ADD COLUMN IF NOT EXISTS vencimento_original date,
  -- UNIQUE: um boleto só pode ser substituído uma vez.
  ADD COLUMN IF NOT EXISTS substitui_id uuid UNIQUE REFERENCES public.paciente_boletos(id) ON DELETE SET NULL;

NOTIFY pgrst, 'reload schema';

COMMIT;

-- ===== 20261211_boletos_email.sql =====
-- Envio automático do boleto por e-mail: marca quando foi enviado, para não repetir.
-- Rodar UMA vez no SQL Editor, ANTES de publicar o código.

ALTER TABLE public.paciente_boletos ADD COLUMN IF NOT EXISTS email_enviado_em timestamptz;

NOTIFY pgrst, 'reload schema';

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

-- ===== 20261230_crm_automacao.sql =====
-- CRM ligado ao orçamento e à agenda: os cards passam a ser criados e movidos pelo banco.
--
--   Orçamento enviado   -> cria ou move o card para "Orçamento apresentado"
--   Orçamento aprovado  -> card vai para ganho (inclusive aprovação pelo link)
--   Orçamento recusado  -> card vai para perdido
--   Consulta marcada    -> lead do paciente vai para "Avaliação agendada"
--   Consulta atendida   -> vai para "Avaliado, falta orçamento"
--   Faltou/desmarcou    -> volta para "Contato feito", com ação para hoje
--
-- Cada etapa ganha uma chave fixa: renomear a etapa não quebra a automação.
-- Etapa excluída = aquela automação deixa de acontecer.
-- Uma falha aqui nunca impede salvar o orçamento ou a consulta (só gera aviso no log).
--
-- Plano Essencial não tem CRM: nada aqui cria funil, cria card ou move card para ele.
--
-- Rodar no SQL Editor, depois de 20261229. Idempotente.

BEGIN;

-- 1) Chave fixa das etapas ------------------------------------------------------
ALTER TABLE public.crm_etapas ADD COLUMN IF NOT EXISTS chave text;
ALTER TABLE public.crm_etapas DROP CONSTRAINT IF EXISTS crm_etapas_chave_check;
ALTER TABLE public.crm_etapas ADD CONSTRAINT crm_etapas_chave_check CHECK (
  chave IN ('NOVO', 'CONTATO', 'AVALIACAO', 'AVALIADO', 'ORCAMENTO', 'NEGOCIACAO', 'GANHO', 'PERDIDO')
);
CREATE UNIQUE INDEX IF NOT EXISTS crm_etapas_chave_unica
  ON public.crm_etapas (clinica_id, chave) WHERE chave IS NOT NULL;

-- Funis existentes: identifica as etapas pelo nome padrão (e ganho/perdido pelo tipo).
WITH candidatas AS (
  SELECT id, clinica_id, ordem,
    CASE
      WHEN tipo = 'GANHO' THEN 'GANHO'
      WHEN tipo = 'PERDIDO' THEN 'PERDIDO'
      WHEN nome ILIKE '%novo%' THEN 'NOVO'
      WHEN nome ILIKE 'contato%' OR nome ILIKE 'em contato%' THEN 'CONTATO'
      WHEN nome ILIKE '%agendad%' THEN 'AVALIACAO'
      WHEN nome ILIKE 'avaliado%' THEN 'AVALIADO'
      WHEN nome ILIKE '%orçamento%' OR nome ILIKE '%orcamento%' THEN 'ORCAMENTO'
      WHEN nome ILIKE '%negocia%' THEN 'NEGOCIACAO'
    END AS nova
  FROM public.crm_etapas
), escolhidas AS (
  SELECT DISTINCT ON (clinica_id, nova) id, clinica_id, nova
  FROM candidatas WHERE nova IS NOT NULL
  ORDER BY clinica_id, nova, ordem, id
)
UPDATE public.crm_etapas e SET chave = x.nova
FROM escolhidas x
WHERE e.id = x.id AND e.chave IS NULL
  AND NOT EXISTS (
    SELECT 1 FROM public.crm_etapas j WHERE j.clinica_id = x.clinica_id AND j.chave = x.nova
  );

-- Etapa nova "Avaliado, falta orçamento", antes de "Orçamento apresentado".
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT o.clinica_id, o.ordem
    FROM public.crm_etapas o
    WHERE o.chave = 'ORCAMENTO'
      AND EXISTS (SELECT 1 FROM public.crm_etapas a WHERE a.clinica_id = o.clinica_id AND a.chave = 'AVALIACAO')
      AND NOT EXISTS (SELECT 1 FROM public.crm_etapas a WHERE a.clinica_id = o.clinica_id AND a.chave = 'AVALIADO')
  LOOP
    UPDATE public.crm_etapas SET ordem = ordem + 1 WHERE clinica_id = r.clinica_id AND ordem >= r.ordem;
    INSERT INTO public.crm_etapas (clinica_id, nome, ordem, cor, tipo, chave)
    VALUES (r.clinica_id, 'Avaliado, falta orçamento', r.ordem, '#14b8a6', 'ABERTA', 'AVALIADO');
  END LOOP;
END $$;

-- 2) Quem tem CRM no plano ------------------------------------------------------
CREATE OR REPLACE FUNCTION public.crm_no_plano(_clinica_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.clinicas WHERE id = _clinica_id AND plano IN ('consultorio', 'sistema_site')
  )
$$;
REVOKE EXECUTE ON FUNCTION public.crm_no_plano(uuid) FROM PUBLIC, anon, authenticated;

-- Funil padrão para clínicas com CRM e sem nenhuma etapa (novas ou após upgrade).
CREATE OR REPLACE FUNCTION public.crm_criar_etapas_padrao(_clinica_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.crm_no_plano(_clinica_id)
     OR EXISTS (SELECT 1 FROM public.crm_etapas WHERE clinica_id = _clinica_id) THEN
    RETURN;
  END IF;
  INSERT INTO public.crm_etapas (clinica_id, nome, ordem, cor, tipo, chave) VALUES
    (_clinica_id, 'Novo lead', 1, '#38bdf8', 'ABERTA', 'NOVO'),
    (_clinica_id, 'Contato feito', 2, '#a78bfa', 'ABERTA', 'CONTATO'),
    (_clinica_id, 'Avaliação agendada', 3, '#facc15', 'ABERTA', 'AVALIACAO'),
    (_clinica_id, 'Avaliado, falta orçamento', 4, '#14b8a6', 'ABERTA', 'AVALIADO'),
    (_clinica_id, 'Orçamento apresentado', 5, '#fb923c', 'ABERTA', 'ORCAMENTO'),
    (_clinica_id, 'Em negociação', 6, '#f472b6', 'ABERTA', 'NEGOCIACAO'),
    (_clinica_id, 'Fechado (ganho)', 7, '#22c55e', 'GANHO', 'GANHO'),
    (_clinica_id, 'Perdido', 8, '#94a3b8', 'PERDIDO', 'PERDIDO');
END $$;
REVOKE EXECUTE ON FUNCTION public.crm_criar_etapas_padrao(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.crm_clinica_nova()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.crm_criar_etapas_padrao(NEW.id);
  RETURN NEW;
EXCEPTION WHEN others THEN
  -- Nunca impede o cadastro ou a troca de plano.
  RAISE WARNING 'crm_clinica_nova: %', SQLERRM;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS crm_clinica_nova ON public.clinicas;
DROP TRIGGER IF EXISTS crm_clinica_nova ON public.clinicas;
CREATE TRIGGER crm_clinica_nova AFTER INSERT OR UPDATE OF plano ON public.clinicas
  FOR EACH ROW EXECUTE FUNCTION public.crm_clinica_nova();

SELECT public.crm_criar_etapas_padrao(id) FROM public.clinicas;

-- 3) Histórico do card na mesma clínica do card ---------------------------------
-- Sem usuário logado (aprovação pelo link), o preenchimento automático usaria a
-- primeira clínica cadastrada.
CREATE OR REPLACE FUNCTION public.crm_negociacao_depois()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  autor text := coalesce(public.crm_email_atual(), 'sistema');
  etapa_nova text;
  etapa_antiga text;
BEGIN
  SELECT nome INTO etapa_nova FROM public.crm_etapas WHERE id = NEW.etapa_id;
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.crm_atividades (clinica_id, negociacao_id, tipo, descricao, autor)
    VALUES (NEW.clinica_id, NEW.id, 'SISTEMA',
            'Negociação criada em "' || coalesce(etapa_nova, '?') || '"'
              || coalesce(' (origem: ' || NEW.origem || ')', ''),
            autor);
  ELSIF NEW.etapa_id IS DISTINCT FROM OLD.etapa_id THEN
    SELECT nome INTO etapa_antiga FROM public.crm_etapas WHERE id = OLD.etapa_id;
    INSERT INTO public.crm_atividades (clinica_id, negociacao_id, tipo, descricao, autor)
    VALUES (NEW.clinica_id, NEW.id, 'ETAPA',
            'Movida de "' || coalesce(etapa_antiga, '?') || '" para "' || coalesce(etapa_nova, '?') || '"'
              || coalesce(' — motivo: ' || nullif(NEW.motivo_perda, ''), ''),
            autor);
  END IF;
  RETURN NEW;
END $$;

-- 4) Orçamento -> CRM -----------------------------------------------------------
CREATE OR REPLACE FUNCTION public.crm_de_orcamento()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  hoje date := (now() AT TIME ZONE 'America/Sao_Paulo')::date;
  card public.crm_negociacoes%ROWTYPE;
  destino public.crm_etapas%ROWTYPE;
  atual public.crm_etapas%ROWTYPE;
  p record;
BEGIN
  IF NOT public.crm_no_plano(NEW.clinica_id) THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' AND NEW.status IS NOT DISTINCT FROM OLD.status THEN
    IF NEW.total IS DISTINCT FROM OLD.total THEN
      UPDATE public.crm_negociacoes n SET valor_estimado = NEW.total
      FROM public.crm_etapas e
      WHERE n.orcamento_id = NEW.id AND e.id = n.etapa_id AND e.tipo = 'ABERTA';
    END IF;
    RETURN NEW;
  END IF;

  -- Importação de histórico antigo não vira card.
  IF TG_OP = 'INSERT' AND NEW.criado_em < now() - interval '1 day' THEN
    RETURN NEW;
  END IF;

  SELECT * INTO destino FROM public.crm_etapas
  WHERE clinica_id = NEW.clinica_id AND chave = CASE NEW.status
    WHEN 'ENVIADO' THEN 'ORCAMENTO'
    WHEN 'APROVADO' THEN 'GANHO'
    WHEN 'RECUSADO' THEN 'PERDIDO'
  END;
  IF NOT FOUND THEN
    RETURN NEW; -- rascunho, ou a clínica excluiu a etapa
  END IF;

  SELECT * INTO card FROM public.crm_negociacoes WHERE orcamento_id = NEW.id;

  -- Lead aberto do mesmo paciente ainda sem orçamento: é a mesma negociação.
  IF card.id IS NULL THEN
    SELECT n.* INTO card FROM public.crm_negociacoes n
    JOIN public.crm_etapas e ON e.id = n.etapa_id
    WHERE n.clinica_id = NEW.clinica_id AND n.paciente_id = NEW.paciente_id
      AND n.orcamento_id IS NULL AND e.tipo = 'ABERTA'
    ORDER BY n.criado_em DESC LIMIT 1
    FOR UPDATE OF n;
    IF card.id IS NOT NULL THEN
      UPDATE public.crm_negociacoes SET orcamento_id = NEW.id WHERE id = card.id;
    END IF;
  END IF;

  IF card.id IS NULL THEN
    SELECT nome, telefone, email INTO p FROM public.pacientes WHERE id = NEW.paciente_id;
    INSERT INTO public.crm_negociacoes (
      clinica_id, etapa_id, nome, telefone, email, origem, paciente_id, orcamento_id,
      responsavel_id, procedimento_interesse, valor_estimado, motivo_perda, proxima_acao, proxima_acao_em
    ) VALUES (
      NEW.clinica_id, destino.id, coalesce(p.nome, 'Paciente'), p.telefone, p.email, 'Orçamento',
      NEW.paciente_id, NEW.id, NEW.profissional_id,
      (SELECT string_agg(i.item ->> 'procedimento', ', ' ORDER BY i.pos)
         FROM jsonb_array_elements(
                CASE WHEN jsonb_typeof(NEW.itens) = 'array' THEN NEW.itens ELSE '[]'::jsonb END
              ) WITH ORDINALITY AS i(item, pos)
        WHERE i.pos <= 3),
      NEW.total,
      CASE WHEN destino.tipo = 'PERDIDO' THEN 'Orçamento recusado' END,
      CASE WHEN destino.tipo = 'ABERTA' THEN 'Retomar contato sobre o orçamento' END,
      CASE WHEN destino.tipo = 'ABERTA' THEN hoje + 1 END
    );
  ELSE
    SELECT * INTO atual FROM public.crm_etapas WHERE id = card.etapa_id;
    IF destino.tipo = 'ABERTA' THEN
      -- Não volta quem já está adiante (ex.: em negociação); reabre quem estava fechado.
      UPDATE public.crm_negociacoes SET
        etapa_id = CASE WHEN atual.tipo = 'ABERTA' AND atual.ordem >= destino.ordem
                        THEN etapa_id ELSE destino.id END,
        valor_estimado = NEW.total,
        proxima_acao = 'Retomar contato sobre o orçamento',
        proxima_acao_em = hoje + 1
      WHERE id = card.id;
    ELSE
      UPDATE public.crm_negociacoes SET
        etapa_id = destino.id,
        valor_estimado = NEW.total,
        fechado_em = now(),
        motivo_perda = CASE WHEN destino.tipo = 'PERDIDO'
                            THEN coalesce(motivo_perda, 'Orçamento recusado') END,
        proxima_acao = NULL,
        proxima_acao_em = NULL
      WHERE id = card.id;
    END IF;
  END IF;

  -- Alternativas do mesmo paciente continuam abertas, mas pedem revisão antes de cobrar.
  IF NEW.status = 'APROVADO' THEN
    UPDATE public.crm_negociacoes n SET
      proxima_acao = 'Revisar: paciente aprovou outro orçamento',
      proxima_acao_em = hoje
    FROM public.crm_etapas e
    WHERE n.clinica_id = NEW.clinica_id AND n.paciente_id = NEW.paciente_id
      AND n.orcamento_id IS NOT NULL AND n.orcamento_id <> NEW.id
      AND e.id = n.etapa_id AND e.tipo = 'ABERTA';
  END IF;
  RETURN NEW;
EXCEPTION WHEN others THEN
  RAISE WARNING 'crm_de_orcamento: %', SQLERRM;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS crm_de_orcamento ON public.orcamentos;
DROP TRIGGER IF EXISTS crm_de_orcamento ON public.orcamentos;
CREATE TRIGGER crm_de_orcamento AFTER INSERT OR UPDATE OF status, total ON public.orcamentos
  FOR EACH ROW EXECUTE FUNCTION public.crm_de_orcamento();

-- 5) Agenda -> CRM --------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.crm_de_agendamento()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  hoje date := (now() AT TIME ZONE 'America/Sao_Paulo')::date;
  card public.crm_negociacoes%ROWTYPE;
  atual public.crm_etapas%ROWTYPE;
  destino public.crm_etapas%ROWTYPE;
  acao text;
  quando date;
BEGIN
  IF NOT public.crm_no_plano(NEW.clinica_id)
     OR NEW.paciente_id IS NULL
     OR coalesce(NEW.procedimento, '') LIKE 'COMPROMISSO%'
     OR NEW.data < hoje - 7 THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE'
     AND NEW.status IS NOT DISTINCT FROM OLD.status
     AND NEW.data IS NOT DISTINCT FROM OLD.data
     AND NEW.paciente_id IS NOT DISTINCT FROM OLD.paciente_id THEN
    RETURN NEW;
  END IF;

  -- Só mexe em lead aberto e ainda sem orçamento; consulta de rotina não cria card.
  SELECT n.* INTO card FROM public.crm_negociacoes n
  JOIN public.crm_etapas e ON e.id = n.etapa_id
  WHERE n.clinica_id = NEW.clinica_id AND n.paciente_id = NEW.paciente_id
    AND n.orcamento_id IS NULL AND e.tipo = 'ABERTA'
  ORDER BY n.criado_em DESC LIMIT 1
  FOR UPDATE OF n;
  IF NOT FOUND THEN RETURN NEW; END IF;
  SELECT * INTO atual FROM public.crm_etapas WHERE id = card.etapa_id;

  IF NEW.status IN ('AGENDADO', 'CONFIRMADO') AND NEW.data >= hoje THEN
    SELECT * INTO destino FROM public.crm_etapas WHERE clinica_id = NEW.clinica_id AND chave = 'AVALIACAO';
    IF NOT FOUND OR atual.ordem > destino.ordem THEN RETURN NEW; END IF;
    acao := 'Consulta de avaliação';
    quando := NEW.data;
  ELSIF NEW.status = 'ATENDIDO' THEN
    SELECT * INTO destino FROM public.crm_etapas WHERE clinica_id = NEW.clinica_id AND chave = 'AVALIADO';
    IF NOT FOUND OR atual.ordem >= destino.ordem THEN RETURN NEW; END IF;
    acao := 'Montar e enviar o orçamento';
    quando := hoje + 1;
  ELSIF NEW.status IN ('FALTOU', 'DESMARCADO') AND atual.chave = 'AVALIACAO' THEN
    -- Com outra consulta marcada, não há o que remarcar.
    IF EXISTS (SELECT 1 FROM public.agendamentos a
               WHERE a.clinica_id = NEW.clinica_id AND a.paciente_id = NEW.paciente_id
                 AND a.id <> NEW.id AND a.data >= hoje AND a.status IN ('AGENDADO', 'CONFIRMADO')) THEN
      RETURN NEW;
    END IF;
    SELECT * INTO destino FROM public.crm_etapas WHERE clinica_id = NEW.clinica_id AND chave = 'CONTATO';
    IF NOT FOUND THEN RETURN NEW; END IF;
    acao := 'Remarcar avaliação';
    quando := hoje;
  ELSE
    RETURN NEW;
  END IF;

  UPDATE public.crm_negociacoes
  SET etapa_id = destino.id, proxima_acao = acao, proxima_acao_em = quando
  WHERE id = card.id;
  RETURN NEW;
EXCEPTION WHEN others THEN
  RAISE WARNING 'crm_de_agendamento: %', SQLERRM;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS crm_de_agendamento ON public.agendamentos;
DROP TRIGGER IF EXISTS crm_de_agendamento ON public.agendamentos;
CREATE TRIGGER crm_de_agendamento AFTER INSERT OR UPDATE OF status, data, paciente_id ON public.agendamentos
  FOR EACH ROW EXECUTE FUNCTION public.crm_de_agendamento();

-- 6) Acerto do que já existe: card aberto de orçamento já decidido ---------------
UPDATE public.crm_negociacoes n SET
  etapa_id = d.id,
  fechado_em = coalesce(o.aprovado_em, now()),
  motivo_perda = CASE WHEN d.tipo = 'PERDIDO' THEN 'Orçamento recusado' END,
  proxima_acao = NULL,
  proxima_acao_em = NULL
FROM public.orcamentos o, public.crm_etapas atual, public.crm_etapas d
WHERE public.crm_no_plano(n.clinica_id)
  AND o.id = n.orcamento_id AND atual.id = n.etapa_id AND atual.tipo = 'ABERTA'
  AND d.clinica_id = n.clinica_id
  AND d.chave = CASE o.status WHEN 'APROVADO' THEN 'GANHO' WHEN 'RECUSADO' THEN 'PERDIDO' END;

NOTIFY pgrst, 'reload schema';

COMMIT;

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

-- Visitante da demo não tem o aplicativo autenticador: sem exigir o segundo fator.
UPDATE public.clinicas SET exige_dois_fatores = false WHERE slug = 'hgsodonto';

-- ===== 90_dados_demo.sql =====
-- Demonstração: dados 100% fictícios.
-- Cria a função public.demo_popular(), que APAGA todos os dados clínicos e
-- recria pacientes, agenda, odontogramas, orçamentos, financeiro, estoque e CRM
-- inventados. As datas são relativas a hoje, então a agenda sempre parece atual.
-- Rode de novo a qualquer momento para restaurar a demo:  SELECT public.demo_popular();
-- NUNCA rode isto no banco real da clínica.

BEGIN;

-- CPF com dígitos verificadores válidos, gerado a partir de um número qualquer.
CREATE OR REPLACE FUNCTION public.demo_cpf(semente integer)
RETURNS text LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE
  base text := lpad(((semente * 7919 + 123456) % 1000000000)::text, 9, '0');
  soma int; d1 int; d2 int; i int;
BEGIN
  soma := 0;
  FOR i IN 1..9 LOOP soma := soma + substr(base, i, 1)::int * (11 - i); END LOOP;
  d1 := 11 - soma % 11; IF d1 >= 10 THEN d1 := 0; END IF;
  soma := 0;
  FOR i IN 1..9 LOOP soma := soma + substr(base, i, 1)::int * (12 - i); END LOOP;
  soma := soma + d1 * 2;
  d2 := 11 - soma % 11; IF d2 >= 10 THEN d2 := 0; END IF;
  RETURN substr(base,1,3) || '.' || substr(base,4,3) || '.' || substr(base,7,3) || '-' || d1 || d2;
END $$;

CREATE OR REPLACE FUNCTION public.demo_popular()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  nomes text[] := ARRAY[
    'Ana Paula Sorrigo Ribeiro','Bruno Carvalho Sorrigo Lima','Camila Duarte Sorrigo Fonseca','Diego Martins Sorrigo Rocha',
    'Eduarda Nogueira Sorrigo Pires','Felipe Andrade Sorrigo Costa','Gabriela Moreira Sorrigo Teles','Henrique Batista Sorrigo Melo',
    'Isabela Cardoso Sorrigo Vieira','João Pedro Sorrigo Almeida','Juliana Freitas Sorrigo Barros','Lucas Gonçalves Sorrigo Prado',
    'Mariana Lopes Sorrigo Azevedo','Mateus Correia Sorrigo Dias','Natália Rezende Sorrigo Campos','Otávio Siqueira Sorrigo Neves',
    'Patrícia Monteiro Sorrigo Reis','Rafael Teixeira Sorrigo Brandão','Renata Farias Sorrigo Moura','Rodrigo Pacheco Sorrigo Antunes',
    'Sabrina Queiroz Sorrigo Lacerda','Thiago Rangel Sorrigo Cunha','Valéria Bastos Sorrigo Peixoto','Vinícius Leal Sorrigo Coutinho',
    'Yasmin Torres Sorrigo Macedo','Alberto Fontes Sorrigo Guerra','Beatriz Sampaio Sorrigo Vidal','Carlos Eduardo Sorrigo Mendes',
    'Daniela Rios Sorrigo Amaral','Fernando Vasconcelos Sorrigo Paiva'];
  -- Os nomes alternam feminino (posição ímpar) e masculino (posição par).
  -- As duas listas de profissões seguem a mesma ordem, cada uma no seu gênero.
  profissoes_f text[] := ARRAY['Professora','Engenheira','Advogada','Estudante','Enfermeira','Comerciante',
    'Analista de sistemas','Contadora','Arquiteta','Aposentada','Designer','Motorista','Farmacêutica','Vendedora'];
  profissoes_m text[] := ARRAY['Professor','Engenheiro','Advogado','Estudante','Enfermeiro','Comerciante',
    'Analista de sistemas','Contador','Arquiteto','Aposentado','Designer','Motorista','Farmacêutico','Vendedor'];
  ruas text[] := ARRAY['Rua das Acácias','Av. dos Ipês','Rua do Bosque','Rua das Palmeiras','Av. Central',
    'Rua dos Girassóis','Rua Primavera','Av. das Flores'];
  alergias text[] := ARRAY[NULL,NULL,NULL,NULL,'Penicilina','Dipirona','Látex',NULL,'Anestésico com vasoconstritor',NULL];
  pac uuid[] := '{}';
  pid uuid;
  prof_hernani uuid; prof_ana uuid; prof_carlos uuid;
  conv_amil uuid; conv_odonto uuid;
  i int; d int; h int; dia date; st text; v_nome text; v_email text;
  horas time[] := ARRAY['08:00','08:30','09:00','10:00','10:30','11:00','13:30','14:00','15:00','16:00','16:30','17:00']::time[];
  procs_ag text[] := ARRAY['Avaliação / Consulta','Procedimento / Tratamento','Retorno / Revisão','Urgência / Dor','Manutenção Ortodôntica'];
  cores_ag text[] := ARRAY['#facc15','#86efac','#67e8f9','#fca5a5','#d8b4fe'];
  orc_id uuid;
  etapa uuid[];
  item_id uuid;
BEGIN
  -- A guarda do prontuário bloqueia excluir pacientes; aqui é a demo sendo recriada.
  PERFORM set_config('sorrigo.permitir_exclusao', 'on', true);
  -- Limpa tudo (ordem respeita as chaves estrangeiras).
  DELETE FROM crm_atividades; DELETE FROM crm_negociacoes;
  DELETE FROM comissoes_pagamentos; DELETE FROM financeiro_cancelamentos;
  DELETE FROM estoque_movimentos; DELETE FROM estoque_itens;
  DELETE FROM orcamentos; DELETE FROM anamneses;
  DELETE FROM agendamentos; DELETE FROM odontograma_registros;
  DELETE FROM paciente_pagamentos; DELETE FROM financeiro_lancamentos;
  DELETE FROM exames_idoc; DELETE FROM pacientes; DELETE FROM pacientes_excluidos;
  DELETE FROM profissionais; DELETE FROM convenios; DELETE FROM procedimentos_valores;

  -- Profissionais e convênios ----------------------------------------------------
  INSERT INTO profissionais (nome, nome_completo, cro, especialidade, cor, percentual_comissao, padrao, sexo)
  VALUES ('Dr. Hernani', 'Hernani Godinho de Souza', 'CRO-SP 00000', 'Clínica Geral', '#facc15', 0, true, 'Masculino')
  RETURNING id INTO prof_hernani;
  INSERT INTO profissionais (nome, nome_completo, cro, especialidade, cor, percentual_comissao, sexo)
  VALUES ('Dra. Ana', 'Ana Beatriz Fictícia', 'CRO-SP 11111', 'Ortodontia', '#d8b4fe', 40, 'Feminino')
  RETURNING id INTO prof_ana;
  INSERT INTO profissionais (nome, nome_completo, cro, especialidade, cor, percentual_comissao, sexo)
  VALUES ('Dr. Carlos', 'Carlos Exemplo Junior', 'CRO-SP 22222', 'Endodontia', '#67e8f9', 35, 'Masculino')
  RETURNING id INTO prof_carlos;

  INSERT INTO convenios (nome, registro_ans, telefone, desconto_percentual, prazo_recebimento_dias)
  VALUES ('Sorriso Saúde (fictício)', '000001', '(11) 4000-0000', 15, 30) RETURNING id INTO conv_amil;
  INSERT INTO convenios (nome, registro_ans, telefone, desconto_percentual, prazo_recebimento_dias)
  VALUES ('OdontoPlus (fictício)', '000002', '(11) 4000-0001', 10, 45) RETURNING id INTO conv_odonto;

  -- Tabela de preços ---------------------------------------------------------------
  INSERT INTO procedimentos_valores (procedimento, especialidade, valor) VALUES
    ('Consulta Odontológica Inicial / Avaliação Clínica', 'Diagnóstico & Prevenção', 150),
    ('Profilaxia (Limpeza, Polimento Coronário e Jato de Bicarbonato)', 'Diagnóstico & Prevenção', 220),
    ('Aplicação Tópica de Flúor', 'Diagnóstico & Prevenção', 80),
    ('Radiografia Periapical', 'Diagnóstico & Prevenção', 60),
    ('Restauração em Resina Fotopolimerizável (1 Face)', 'Dentística (Restaurações & Estética)', 250),
    ('Restauração em Resina Fotopolimerizável (2 Faces)', 'Dentística (Restaurações & Estética)', 320),
    ('Restauração em Resina Fotopolimerizável (3 Faces - MOD)', 'Dentística (Restaurações & Estética)', 400),
    ('Clareamento Dental de Consultório (Laser/LED)', 'Dentística (Restaurações & Estética)', 1200),
    ('Faceta Direta em Resina Composta', 'Dentística (Restaurações & Estética)', 650),
    ('Tratamento Endodôntico Unirradicular (1 Canal)', 'Endodontia (Tratamento de Canal)', 800),
    ('Tratamento Endodôntico Multirradicular (3 ou mais Canais)', 'Endodontia (Tratamento de Canal)', 1400),
    ('Exodontia Simples', 'Cirurgia', 300),
    ('Coroa Total em Cerâmica', 'Prótese', 2200),
    ('Implante Dentário Unitário', 'Implantodontia', 3500);

  -- Pacientes ------------------------------------------------------------------------
  FOR i IN 1..array_length(nomes, 1) LOOP
    v_nome := nomes[i];
    v_email := lower(translate(split_part(v_nome, ' ', 1) || '.' || split_part(v_nome, ' ', array_length(string_to_array(v_nome, ' '), 1)),
                   'áàâãéêíóôõúçÁÉÍÓÚÇ', 'aaaaeeiooouc AEIOUC')) || '@example.com';
    INSERT INTO pacientes (nome, cpf, telefone, email, endereco, profissao, data_nascimento, alergias,
                           convenio, convenio_id, origem, consentimento_lgpd, consentimento_em, criado_em)
    VALUES (
      v_nome, demo_cpf(i), '(11) 90000-' || lpad((1000 + i)::text, 4, '0'), v_email,
      ruas[1 + i % array_length(ruas, 1)] || ', ' || (100 + i * 7) || ' — Cidade Exemplo/SP',
      CASE WHEN i % 2 = 1 THEN profissoes_f[1 + i % array_length(profissoes_f, 1)]
                          ELSE profissoes_m[1 + i % array_length(profissoes_m, 1)] END,
      (current_date - ((18 + (i * 37) % 55) * 365 + i * 11) * interval '1 day')::date,
      alergias[1 + i % array_length(alergias, 1)],
      CASE WHEN i % 5 = 0 THEN 'Sorriso Saúde (fictício)' WHEN i % 7 = 0 THEN 'OdontoPlus (fictício)' END,
      CASE WHEN i % 5 = 0 THEN conv_amil WHEN i % 7 = 0 THEN conv_odonto END,
      CASE WHEN i % 4 = 0 THEN 'site' ELSE 'manual' END,
      true, now() - (i || ' days')::interval,
      now() - ((200 - i * 6) || ' days')::interval
    ) RETURNING id INTO pid;
    pac := pac || pid;
  END LOOP;

  -- Anamnese de alguns pacientes ---------------------------------------------------
  INSERT INTO anamneses (paciente_id, respostas, observacoes, atualizado_por)
  SELECT p,
         (SELECT jsonb_agg(jsonb_build_object(
                   'pergunta_id', q.id, 'pergunta', q.texto, 'tipo', q.tipo, 'gera_alerta', q.gera_alerta,
                   'resposta', CASE
                     WHEN q.tipo = 'TEXTO' THEN ''
                     WHEN q.ordem = 30 AND n % 3 = 0 THEN 'SIM'
                     WHEN q.ordem = 40 AND n % 4 = 0 THEN 'SIM'
                     WHEN q.ordem = 130 AND n % 5 = 0 THEN 'SIM'
                     ELSE 'NAO' END,
                   'detalhe', CASE WHEN q.ordem = 30 AND n % 3 = 0 THEN 'Penicilina' ELSE '' END)
                 ORDER BY q.ordem)
          FROM anamnese_perguntas q WHERE q.ativo),
         CASE WHEN n % 3 = 0 THEN 'Paciente relata alergia — conferir antes de prescrever.' END,
         'demo@sorrigo.com.br'
  FROM unnest(pac[1:12]) WITH ORDINALITY AS t(p, n);

  -- Odontograma: procedimentos realizados e planejados -------------------------------
  FOR i IN 1..array_length(pac, 1) LOOP
    INSERT INTO odontograma_registros (paciente_id, numero_dente, face, procedimento, status, valor, profissional_id, criado_em, realizado_em)
    VALUES
      (pac[i], 11 + (i % 7), 'Oclusal', 'Restauração em Resina Fotopolimerizável (1 Face)', 'REALIZADO', 250, prof_hernani,
         now() - ((60 + i) || ' days')::interval, now() - ((40 + i % 25) || ' days')::interval),
      (pac[i], 36, 'Dente Inteiro', 'Profilaxia (Limpeza, Polimento Coronário e Jato de Bicarbonato)', 'REALIZADO', 220, prof_hernani,
         now() - ((30 + i) || ' days')::interval, now() - ((i % 28) || ' days')::interval);
    IF i % 2 = 0 THEN
      INSERT INTO odontograma_registros (paciente_id, numero_dente, face, procedimento, status, valor, profissional_id)
      VALUES (pac[i], 46, 'Dente Inteiro', 'Tratamento Endodôntico Multirradicular (3 ou mais Canais)', 'PLANEJADO', 1400, prof_carlos),
             (pac[i], 24, 'Mesial, Oclusal', 'Restauração em Resina Fotopolimerizável (2 Faces)', 'PLANEJADO', 320, prof_hernani);
    END IF;
    IF i % 3 = 0 THEN
      INSERT INTO odontograma_registros (paciente_id, numero_dente, face, procedimento, status, valor, profissional_id)
      VALUES (pac[i], 21, 'Vestibular', 'Faceta Direta em Resina Composta', 'PLANEJADO', 650, prof_hernani),
             (pac[i], 38, 'Dente Inteiro', 'Exodontia Simples', 'OBSERVADO', 0, prof_hernani);
    END IF;
    IF i % 6 = 0 THEN
      INSERT INTO odontograma_registros (paciente_id, numero_dente, face, procedimento, status, valor, profissional_id, realizado_em)
      VALUES (pac[i], 26, 'Dente Inteiro', 'Tratamento Endodôntico Multirradicular (3 ou mais Canais)', 'REALIZADO', 1400, prof_carlos,
              now() - ((i % 20) || ' days')::interval);
    END IF;
  END LOOP;

  -- Agenda: semana passada, esta semana e a próxima ----------------------------------
  FOR d IN -7..14 LOOP
    dia := current_date + d;
    CONTINUE WHEN extract(isodow FROM dia) IN (6, 7);  -- sem fim de semana
    FOR h IN 1..array_length(horas, 1) LOOP
      CONTINUE WHEN (h + d) % 3 = 0;  -- deixa horários livres
      i := 1 + abs(h * 7 + d * 5) % array_length(pac, 1);
      st := CASE
        WHEN d < 0 THEN (ARRAY['ATENDIDO','ATENDIDO','ATENDIDO','FALTOU','ATENDIDO'])[1 + abs(h + d) % 5]
        WHEN d = 0 AND horas[h] < localtime THEN 'ATENDIDO'
        WHEN d <= 3 THEN (ARRAY['CONFIRMADO','CONFIRMADO','AGENDADO','DESMARCADO'])[1 + abs(h + d) % 4]
        ELSE 'AGENDADO' END;
      INSERT INTO agendamentos (data, data_consulta, hora_inicio, duracao_minutos, duracao_min, paciente_id, paciente_nome,
                                procedimento, prestador, unidade, status, cor, categoria,
                                lembrete_enviado_em, lembrete_canal, confirmado_em, confirmado_por)
      SELECT dia, dia, horas[h], CASE WHEN h % 4 = 1 THEN 60 ELSE 30 END, CASE WHEN h % 4 = 1 THEN 60 ELSE 30 END,
             pac[i], p.nome, procs_ag[1 + (h + d) % 5],
             CASE WHEN h % 5 = 0 THEN 'Dra. Ana' WHEN h % 7 = 0 THEN 'Dr. Carlos' ELSE 'Dr. Hernani' END,
             'Clínica Principal', st, cores_ag[1 + (h + d) % 5], 'paciente',
             CASE WHEN d BETWEEN 0 AND 3 THEN now() - interval '20 hours' END,
             CASE WHEN d BETWEEN 0 AND 3 THEN (ARRAY['WHATSAPP','EMAIL'])[1 + h % 2] END,
             CASE WHEN st IN ('CONFIRMADO','DESMARCADO') THEN now() - interval '5 hours' END,
             CASE WHEN st IN ('CONFIRMADO','DESMARCADO') THEN 'paciente' END
      FROM pacientes p WHERE p.id = pac[i];
    END LOOP;
    -- Um compromisso por semana
    IF extract(isodow FROM dia) = 3 THEN
      INSERT INTO agendamentos (data, data_consulta, hora_inicio, duracao_minutos, duracao_min, paciente_nome, procedimento,
                                prestador, unidade, status, cor, categoria)
      VALUES (dia, dia, '12:00', 60, 60, 'Reunião de equipe', 'COMPROMISSO • Reunião', 'Dr. Hernani',
              'Clínica Principal', 'AGENDADO', '#cbd5e1', 'compromisso');
    END IF;
  END LOOP;

  -- Orçamentos ------------------------------------------------------------------------
  FOR i IN 1..10 LOOP
    INSERT INTO orcamentos (paciente_id, profissional_id, tipo, convenio_id, itens, subtotal, desconto, total, entrada,
                            parcelas, forma_pagamento, validade, status, enviado_em, aprovado_em, aprovado_pelo_paciente, criado_em)
    SELECT pac[i * 2], prof_hernani,
           CASE WHEN i % 4 = 0 THEN 'CONVENIO' ELSE 'PARTICULAR' END,
           CASE WHEN i % 4 = 0 THEN conv_amil END,
           coalesce(jsonb_agg(jsonb_build_object('registro_id', o.id, 'procedimento', o.procedimento,
                                                 'dente', o.numero_dente, 'face', o.face, 'valor', o.valor)), '[]'),
           coalesce(sum(o.valor), 0), CASE WHEN i % 3 = 0 THEN 100 ELSE 0 END,
           coalesce(sum(o.valor), 0) - CASE WHEN i % 3 = 0 THEN 100 ELSE 0 END,
           CASE WHEN i % 2 = 0 THEN 300 ELSE 0 END, 1 + i % 6, 'Cartão de crédito',
           current_date + 30 - i,
           (ARRAY['APROVADO','ENVIADO','RASCUNHO','APROVADO','RECUSADO'])[1 + i % 5],
           CASE WHEN i % 5 <> 2 THEN now() - ((i + 3) || ' days')::interval END,
           CASE WHEN i % 5 IN (0, 3) THEN now() - ((i + 1) || ' days')::interval END,
           i % 5 IN (0, 3),
           now() - ((i + 5) || ' days')::interval
    FROM odontograma_registros o
    WHERE o.paciente_id = pac[i * 2] AND o.status = 'PLANEJADO';
  END LOOP;

  -- Financeiro da clínica (receitas e despesas dos últimos 3 meses) -------------------
  FOR d IN 0..89 LOOP
    dia := current_date - d;
    CONTINUE WHEN extract(isodow FROM dia) IN (6, 7);
    i := 1 + d % array_length(pac, 1);
    INSERT INTO financeiro_lancamentos (paciente_id, tipo, categoria, descricao, valor, forma_pagamento, status, data_vencimento, criado_por)
    VALUES (pac[i], 'RECEITA', 'Tratamento Odontológico',
            (ARRAY['Restauração','Limpeza','Tratamento de canal','Clareamento','Consulta'])[1 + d % 5],
            (ARRAY[250, 220, 1400, 1200, 150])[1 + d % 5],
            (ARRAY['PIX','Cartão de crédito','Cartão de débito','Dinheiro'])[1 + d % 4],
            CASE WHEN d < 10 AND d % 3 = 0 THEN 'PENDENTE' ELSE 'PAGO' END, dia, 'demo@sorrigo.com.br');
  END LOOP;
  FOR d IN 0..2 LOOP
    dia := (date_trunc('month', current_date) - (d || ' months')::interval)::date;
    INSERT INTO financeiro_lancamentos (tipo, categoria, descricao, valor, forma_pagamento, status, data_vencimento, criado_por) VALUES
      ('DESPESA', 'Aluguel', 'Aluguel do consultório', 3200, 'PIX', 'PAGO', dia + 4, 'demo@sorrigo.com.br'),
      ('DESPESA', 'Materiais / Dental', 'Compra de materiais — Dental Exemplo', 1850, 'Boleto', CASE WHEN d = 0 THEN 'PENDENTE' ELSE 'PAGO' END, dia + 14, 'demo@sorrigo.com.br'),
      ('DESPESA', 'Laboratório', 'Laboratório de prótese (coroas)', 980, 'PIX', 'PAGO', dia + 19, 'demo@sorrigo.com.br'),
      ('DESPESA', 'Salários', 'Salário — auxiliar de saúde bucal', 2400, 'PIX', 'PAGO', dia + 5, 'demo@sorrigo.com.br');
  END LOOP;

  -- Pagamentos lançados na ficha dos pacientes ----------------------------------------
  INSERT INTO paciente_pagamentos (paciente_id, data_pagamento, valor, forma_pagamento, parcelas, observacao, criado_por)
  SELECT pac[n], current_date - (n * 2), (ARRAY[250, 470, 1400, 220])[1 + n % 4],
         (ARRAY['PIX','Cartão de crédito','Dinheiro'])[1 + n % 3], 1 + n % 3, 'Pagamento de procedimento realizado',
         'demo@sorrigo.com.br'
  FROM generate_series(1, 20) n;

  -- Exames (registros sem arquivo) --------------------------------------------------------
  INSERT INTO exames_idoc (paciente_id, titulo, tipo, dente_relacionado, data_exame)
  SELECT pac[n], (ARRAY['Radiografia panorâmica','Radiografia periapical','Tomografia'])[1 + n % 3],
         (ARRAY['PANORAMICA','PERIAPICAL','TOMOGRAFIA'])[1 + n % 3], CASE WHEN n % 3 = 1 THEN 46 END,
         current_date - n * 9
  FROM generate_series(1, 8) n;

  -- Estoque ---------------------------------------------------------------------------
  INSERT INTO estoque_itens (nome, categoria, unidade, quantidade, quantidade_minima, custo_unitario, fornecedor, validade) VALUES
    ('Resina composta A2', 'Dentística', 'seringa', 0, 4, 89.90, 'Dental Exemplo', current_date + 300),
    ('Anestésico lidocaína 2%', 'Anestesia', 'caixa', 0, 2, 145.00, 'Dental Exemplo', current_date + 180),
    ('Luvas de procedimento M', 'Descartáveis', 'caixa', 0, 5, 32.50, 'Distribuidora Fictícia', NULL),
    ('Sugador descartável', 'Descartáveis', 'pacote', 0, 3, 12.90, 'Distribuidora Fictícia', NULL),
    ('Ácido fosfórico 37%', 'Dentística', 'seringa', 0, 3, 18.00, 'Dental Exemplo', current_date + 25),
    ('Lima endodôntica K #15', 'Endodontia', 'caixa', 0, 2, 54.00, 'Endo Exemplo', NULL),
    ('Gel clareador 35%', 'Estética', 'kit', 0, 2, 210.00, 'Dental Exemplo', current_date + 90);
  -- As entradas/saídas atualizam a quantidade pelo gatilho do estoque.
  FOR item_id IN SELECT id FROM estoque_itens LOOP
    INSERT INTO estoque_movimentos (item_id, tipo, quantidade, motivo, criado_por)
    VALUES (item_id, 'ENTRADA', 10, 'Compra inicial', 'demo@sorrigo.com.br');
  END LOOP;
  INSERT INTO estoque_movimentos (item_id, tipo, quantidade, motivo, criado_por)
  SELECT e.id, 'SAIDA', CASE WHEN e.nome LIKE 'Anestésico%' THEN 9 WHEN e.nome LIKE 'Resina%' THEN 7 ELSE 3 END,
         'Uso em atendimentos', 'demo@sorrigo.com.br'
  FROM estoque_itens e;

  -- CRM: funil de vendas --------------------------------------------------------------
  SELECT array_agg(id ORDER BY ordem) INTO etapa FROM crm_etapas;
  IF etapa IS NOT NULL THEN
    INSERT INTO crm_negociacoes (etapa_id, nome, telefone, email, origem, campanha, procedimento_interesse,
                                 valor_estimado, responsavel_id, proxima_acao, proxima_acao_em, criado_por)
    VALUES
      (etapa[1], 'Larissa Prates Moura', '(11) 90000-2001', 'lead1@example.com', 'Instagram', 'Clareamento de verão', 'Clareamento Dental de Consultório (Laser/LED)', 1200, prof_hernani, 'Ligar para agendar avaliação', current_date + 1, 'demo@sorrigo.com.br'),
      (etapa[1], 'Marcos Vieira Salles', '(11) 90000-2002', 'lead2@example.com', 'Google', NULL, 'Implante Dentário Unitário', 3500, prof_hernani, 'Enviar mensagem no WhatsApp', current_date, 'demo@sorrigo.com.br'),
      (etapa[least(2, array_length(etapa, 1))], 'Priscila Andrade Nunes', '(11) 90000-2003', 'lead3@example.com', 'Indicação', NULL, 'Faceta Direta em Resina Composta', 2600, prof_hernani, 'Avaliação marcada', current_date + 3, 'demo@sorrigo.com.br'),
      (etapa[least(3, array_length(etapa, 1))], 'Renato Dias Furtado', '(11) 90000-2004', 'lead4@example.com', 'Site', NULL, 'Tratamento Endodôntico Multirradicular (3 ou mais Canais)', 1400, prof_carlos, 'Cobrar retorno do orçamento', current_date + 2, 'demo@sorrigo.com.br'),
      (etapa[least(3, array_length(etapa, 1))], 'Tainá Barreto Luz', '(11) 90000-2005', 'lead5@example.com', 'Instagram', 'Sorriso alinhado', 'Aparelho ortodôntico', 4800, prof_ana, 'Enviar orçamento', current_date + 4, 'demo@sorrigo.com.br');

    -- Fim do funil: orçamentos apresentados, em negociação e tratamentos fechados.
    INSERT INTO crm_negociacoes (etapa_id, nome, telefone, email, origem, procedimento_interesse,
                                 valor_estimado, responsavel_id, proxima_acao, proxima_acao_em, criado_por)
    SELECT e.id, v.nome, v.telefone, v.email, v.origem, v.proc, v.valor, prof_hernani, v.acao,
           current_date + v.dias, 'demo@sorrigo.com.br'
    FROM (VALUES
      ('Orçamento apresentado', 'Cláudia Meireles Porto', '(11) 90000-2006', 'lead6@example.com', 'Indicação', 'Coroa Total em Cerâmica', 2200, 'Cobrar resposta do orçamento', -2),
      ('Orçamento apresentado', 'Sérgio Amorim Tavares', '(11) 90000-2007', 'lead7@example.com', 'Google', 'Implante Dentário Unitário', 3500, 'Ligar para tirar dúvidas', 1),
      ('Em negociação', 'Helena Duarte Siqueira', '(11) 90000-2008', 'lead8@example.com', 'Instagram', 'Faceta Direta em Resina Composta', 3900, 'Enviar opção de parcelamento', 0),
      ('Fechado (ganho)', 'Murilo Freire Campos', '(11) 90000-2009', 'lead9@example.com', 'Site', 'Implante Dentário Unitário', 3500, NULL, NULL::int),
      ('Fechado (ganho)', 'Bianca Rocha Valente', '(11) 90000-2010', 'lead10@example.com', 'Indicação', 'Clareamento Dental de Consultório (Laser/LED)', 1200, NULL, NULL::int)
    ) AS v(etapa_nome, nome, telefone, email, origem, proc, valor, acao, dias)
    JOIN crm_etapas e ON e.nome = v.etapa_nome;

    -- Alguns perdidos, para a taxa de conversão ficar realista.
    INSERT INTO crm_negociacoes (etapa_id, nome, telefone, email, origem, procedimento_interesse,
                                 valor_estimado, responsavel_id, motivo_perda, criado_por)
    SELECT e.id, v.nome, v.telefone, v.email, v.origem, v.proc, v.valor, prof_hernani, v.motivo,
           'demo@sorrigo.com.br'
    FROM (VALUES
      ('Otávia Lemos Prado', '(11) 90000-2011', 'lead11@example.com', 'Google', 'Implante Dentário Unitário', 3500, 'Achou caro'),
      ('Caio Bentes Moraes', '(11) 90000-2012', 'lead12@example.com', 'Instagram', 'Clareamento Dental de Consultório (Laser/LED)', 1200, 'Não respondeu'),
      ('Lorena Paiva Rangel', '(11) 90000-2013', 'lead13@example.com', 'Site', 'Coroa Total em Cerâmica', 2200, 'Fechou em outra clínica')
    ) AS v(nome, telefone, email, origem, proc, valor, motivo)
    JOIN crm_etapas e ON e.tipo = 'PERDIDO';
  END IF;

  -- Retornos programados. Sete pacientes ficam sem consulta futura (aparecem em
  -- "precisa voltar"); dois já têm horário (seção "já com consulta").
  DELETE FROM agendamentos
   WHERE data >= current_date
     AND paciente_id IN (SELECT id FROM pacientes ORDER BY nome DESC LIMIT 7);
  WITH livres AS (
    SELECT id, nome, row_number() OVER (ORDER BY nome DESC) AS n
      FROM pacientes ORDER BY nome DESC LIMIT 7
  ), marcados AS (
    SELECT p.id, p.nome, 100 + row_number() OVER (ORDER BY p.nome) AS n
      FROM pacientes p
     WHERE EXISTS (SELECT 1 FROM agendamentos a WHERE a.paciente_id = p.id AND a.data >= current_date)
  ), todos AS (SELECT * FROM livres UNION ALL SELECT * FROM marcados)
  INSERT INTO retornos (paciente_id, paciente_nome, previsto_para, motivo, prestador, status, contatado_em)
  SELECT t.id, t.nome, current_date + r.dias, r.motivo, r.prestador, r.status,
         CASE WHEN r.contatado THEN now() - interval '2 days' END
    FROM (VALUES
      (1, -40, 'Profilaxia semestral', 'Dr. Hernani', 'PENDENTE', false),
      (2, -21, 'Revisão de restaurações', 'Dr. Hernani', 'PENDENTE', true),
      (3, -7,  'Controle pós-canal', 'Dr. Carlos', 'PENDENTE', false),
      (4, 2,   'Manutenção ortodôntica', 'Dra. Ana', 'PENDENTE', false),
      (5, 5,   'Profilaxia semestral', 'Dr. Hernani', 'PENDENTE', false),
      (6, 20,  'Revisão de implante', 'Dr. Hernani', 'PENDENTE', false),
      (7, 45,  'Manutenção ortodôntica', 'Dra. Ana', 'PENDENTE', false),
      (101, 3, 'Profilaxia semestral', 'Dr. Hernani', 'PENDENTE', false),
      (102, -3, 'Revisão anual', 'Dr. Hernani', 'PENDENTE', true)
    ) AS r(n, dias, motivo, prestador, status, contatado)
    JOIN todos t ON t.n = r.n;

  -- Trabalhos de prótese em cada etapa do laboratório.
  INSERT INTO trabalhos_protese (paciente_id, tipo, dentes, cor, laboratorio, status, enviado_em, previsto_para, instalado_em, custo, observacoes)
  VALUES
    (pac[2],  'Coroa de porcelana (metalocerâmica)', '11', 'A2', 'Laboratório Sorriso Fictício', 'A_ENVIAR', NULL, NULL, NULL, 450, 'Moldagem feita; enviar na segunda.'),
    (pac[5],  'Coroa de zircônia', '36', 'A3', 'Laboratório Sorriso Fictício', 'NO_LABORATORIO', current_date - 6, current_date + 4, NULL, 620, NULL),
    (pac[8],  'Prótese total superior', 'Arcada superior', 'A3.5', 'Prótese Dental Exemplo', 'NO_LABORATORIO', current_date - 12, current_date - 1, NULL, 900, 'Prova de dentes marcada.'),
    (pac[11], 'Faceta de porcelana', '12, 11, 21, 22', 'BL2', 'Laboratório Sorriso Fictício', 'RECEBIDO', current_date - 15, current_date - 3, NULL, 2400, 'Conferir cor antes de cimentar.'),
    (pac[3],  'Placa miorrelaxante', 'Arcada superior', NULL, 'Prótese Dental Exemplo', 'INSTALADO', current_date - 30, current_date - 20, current_date - 18, 280, NULL),
    (pac[9],  'Coroa sobre implante', '46', 'A2', 'Laboratório Sorriso Fictício', 'INSTALADO', current_date - 45, current_date - 30, current_date - 28, 850, NULL);
END $$;

REVOKE EXECUTE ON FUNCTION public.demo_popular() FROM PUBLIC, anon, authenticated;

SELECT public.demo_popular();

COMMIT;

-- Opcional: restaurar a demo todo dia às 3h (Brasília). Ative a extensão pg_cron
-- em Database → Extensions e rode, separado:
--   SELECT cron.schedule('restaurar-demo', '0 6 * * *', 'SELECT public.demo_popular()');
