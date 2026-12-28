-- API externa v1 (agentes de IA, n8n, Make): chaves por clínica, limite de uso,
-- auditoria de acessos, webhooks de agendamento com assinatura HMAC, horários de
-- atendimento por profissional e reserva de horário sem conflito.
--
-- Aditiva: nada existente muda de comportamento. Rodar UMA vez no SQL Editor.
-- As tabelas de chaves, uso, acessos e webhooks não têm política para usuários
-- logados: só as rotas do servidor (service_role) leem e gravam nelas.

BEGIN;

CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

-- 1) Chaves de API ------------------------------------------------------------------
-- Guarda só o SHA-256 da chave; a chave inteira aparece uma única vez, ao criar.
CREATE TABLE IF NOT EXISTS public.api_chaves (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  clinica_id uuid NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
  nome text NOT NULL CHECK (length(trim(nome)) BETWEEN 1 AND 80),
  prefixo text NOT NULL,
  hash text NOT NULL UNIQUE,
  criado_por uuid,
  criado_em timestamptz NOT NULL DEFAULT now(),
  ultimo_uso_em timestamptz,
  revogada_em timestamptz
);
CREATE INDEX IF NOT EXISTS api_chaves_clinica ON public.api_chaves (clinica_id);

-- 2) Limite de requisições (janela de 1 minuto por chave) -----------------------------
CREATE TABLE IF NOT EXISTS public.api_uso (
  chave_id uuid NOT NULL REFERENCES public.api_chaves(id) ON DELETE CASCADE,
  janela timestamptz NOT NULL,
  contagem integer NOT NULL DEFAULT 0,
  PRIMARY KEY (chave_id, janela)
);

-- Soma 1 na janela do minuto atual e devolve o total (atômico).
CREATE OR REPLACE FUNCTION public.api_registrar_uso(_chave_id uuid)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _total integer;
BEGIN
  INSERT INTO public.api_uso (chave_id, janela, contagem)
  VALUES (_chave_id, date_trunc('minute', now()), 1)
  ON CONFLICT (chave_id, janela) DO UPDATE SET contagem = public.api_uso.contagem + 1
  RETURNING contagem INTO _total;
  -- Limpeza ocasional das janelas antigas.
  IF random() < 0.02 THEN
    DELETE FROM public.api_uso WHERE janela < now() - interval '1 day';
  END IF;
  UPDATE public.api_chaves SET ultimo_uso_em = now()
   WHERE id = _chave_id AND (ultimo_uso_em IS NULL OR ultimo_uso_em < now() - interval '1 minute');
  RETURN _total;
END $$;

-- 3) Auditoria (LGPD): quem consultou ou alterou o quê pela API ----------------------
CREATE TABLE IF NOT EXISTS public.api_acessos (
  id bigserial PRIMARY KEY,
  clinica_id uuid NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
  chave_id uuid REFERENCES public.api_chaves(id) ON DELETE SET NULL,
  metodo text NOT NULL,
  rota text NOT NULL,
  status integer NOT NULL,
  paciente_id uuid,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS api_acessos_clinica ON public.api_acessos (clinica_id, criado_em DESC);

-- 4) Webhooks ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.webhooks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  clinica_id uuid NOT NULL UNIQUE REFERENCES public.clinicas(id) ON DELETE CASCADE,
  url text NOT NULL CHECK (url ~ '^https://[^\s]+$' AND length(url) <= 500),
  segredo text NOT NULL,
  eventos text[] NOT NULL DEFAULT ARRAY['appointment.created', 'appointment.updated', 'appointment.canceled'],
  ativo boolean NOT NULL DEFAULT true,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.webhook_entregas (
  id bigserial PRIMARY KEY,
  clinica_id uuid NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
  evento text NOT NULL,
  agendamento_id uuid,
  request_id bigint,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS webhook_entregas_clinica ON public.webhook_entregas (clinica_id, criado_em DESC);

-- 5) Horários de atendimento por profissional ---------------------------------------
-- Vários intervalos por dia (ex.: 08:00–12:00 e 13:30–18:00). Sem nenhum horário
-- cadastrado, vale a grade padrão da agenda (08:00–19:30).
CREATE TABLE IF NOT EXISTS public.profissional_horarios (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  clinica_id uuid REFERENCES public.clinicas(id) ON DELETE CASCADE,
  profissional_id uuid NOT NULL REFERENCES public.profissionais(id) ON DELETE CASCADE,
  dia_semana smallint NOT NULL CHECK (dia_semana BETWEEN 0 AND 6), -- 0 = domingo
  inicio time NOT NULL,
  fim time NOT NULL,
  criado_em timestamptz NOT NULL DEFAULT now(),
  CHECK (fim > inicio)
);
CREATE INDEX IF NOT EXISTS profissional_horarios_prof ON public.profissional_horarios (profissional_id, dia_semana);

