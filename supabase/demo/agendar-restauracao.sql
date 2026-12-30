-- Rode UMA vez no SQL Editor do projeto Supabase da DEMONSTRAÇÃO.
-- NUNCA rode no banco de uma clínica real: demo_popular() apaga e recria todos os dados.
-- Atualiza a demo agora e agenda a restauração diária à 0h05 de Brasília (3h05 UTC),
-- para a agenda, o CRM e o financeiro ficarem sempre com datas do dia.
CREATE EXTENSION IF NOT EXISTS pg_cron;

SELECT public.demo_popular();

-- Com o mesmo nome, o agendamento anterior é substituído.
SELECT cron.schedule('restaurar-demo', '5 3 * * *', 'SELECT public.demo_popular()');
