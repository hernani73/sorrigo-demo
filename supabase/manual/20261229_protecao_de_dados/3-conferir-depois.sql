-- PASSO 3 (logo depois da migração). Só lê; não muda nada.

-- a) Segundo fator exigido em cada clínica (padrão: sim).
SELECT slug, status, exige_dois_fatores FROM public.clinicas ORDER BY slug;

-- b) Papéis: ninguém deve ter ficado como "equipe"; quem era "equipe" virou "dentista".
SELECT papel, ativo, count(*) FROM public.clinica_usuarios GROUP BY papel, ativo ORDER BY papel, ativo;
SELECT
  (SELECT count(*) FROM copia_20261229.clinica_usuarios) AS membros_antes,
  (SELECT count(*) FROM public.clinica_usuarios)          AS membros_depois;

-- c) Funções novas e regras de acesso.
SELECT proname FROM pg_proc
WHERE pronamespace = 'public'::regnamespace
  AND proname IN ('sessao_cumpre_dois_fatores', 'usuario_exige_dois_fatores', 'pode_ver_clinico',
                  'e_admin_da_clinica', 'pode_usar_arquivo', 'registrar_acesso_prontuario')
ORDER BY proname;  -- devem aparecer as 6

SELECT schemaname, tablename, policyname, cmd FROM pg_policies
WHERE (schemaname = 'public' AND tablename IN (
        'anamneses', 'exames_idoc', 'exames_idoc_backup_fase1', 'pacientes_excluidos',
        'prontuario_historico', 'prescricoes_memed', 'odontograma_registros', 'acessos_prontuario'))
   OR (schemaname = 'storage' AND tablename = 'objects')
ORDER BY schemaname, tablename, policyname;

-- d) Registro de acessos criado (começa vazio).
SELECT count(*) AS acessos_registrados FROM public.acessos_prontuario;
