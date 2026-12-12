-- SorriGo, migração para São Paulo. Roda no banco ANTIGO e gera (como texto) o SQL que
-- recria no banco NOVO o que o dump não leva: as regras de acesso de storage.objects e os
-- gatilhos em auth.users. Lê as definições que estão em produção, sem copiar de migrações.
\pset tuples_only on
\pset format unaligned
\pset footer off

SELECT 'BEGIN;';

SELECT format('DROP POLICY IF EXISTS %I ON storage.objects;', policyname)
FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects'
ORDER BY policyname;

SELECT format('CREATE POLICY %I ON storage.objects AS %s FOR %s TO %s%s%s;',
              policyname, permissive, cmd,
              (SELECT string_agg(quote_ident(r), ', ') FROM unnest(roles) AS r),
              coalesce(' USING (' || qual || ')', ''),
              coalesce(' WITH CHECK (' || with_check || ')', ''))
FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects'
ORDER BY policyname;

SELECT format('DROP TRIGGER IF EXISTS %I ON auth.users;', tgname) || E'\n' || pg_get_triggerdef(oid) || ';'
FROM pg_trigger WHERE tgrelid = 'auth.users'::regclass AND NOT tgisinternal
ORDER BY tgname;

SELECT 'COMMIT;';
SELECT 'NOTIFY pgrst, ''reload schema'';';
