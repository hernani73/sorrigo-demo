-- Índices para as consultas mais frequentes do sistema.
--
-- O Postgres não cria índice sozinho em chave estrangeira nem em colunas de data. Hoje só
-- existe índice em clinica_id (migração fase1); as telas filtram também por paciente e por
-- data (ficha do paciente, agenda, financeiro, painel), o que obriga a varrer a tabela da
-- clínica inteira. Todos os comandos são idempotentes e ignoram tabela ou coluna ausente.
-- Pode rodar mais de uma vez. As tabelas são pequenas, então a criação é rápida.

DO $$
DECLARE
  item record;
  existe boolean;
BEGIN
  FOR item IN
    SELECT * FROM (VALUES
      ('agendamentos',          'agendamentos_clinica_data_idx',        ARRAY['clinica_id', 'data']),
      ('agendamentos',          'agendamentos_paciente_idx',            ARRAY['paciente_id']),
      ('odontograma_registros', 'odontograma_registros_paciente_idx',   ARRAY['paciente_id']),
      ('paciente_pagamentos',   'paciente_pagamentos_paciente_data_idx', ARRAY['paciente_id', 'data_pagamento']),
      ('paciente_pagamentos',   'paciente_pagamentos_clinica_data_idx', ARRAY['clinica_id', 'data_pagamento']),
      ('financeiro_lancamentos','financeiro_lancamentos_clinica_data_idx', ARRAY['clinica_id', 'data_vencimento']),
      ('financeiro_lancamentos','financeiro_lancamentos_paciente_idx',  ARRAY['paciente_id']),
      ('exames_idoc',           'exames_idoc_paciente_idx',             ARRAY['paciente_id']),
      ('anamneses',             'anamneses_paciente_idx',               ARRAY['paciente_id']),
      ('orcamentos',            'orcamentos_clinica_criado_idx',        ARRAY['clinica_id', 'criado_em'])
    ) AS v(tabela, indice, colunas)
  LOOP
    SELECT to_regclass('public.' || item.tabela) IS NOT NULL
       AND NOT EXISTS (
         SELECT 1 FROM unnest(item.colunas) c
         WHERE NOT EXISTS (
           SELECT 1 FROM information_schema.columns
           WHERE table_schema = 'public' AND table_name = item.tabela AND column_name = c
         )
       )
    INTO existe;

    IF existe THEN
      EXECUTE format(
        'CREATE INDEX IF NOT EXISTS %I ON public.%I (%s)',
        item.indice, item.tabela,
        (SELECT string_agg(quote_ident(c), ', ') FROM unnest(item.colunas) c)
      );
    ELSE
      RAISE NOTICE 'índice % ignorado (tabela ou coluna ausente)', item.indice;
    END IF;
  END LOOP;
END $$;

ANALYZE;