DROP TRIGGER IF EXISTS set_clinica_id ON public.profissional_horarios;
CREATE TRIGGER set_clinica_id
  BEFORE INSERT ON public.profissional_horarios
  FOR EACH ROW EXECUTE FUNCTION public.preencher_clinica_id();

ALTER TABLE public.profissional_horarios ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Somente equipe" ON public.profissional_horarios;
CREATE POLICY "Somente equipe" ON public.profissional_horarios FOR ALL TO authenticated
  USING (public.is_membro(auth.uid(), clinica_id))
  WITH CHECK (public.is_membro(auth.uid(), clinica_id));
GRANT SELECT, INSERT, UPDATE, DELETE ON public.profissional_horarios TO authenticated;

-- 6) Agendamentos: origem e ligação da remarcação ------------------------------------
ALTER TABLE public.agendamentos
  ADD COLUMN IF NOT EXISTS origem text,
  ADD COLUMN IF NOT EXISTS remarcado_de uuid REFERENCES public.agendamentos(id) ON DELETE SET NULL;

-- Conflito: o profissional já tem consulta que se sobrepõe ao intervalo (desmarcadas não contam).
CREATE OR REPLACE FUNCTION public.api_tem_conflito(
  _clinica_id uuid, _prestador text, _data date, _inicio time, _duracao integer, _ignorar uuid
) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.agendamentos a
     WHERE a.clinica_id = _clinica_id
       AND a.data = _data
       AND a.prestador = _prestador
       AND coalesce(a.status, 'AGENDADO') <> 'DESMARCADO'
       AND (_ignorar IS NULL OR a.id <> _ignorar)
       AND a.hora_inicio < (_inicio + make_interval(mins => _duracao))::time
       AND (a.hora_inicio + make_interval(mins => coalesce(a.duracao_min, a.duracao_minutos, 30)))::time > _inicio
  )
$$;

-- Reserva o horário sem corrida: trava o dia do profissional, confere e grava.
-- Devolve o id criado, ou NULL se o horário foi ocupado.
CREATE OR REPLACE FUNCTION public.api_reservar_horario(_clinica_id uuid, _dados jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _prestador text := _dados->>'prestador';
  _data date := (_dados->>'data')::date;
  _inicio time := (_dados->>'hora_inicio')::time;
  _duracao integer := coalesce((_dados->>'duracao_min')::integer, 30);
  _id uuid;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext(_clinica_id::text || '|' || _prestador || '|' || _data::text));
  IF public.api_tem_conflito(_clinica_id, _prestador, _data, _inicio, _duracao, NULL) THEN
    RETURN NULL;
  END IF;
  INSERT INTO public.agendamentos (
    clinica_id, paciente_id, paciente_nome, fone_1, data, data_consulta, hora_inicio,
    duracao_min, duracao_minutos, procedimento, prestador, dentista, cor, unidade, observacoes,
    status, categoria, origem, remarcado_de
  ) VALUES (
    _clinica_id, (_dados->>'paciente_id')::uuid, _dados->>'paciente_nome', _dados->>'fone_1',
    _data, _data, _inicio, _duracao, _duracao, _dados->>'procedimento', _prestador, _prestador,
    coalesce(_dados->>'cor', '#facc15'), coalesce(_dados->>'unidade', 'Clínica Principal'),
    _dados->>'observacoes', 'AGENDADO', 'paciente', 'api', (_dados->>'remarcado_de')::uuid
  ) RETURNING id INTO _id;
  RETURN _id;
