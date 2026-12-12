-- SorriGo, migração para São Paulo: só números, nenhum dado de paciente.
-- Usado pelo workflow migrar-para-sp.yml no banco antigo e no novo, para comparar.
\pset footer off

SELECT pg_size_pretty(pg_database_size(current_database())) AS tamanho_banco;

SELECT 'auth.users' AS tabela, count(*) AS linhas FROM auth.users
UNION ALL SELECT 'auth.identities', count(*) FROM auth.identities
UNION ALL SELECT 'auth.mfa_factors', count(*) FROM auth.mfa_factors
UNION ALL SELECT 'storage.buckets', count(*) FROM storage.buckets
UNION ALL SELECT 'storage.objects', count(*) FROM storage.objects;

SELECT id AS bucket, public AS publico FROM storage.buckets ORDER BY id;

SELECT bucket_id AS bucket, count(*) AS arquivos FROM storage.objects GROUP BY bucket_id ORDER BY bucket_id;

-- Contagem exata de cada tabela do esquema public.
SELECT c.relname AS tabela,
       (xpath('/row/n/text()',
              query_to_xml(format('SELECT count(*) AS n FROM public.%I', c.relname), false, true, '')))[1]::text::bigint AS linhas
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p')
ORDER BY c.relname;

SELECT count(*) AS politicas_storage FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects';
SELECT tgname AS gatilho_em_auth_users FROM pg_trigger WHERE tgrelid = 'auth.users'::regclass AND NOT tgisinternal ORDER BY tgname;
SELECT extname AS extensao FROM pg_extension ORDER BY extname;
