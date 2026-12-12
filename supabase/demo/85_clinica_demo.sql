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