END $$;

-- Remarcar: no mesmo passo, cria a consulta nova (ligada à antiga) e desmarca a antiga.
-- Devolve o id novo, ou NULL se o novo horário estiver ocupado.
CREATE OR REPLACE FUNCTION public.api_remarcar(_clinica_id uuid, _agendamento_id uuid, _dados jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _antigo public.agendamentos;
  _novo uuid;
BEGIN
  SELECT * INTO _antigo FROM public.agendamentos
   WHERE id = _agendamento_id AND clinica_id = _clinica_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'agendamento não encontrado' USING ERRCODE = 'P0002';
  END IF;
  _novo := public.api_reservar_horario(_clinica_id, jsonb_build_object(
    'paciente_id', _antigo.paciente_id,
    'paciente_nome', _antigo.paciente_nome,
    'fone_1', _antigo.fone_1,
    'data', _dados->>'data',
    'hora_inicio', _dados->>'hora_inicio',
    'duracao_min', coalesce(_dados->>'duracao_min', coalesce(_antigo.duracao_min, 30)::text),
    'procedimento', _antigo.procedimento,
    'prestador', coalesce(_dados->>'prestador', _antigo.prestador),
    'cor', _antigo.cor,
    'unidade', _antigo.unidade,
    'observacoes', coalesce(_dados->>'observacoes', _antigo.observacoes),
    'remarcado_de', _antigo.id
  ));
  IF _novo IS NULL THEN
    RETURN NULL;
  END IF;
  UPDATE public.agendamentos
     SET status = 'DESMARCADO',
         motivo = left(coalesce(nullif(_dados->>'motivo', ''), 'Remarcado'), 500)
   WHERE id = _antigo.id;
  RETURN _novo;
END $$;

-- 7) Envio dos webhooks (pg_net), com assinatura HMAC-SHA256 -------------------------
-- Cabeçalhos: X-Sorrigo-Event, X-Sorrigo-Timestamp e X-Sorrigo-Signature
-- ("sha256=" + HMAC do texto "<timestamp>.<corpo>" com o segredo da clínica).
CREATE OR REPLACE FUNCTION public.api_status_em_ingles(_status text)
RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE coalesce(_status, 'AGENDADO')
    WHEN 'AGENDADO' THEN 'scheduled'
    WHEN 'CONFIRMADO' THEN 'confirmed'
    WHEN 'ATENDIDO' THEN 'completed'
    WHEN 'FALTOU' THEN 'no_show'
    WHEN 'DESMARCADO' THEN 'canceled'
    ELSE lower(_status)
  END
$$;

CREATE OR REPLACE FUNCTION public.api_enviar_webhook(_clinica_id uuid, _evento text, _dados jsonb, _agendamento_id uuid)
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE
  _w public.webhooks;
  _corpo jsonb;
  _ts text := floor(extract(epoch FROM now()))::bigint::text;
  _assinatura text;
  _req bigint;
BEGIN
  SELECT * INTO _w FROM public.webhooks
   WHERE clinica_id = _clinica_id AND ativo AND (_evento = 'ping' OR _evento = ANY (eventos));
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  _corpo := jsonb_build_object(
    'id', gen_random_uuid(),
    'event', _evento,
    'created_at', to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
    'data', _dados
  );
  _assinatura := encode(extensions.hmac(_ts || '.' || _corpo::text, _w.segredo, 'sha256'), 'hex');
  SELECT net.http_post(
    url := _w.url,
    body := _corpo,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'User-Agent', 'SorriGo-Webhooks/1',
      'X-Sorrigo-Event', _evento,
      'X-Sorrigo-Timestamp', _ts,
      'X-Sorrigo-Signature', 'sha256=' || _assinatura
    ),
    timeout_milliseconds := 5000
  ) INTO _req;
  INSERT INTO public.webhook_entregas (clinica_id, evento, agendamento_id, request_id)
  VALUES (_clinica_id, _evento, _agendamento_id, _req);
  RETURN _req;
