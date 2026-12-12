-- Integração Memed (prescrição digital): dados do prescritor exigidos no cadastro dele na Memed.
-- O token do prescritor devolvido pela Memed fica guardado (só a equipe lê, como o resto da tabela).
ALTER TABLE public.profissionais ADD COLUMN IF NOT EXISTS cpf text;
ALTER TABLE public.profissionais ADD COLUMN IF NOT EXISTS data_nascimento date;
ALTER TABLE public.profissionais ADD COLUMN IF NOT EXISTS cidade text;
ALTER TABLE public.profissionais ADD COLUMN IF NOT EXISTS uf text;
ALTER TABLE public.profissionais ADD COLUMN IF NOT EXISTS memed_token text;
NOTIFY pgrst, 'reload schema';
