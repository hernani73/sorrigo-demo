-- EMERGÊNCIA: alguém da clínica não consegue entrar por causa do segundo fator
-- (perdeu o celular, o aplicativo autenticador não funciona).
-- Desliga a exigência só daquela clínica. Os papéis e o registro de acessos continuam valendo.
-- Troque 'hgsodonto' pelo slug da clínica (lista: SELECT slug FROM public.clinicas;).

UPDATE public.clinicas SET exige_dois_fatores = false WHERE slug = 'hgsodonto';

-- Para religar depois que a pessoa cadastrar o autenticador de novo:
-- UPDATE public.clinicas SET exige_dois_fatores = true WHERE slug = 'hgsodonto';

-- Para quem perdeu o celular, outra saída sem desligar a clínica inteira: no painel do Supabase,
-- Authentication → Users → a pessoa → apagar o fator (MFA); no próximo login ela cadastra de novo.
