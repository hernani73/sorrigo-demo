-- Cadastro de fornecedores (aditiva e idempotente).
-- A tabela public.fornecedores já existia, só com o que a importação do Easy Dental trazia
-- (nome, razão social, segmento). Aqui entram os dados de contato e os vínculos com o estoque
-- e com as despesas.

BEGIN;

ALTER TABLE public.fornecedores
  ADD COLUMN IF NOT EXISTS documento text,           -- CNPJ ou CPF, só dígitos
  ADD COLUMN IF NOT EXISTS telefone text,
  ADD COLUMN IF NOT EXISTS whatsapp text,
  ADD COLUMN IF NOT EXISTS email text,
  ADD COLUMN IF NOT EXISTS contato text,             -- pessoa de contato / representante
  ADD COLUMN IF NOT EXISTS endereco text,
  ADD COLUMN IF NOT EXISTS cidade text,
  ADD COLUMN IF NOT EXISTS uf text,
  ADD COLUMN IF NOT EXISTS prazo_pagamento text,     -- ex.: "28 dias", "à vista"
  ADD COLUMN IF NOT EXISTS observacoes text,
  ADD COLUMN IF NOT EXISTS atualizado_em timestamptz NOT NULL DEFAULT now();

-- Um mesmo CNPJ/CPF não se repete dentro da clínica.
CREATE UNIQUE INDEX IF NOT EXISTS fornecedores_clinica_documento
  ON public.fornecedores (clinica_id, documento) WHERE documento IS NOT NULL;
CREATE INDEX IF NOT EXISTS fornecedores_clinica_nome
  ON public.fornecedores (clinica_id, lower(nome));

-- Mesmo padrão das demais tabelas: só membros da clínica.
ALTER TABLE public.fornecedores ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.fornecedores FROM anon;
DROP POLICY IF EXISTS "Somente equipe" ON public.fornecedores;
CREATE POLICY "Somente equipe" ON public.fornecedores
  FOR ALL TO authenticated
  USING (public.is_membro(auth.uid(), clinica_id))
  WITH CHECK (public.is_membro(auth.uid(), clinica_id));

-- clinica_id é preenchido sozinho no insert (mesmo gatilho das outras tabelas).
DROP TRIGGER IF EXISTS set_clinica_id ON public.fornecedores;
CREATE TRIGGER set_clinica_id BEFORE INSERT ON public.fornecedores
  FOR EACH ROW EXECUTE FUNCTION public.preencher_clinica_id();

-- Vínculos. Se o fornecedor for apagado, o item/despesa continua existindo, sem vínculo.
ALTER TABLE public.estoque_itens
  ADD COLUMN IF NOT EXISTS fornecedor_id uuid REFERENCES public.fornecedores(id) ON DELETE SET NULL;
ALTER TABLE public.financeiro_lancamentos
  ADD COLUMN IF NOT EXISTS fornecedor_id uuid REFERENCES public.fornecedores(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS estoque_itens_fornecedor ON public.estoque_itens (fornecedor_id);
CREATE INDEX IF NOT EXISTS financeiro_lancamentos_fornecedor ON public.financeiro_lancamentos (fornecedor_id);

-- Converte os fornecedores que já estavam digitados como texto no estoque (de qualquer clínica):
-- cria o cadastro (sem duplicar por nome) e liga os itens.
INSERT INTO public.fornecedores (clinica_id, nome)
SELECT DISTINCT ON (e.clinica_id, lower(trim(e.fornecedor))) e.clinica_id, trim(e.fornecedor)
  FROM public.estoque_itens e
 WHERE coalesce(trim(e.fornecedor), '') <> ''
   AND e.fornecedor_id IS NULL
   AND NOT EXISTS (
     SELECT 1 FROM public.fornecedores f
      WHERE f.clinica_id = e.clinica_id AND lower(trim(f.nome)) = lower(trim(e.fornecedor)));

UPDATE public.estoque_itens e
   SET fornecedor_id = f.id
  FROM public.fornecedores f
 WHERE e.fornecedor_id IS NULL
   AND coalesce(trim(e.fornecedor), '') <> ''
   AND f.clinica_id = e.clinica_id
   AND lower(trim(f.nome)) = lower(trim(e.fornecedor));

NOTIFY pgrst, 'reload schema';

COMMIT;
