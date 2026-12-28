-- Integração com o Gemini (assistente clínico, recepção e extração de avaliação).
-- ia_usos guarda QUEM usou a IA, QUANDO, QUAL função e QUANTOS tokens. NUNCA guarda o texto
-- enviado ou recebido (LGPD: o conteúdo clínico não é copiado para cá).
--
-- Aditiva: nada existente muda. Rodar UMA vez no SQL Editor.
-- Só as rotas do servidor (service_role) gravam; o admin da clínica pode consultar o uso da própria clínica.

BEGIN;

CREATE TABLE IF NOT EXISTS public.ia_usos (
  id bigserial PRIMARY KEY,
  clinica_id uuid NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
  usuario_id uuid NOT NULL,
  funcao text NOT NULL CHECK (funcao IN (
    'clinico_resumo_anamnese', 'clinico_alertas', 'clinico_evolucao',
    'recepcao_mensagem', 'recepcao_orcamento', 'extracao_avaliacao'
  )),
  modelo text,
  tokens_entrada integer NOT NULL DEFAULT 0,
  tokens_saida integer NOT NULL DEFAULT 0,
  tentativas smallint NOT NULL DEFAULT 1,
  duracao_ms integer NOT NULL DEFAULT 0,
  -- 'ok' ou o código do erro (limite, timeout, indisponivel, bloqueado, resposta_invalida...).
  status text NOT NULL DEFAULT 'ok',
  criado_em timestamptz NOT NULL DEFAULT now()
);

-- Limite por minuto (consulta por usuário) e relatório por clínica.
CREATE INDEX IF NOT EXISTS ia_usos_usuario_recente ON public.ia_usos (usuario_id, criado_em DESC);
CREATE INDEX IF NOT EXISTS ia_usos_clinica_recente ON public.ia_usos (clinica_id, criado_em DESC);

ALTER TABLE public.ia_usos ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS ia_usos_admin_le ON public.ia_usos;
CREATE POLICY ia_usos_admin_le ON public.ia_usos
  FOR SELECT TO authenticated
  USING (public.e_admin_da_clinica(auth.uid(), clinica_id));

-- Sem política de INSERT/UPDATE/DELETE: só o service_role (rotas /api/ia/*) grava.
REVOKE ALL ON public.ia_usos FROM PUBLIC, anon;
GRANT SELECT ON public.ia_usos TO authenticated;
GRANT ALL ON public.ia_usos TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.ia_usos_id_seq TO service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
