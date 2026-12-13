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
