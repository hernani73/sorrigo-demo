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
