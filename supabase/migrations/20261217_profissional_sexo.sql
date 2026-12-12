-- Sexo do profissional: define o tratamento "Dr." ou "Dra." nos documentos.
ALTER TABLE public.profissionais ADD COLUMN IF NOT EXISTS sexo text CHECK (sexo IN ('Feminino', 'Masculino'));
