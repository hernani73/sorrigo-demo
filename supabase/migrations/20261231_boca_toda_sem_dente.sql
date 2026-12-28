-- Procedimentos de boca toda (profilaxia, flúor, clareamento caseiro e de consultório,
-- condição da boca toda, receituário e anotações de agenda) não pertencem a um dente:
-- a coluna passa a aceitar vazio e os registros já lançados deixam de apontar para o dente 11.
--
-- Rodar no SQL Editor ANTES de publicar o código novo. Idempotente.

BEGIN;

ALTER TABLE public.odontograma_registros ALTER COLUMN numero_dente DROP NOT NULL;

UPDATE public.odontograma_registros
SET numero_dente = NULL
WHERE numero_dente = 11
  AND (
    procedimento ~* '(profilaxia|aplicação tópica de flúor|clareamento (dental )?(de consultório|caseiro)|condição da boca toda)'
    OR procedimento ~* '^\s*receitado:'
    OR procedimento ~* '\y(desmarcou|desmarcad[oa]|remarcou|remarcad[oa]|faltou|n[aã]o compareceu)\y'
  );

NOTIFY pgrst, 'reload schema';

COMMIT;