END $$;

CREATE OR REPLACE FUNCTION public.api_webhook_agendamento()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _evento text;
  _prof uuid;
BEGIN
  IF NEW.clinica_id IS NULL THEN
    RETURN NEW;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.webhooks WHERE clinica_id = NEW.clinica_id AND ativo) THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    _evento := 'appointment.created';
  ELSIF coalesce(NEW.status, '') = 'DESMARCADO' AND coalesce(OLD.status, '') <> 'DESMARCADO' THEN
    _evento := 'appointment.canceled';
  ELSIF (NEW.data, NEW.hora_inicio, NEW.duracao_min, NEW.status, NEW.prestador, NEW.procedimento,
         NEW.paciente_id, NEW.unidade, NEW.observacoes)
        IS DISTINCT FROM
        (OLD.data, OLD.hora_inicio, OLD.duracao_min, OLD.status, OLD.prestador, OLD.procedimento,
         OLD.paciente_id, OLD.unidade, OLD.observacoes) THEN
    _evento := 'appointment.updated';
  ELSE
    RETURN NEW;
  END IF;

  BEGIN
    SELECT id INTO _prof FROM public.profissionais
     WHERE clinica_id = NEW.clinica_id AND nome = NEW.prestador LIMIT 1;
    PERFORM public.api_enviar_webhook(NEW.clinica_id, _evento, jsonb_build_object(
      'id', NEW.id,
      'patient_id', NEW.paciente_id,
      'patient_name', NEW.paciente_nome,
      'professional_id', _prof,
      'professional_name', NEW.prestador,
      'date', NEW.data,
      'start_time', to_char(NEW.hora_inicio, 'HH24:MI'),
      'duration_minutes', coalesce(NEW.duracao_min, NEW.duracao_minutos, 30),
      'status', public.api_status_em_ingles(NEW.status),
      'procedure', NEW.procedimento,
      'unit', NEW.unidade,
      'rescheduled_from', NEW.remarcado_de,
      'source', coalesce(NEW.origem, 'web')
    ), NEW.id);
  EXCEPTION WHEN OTHERS THEN
    -- O aviso nunca pode impedir a agenda de salvar.
    RAISE WARNING 'webhook do agendamento % não enviado: %', NEW.id, SQLERRM;
  END;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS api_webhook_agendamento ON public.agendamentos;
CREATE TRIGGER api_webhook_agendamento
  AFTER INSERT OR UPDATE ON public.agendamentos
  FOR EACH ROW EXECUTE FUNCTION public.api_webhook_agendamento();

-- Últimas entregas com o código de resposta (para a tela de Integrações).
CREATE OR REPLACE FUNCTION public.api_entregas_recentes(_clinica_id uuid)
RETURNS TABLE (evento text, agendamento_id uuid, criado_em timestamptz, status_http integer, erro text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT e.evento, e.agendamento_id, e.criado_em, r.status_code, r.error_msg
    FROM public.webhook_entregas e
    LEFT JOIN net._http_response r ON r.id = e.request_id
   WHERE e.clinica_id = _clinica_id
   ORDER BY e.criado_em DESC
   LIMIT 20
$$;

-- 8) Acesso: tudo isto é só do servidor (service_role) ---------------------------------
ALTER TABLE public.api_chaves ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.api_uso ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.api_acessos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.webhooks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.webhook_entregas ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.api_chaves, public.api_uso, public.api_acessos, public.webhooks, public.webhook_entregas
  FROM PUBLIC, anon, authenticated;

REVOKE EXECUTE ON FUNCTION public.api_registrar_uso(uuid) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.api_tem_conflito(uuid, text, date, time, integer, uuid) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.api_reservar_horario(uuid, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.api_remarcar(uuid, uuid, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.api_enviar_webhook(uuid, text, jsonb, uuid) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.api_entregas_recentes(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.api_registrar_uso(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.api_tem_conflito(uuid, text, date, time, integer, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.api_reservar_horario(uuid, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.api_remarcar(uuid, uuid, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.api_enviar_webhook(uuid, text, jsonb, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.api_entregas_recentes(uuid) TO service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
