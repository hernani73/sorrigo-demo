-- Demonstração: dados 100% fictícios.
-- Cria a função public.demo_popular(), que APAGA todos os dados clínicos e
-- recria pacientes, agenda, odontogramas, orçamentos, financeiro, estoque e CRM
-- inventados. As datas são relativas a hoje, então a agenda sempre parece atual.
-- Rode de novo a qualquer momento para restaurar a demo:  SELECT public.demo_popular();
-- NUNCA rode isto no banco real da clínica.

BEGIN;

-- CPF com dígitos verificadores válidos, gerado a partir de um número qualquer.
CREATE OR REPLACE FUNCTION public.demo_cpf(semente integer)
RETURNS text LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE
  base text := lpad(((semente * 7919 + 123456) % 1000000000)::text, 9, '0');
  soma int; d1 int; d2 int; i int;
BEGIN
  soma := 0;
  FOR i IN 1..9 LOOP soma := soma + substr(base, i, 1)::int * (11 - i); END LOOP;
  d1 := 11 - soma % 11; IF d1 >= 10 THEN d1 := 0; END IF;
  soma := 0;
  FOR i IN 1..9 LOOP soma := soma + substr(base, i, 1)::int * (12 - i); END LOOP;
  soma := soma + d1 * 2;
  d2 := 11 - soma % 11; IF d2 >= 10 THEN d2 := 0; END IF;
  RETURN substr(base,1,3) || '.' || substr(base,4,3) || '.' || substr(base,7,3) || '-' || d1 || d2;
END $$;

CREATE OR REPLACE FUNCTION public.demo_popular()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  nomes text[] := ARRAY[
    'Ana Paula Sorrigo Ribeiro','Bruno Carvalho Sorrigo Lima','Camila Duarte Sorrigo Fonseca','Diego Martins Sorrigo Rocha',
    'Eduarda Nogueira Sorrigo Pires','Felipe Andrade Sorrigo Costa','Gabriela Moreira Sorrigo Teles','Henrique Batista Sorrigo Melo',
    'Isabela Cardoso Sorrigo Vieira','João Pedro Sorrigo Almeida','Juliana Freitas Sorrigo Barros','Lucas Gonçalves Sorrigo Prado',
    'Mariana Lopes Sorrigo Azevedo','Mateus Correia Sorrigo Dias','Natália Rezende Sorrigo Campos','Otávio Siqueira Sorrigo Neves',
    'Patrícia Monteiro Sorrigo Reis','Rafael Teixeira Sorrigo Brandão','Renata Farias Sorrigo Moura','Rodrigo Pacheco Sorrigo Antunes',
    'Sabrina Queiroz Sorrigo Lacerda','Thiago Rangel Sorrigo Cunha','Valéria Bastos Sorrigo Peixoto','Vinícius Leal Sorrigo Coutinho',
    'Yasmin Torres Sorrigo Macedo','Alberto Fontes Sorrigo Guerra','Beatriz Sampaio Sorrigo Vidal','Carlos Eduardo Sorrigo Mendes',
    'Daniela Rios Sorrigo Amaral','Fernando Vasconcelos Sorrigo Paiva'];
  -- Os nomes alternam feminino (posição ímpar) e masculino (posição par).
  -- As duas listas de profissões seguem a mesma ordem, cada uma no seu gênero.
  profissoes_f text[] := ARRAY['Professora','Engenheira','Advogada','Estudante','Enfermeira','Comerciante',
    'Analista de sistemas','Contadora','Arquiteta','Aposentada','Designer','Motorista','Farmacêutica','Vendedora'];
  profissoes_m text[] := ARRAY['Professor','Engenheiro','Advogado','Estudante','Enfermeiro','Comerciante',
    'Analista de sistemas','Contador','Arquiteto','Aposentado','Designer','Motorista','Farmacêutico','Vendedor'];
  ruas text[] := ARRAY['Rua das Acácias','Av. dos Ipês','Rua do Bosque','Rua das Palmeiras','Av. Central',
    'Rua dos Girassóis','Rua Primavera','Av. das Flores'];
  alergias text[] := ARRAY[NULL,NULL,NULL,NULL,'Penicilina','Dipirona','Látex',NULL,'Anestésico com vasoconstritor',NULL];
  pac uuid[] := '{}';
  pid uuid;
  prof_hernani uuid; prof_ana uuid; prof_carlos uuid;
  conv_amil uuid; conv_odonto uuid;
  i int; d int; h int; dia date; st text; v_nome text; v_email text;
  horas time[] := ARRAY['08:00','08:30','09:00','10:00','10:30','11:00','13:30','14:00','15:00','16:00','16:30','17:00']::time[];
  procs_ag text[] := ARRAY['Avaliação / Consulta','Procedimento / Tratamento','Retorno / Revisão','Urgência / Dor','Manutenção Ortodôntica'];
  cores_ag text[] := ARRAY['#facc15','#86efac','#67e8f9','#fca5a5','#d8b4fe'];
  orc_id uuid;
  etapa uuid[];
  item_id uuid;
BEGIN
  -- A guarda do prontuário bloqueia excluir pacientes; aqui é a demo sendo recriada.
  PERFORM set_config('sorrigo.permitir_exclusao', 'on', true);
  -- Limpa tudo (ordem respeita as chaves estrangeiras).
  DELETE FROM crm_atividades; DELETE FROM crm_negociacoes;
  DELETE FROM comissoes_pagamentos; DELETE FROM financeiro_cancelamentos;
  DELETE FROM estoque_movimentos; DELETE FROM estoque_itens;
  DELETE FROM orcamentos; DELETE FROM anamneses;
  DELETE FROM agendamentos; DELETE FROM odontograma_registros;
  DELETE FROM paciente_pagamentos; DELETE FROM financeiro_lancamentos;
  DELETE FROM exames_idoc; DELETE FROM pacientes; DELETE FROM pacientes_excluidos;
  DELETE FROM profissionais; DELETE FROM convenios; DELETE FROM procedimentos_valores;

  -- Profissionais e convênios ----------------------------------------------------
  INSERT INTO profissionais (nome, nome_completo, cro, especialidade, cor, percentual_comissao, padrao, sexo)
  VALUES ('Dr. Hernani', 'Hernani Godinho de Souza', 'CRO-SP 00000', 'Clínica Geral', '#facc15', 0, true, 'Masculino')
  RETURNING id INTO prof_hernani;
  INSERT INTO profissionais (nome, nome_completo, cro, especialidade, cor, percentual_comissao, sexo)
  VALUES ('Dra. Ana', 'Ana Beatriz Fictícia', 'CRO-SP 11111', 'Ortodontia', '#d8b4fe', 40, 'Feminino')
  RETURNING id INTO prof_ana;
  INSERT INTO profissionais (nome, nome_completo, cro, especialidade, cor, percentual_comissao, sexo)
  VALUES ('Dr. Carlos', 'Carlos Exemplo Junior', 'CRO-SP 22222', 'Endodontia', '#67e8f9', 35, 'Masculino')
  RETURNING id INTO prof_carlos;

  INSERT INTO convenios (nome, registro_ans, telefone, desconto_percentual, prazo_recebimento_dias)
  VALUES ('Sorriso Saúde (fictício)', '000001', '(11) 4000-0000', 15, 30) RETURNING id INTO conv_amil;
  INSERT INTO convenios (nome, registro_ans, telefone, desconto_percentual, prazo_recebimento_dias)
  VALUES ('OdontoPlus (fictício)', '000002', '(11) 4000-0001', 10, 45) RETURNING id INTO conv_odonto;

  -- Tabela de preços ---------------------------------------------------------------
  INSERT INTO procedimentos_valores (procedimento, especialidade, valor) VALUES
    ('Consulta Odontológica Inicial / Avaliação Clínica', 'Diagnóstico & Prevenção', 150),
    ('Profilaxia (Limpeza, Polimento Coronário e Jato de Bicarbonato)', 'Diagnóstico & Prevenção', 220),
    ('Aplicação Tópica de Flúor', 'Diagnóstico & Prevenção', 80),
    ('Radiografia Periapical', 'Diagnóstico & Prevenção', 60),
    ('Restauração em Resina Fotopolimerizável (1 Face)', 'Dentística (Restaurações & Estética)', 250),
    ('Restauração em Resina Fotopolimerizável (2 Faces)', 'Dentística (Restaurações & Estética)', 320),
    ('Restauração em Resina Fotopolimerizável (3 Faces - MOD)', 'Dentística (Restaurações & Estética)', 400),
    ('Clareamento Dental de Consultório (Laser/LED)', 'Dentística (Restaurações & Estética)', 1200),
    ('Faceta Direta em Resina Composta', 'Dentística (Restaurações & Estética)', 650),
    ('Tratamento Endodôntico Unirradicular (1 Canal)', 'Endodontia (Tratamento de Canal)', 800),
    ('Tratamento Endodôntico Multirradicular (3 ou mais Canais)', 'Endodontia (Tratamento de Canal)', 1400),
    ('Exodontia Simples', 'Cirurgia', 300),
    ('Coroa Total em Cerâmica', 'Prótese', 2200),
    ('Implante Dentário Unitário', 'Implantodontia', 3500);

  -- Pacientes ------------------------------------------------------------------------
  FOR i IN 1..array_length(nomes, 1) LOOP
    v_nome := nomes[i];
    v_email := lower(translate(split_part(v_nome, ' ', 1) || '.' || split_part(v_nome, ' ', array_length(string_to_array(v_nome, ' '), 1)),
                   'áàâãéêíóôõúçÁÉÍÓÚÇ', 'aaaaeeiooouc AEIOUC')) || '@example.com';
    INSERT INTO pacientes (nome, cpf, telefone, email, endereco, profissao, data_nascimento, alergias,
                           convenio, convenio_id, origem, consentimento_lgpd, consentimento_em, criado_em)
    VALUES (
      v_nome, demo_cpf(i), '(11) 90000-' || lpad((1000 + i)::text, 4, '0'), v_email,
      ruas[1 + i % array_length(ruas, 1)] || ', ' || (100 + i * 7) || ' — Cidade Exemplo/SP',
      CASE WHEN i % 2 = 1 THEN profissoes_f[1 + i % array_length(profissoes_f, 1)]
                          ELSE profissoes_m[1 + i % array_length(profissoes_m, 1)] END,
      (current_date - ((18 + (i * 37) % 55) * 365 + i * 11) * interval '1 day')::date,
      alergias[1 + i % array_length(alergias, 1)],
      CASE WHEN i % 5 = 0 THEN 'Sorriso Saúde (fictício)' WHEN i % 7 = 0 THEN 'OdontoPlus (fictício)' END,
      CASE WHEN i % 5 = 0 THEN conv_amil WHEN i % 7 = 0 THEN conv_odonto END,
      CASE WHEN i % 4 = 0 THEN 'site' ELSE 'manual' END,
      true, now() - (i || ' days')::interval,
      now() - ((200 - i * 6) || ' days')::interval
    ) RETURNING id INTO pid;
    pac := pac || pid;
  END LOOP;

  -- Anamnese de alguns pacientes ---------------------------------------------------
  INSERT INTO anamneses (paciente_id, respostas, observacoes, atualizado_por)
  SELECT p,
         (SELECT jsonb_agg(jsonb_build_object(
                   'pergunta_id', q.id, 'pergunta', q.texto, 'tipo', q.tipo, 'gera_alerta', q.gera_alerta,
                   'resposta', CASE
                     WHEN q.tipo = 'TEXTO' THEN ''
                     WHEN q.ordem = 30 AND n % 3 = 0 THEN 'SIM'
                     WHEN q.ordem = 40 AND n % 4 = 0 THEN 'SIM'
                     WHEN q.ordem = 130 AND n % 5 = 0 THEN 'SIM'
                     ELSE 'NAO' END,
                   'detalhe', CASE WHEN q.ordem = 30 AND n % 3 = 0 THEN 'Penicilina' ELSE '' END)
                 ORDER BY q.ordem)
          FROM anamnese_perguntas q WHERE q.ativo),
         CASE WHEN n % 3 = 0 THEN 'Paciente relata alergia — conferir antes de prescrever.' END,
         'demo@sorrigo.com.br'
  FROM unnest(pac[1:12]) WITH ORDINALITY AS t(p, n);

  -- Odontograma: procedimentos realizados e planejados -------------------------------
  FOR i IN 1..array_length(pac, 1) LOOP
    INSERT INTO odontograma_registros (paciente_id, numero_dente, face, procedimento, status, valor, profissional_id, criado_em, realizado_em)
    VALUES
      (pac[i], 11 + (i % 7), 'Oclusal', 'Restauração em Resina Fotopolimerizável (1 Face)', 'REALIZADO', 250, prof_hernani,
         now() - ((60 + i) || ' days')::interval, now() - ((40 + i % 25) || ' days')::interval),
      (pac[i], 36, 'Dente Inteiro', 'Profilaxia (Limpeza, Polimento Coronário e Jato de Bicarbonato)', 'REALIZADO', 220, prof_hernani,
         now() - ((30 + i) || ' days')::interval, now() - ((i % 28) || ' days')::interval);
    IF i % 2 = 0 THEN
      INSERT INTO odontograma_registros (paciente_id, numero_dente, face, procedimento, status, valor, profissional_id)
      VALUES (pac[i], 46, 'Dente Inteiro', 'Tratamento Endodôntico Multirradicular (3 ou mais Canais)', 'PLANEJADO', 1400, prof_carlos),
             (pac[i], 24, 'Mesial, Oclusal', 'Restauração em Resina Fotopolimerizável (2 Faces)', 'PLANEJADO', 320, prof_hernani);
    END IF;
    IF i % 3 = 0 THEN
      INSERT INTO odontograma_registros (paciente_id, numero_dente, face, procedimento, status, valor, profissional_id)
      VALUES (pac[i], 21, 'Vestibular', 'Faceta Direta em Resina Composta', 'PLANEJADO', 650, prof_hernani),
             (pac[i], 38, 'Dente Inteiro', 'Exodontia Simples', 'OBSERVADO', 0, prof_hernani);
    END IF;
    IF i % 6 = 0 THEN
      INSERT INTO odontograma_registros (paciente_id, numero_dente, face, procedimento, status, valor, profissional_id, realizado_em)
      VALUES (pac[i], 26, 'Dente Inteiro', 'Tratamento Endodôntico Multirradicular (3 ou mais Canais)', 'REALIZADO', 1400, prof_carlos,
              now() - ((i % 20) || ' days')::interval);
    END IF;
  END LOOP;

  -- Agenda: semana passada, esta semana e a próxima ----------------------------------
  FOR d IN -7..14 LOOP
    dia := current_date + d;
    CONTINUE WHEN extract(isodow FROM dia) IN (6, 7);  -- sem fim de semana
    FOR h IN 1..array_length(horas, 1) LOOP
      CONTINUE WHEN (h + d) % 3 = 0;  -- deixa horários livres
      i := 1 + abs(h * 7 + d * 5) % array_length(pac, 1);
      st := CASE
        WHEN d < 0 THEN (ARRAY['ATENDIDO','ATENDIDO','ATENDIDO','FALTOU','ATENDIDO'])[1 + abs(h + d) % 5]
        WHEN d = 0 AND horas[h] < localtime THEN 'ATENDIDO'
        WHEN d <= 3 THEN (ARRAY['CONFIRMADO','CONFIRMADO','AGENDADO','DESMARCADO'])[1 + abs(h + d) % 4]
        ELSE 'AGENDADO' END;
      INSERT INTO agendamentos (data, data_consulta, hora_inicio, duracao_minutos, duracao_min, paciente_id, paciente_nome,
                                procedimento, prestador, unidade, status, cor, categoria,
                                lembrete_enviado_em, lembrete_canal, confirmado_em, confirmado_por)
      SELECT dia, dia, horas[h], CASE WHEN h % 4 = 1 THEN 60 ELSE 30 END, CASE WHEN h % 4 = 1 THEN 60 ELSE 30 END,
             pac[i], p.nome, procs_ag[1 + (h + d) % 5],
             CASE WHEN h % 5 = 0 THEN 'Dra. Ana' WHEN h % 7 = 0 THEN 'Dr. Carlos' ELSE 'Dr. Hernani' END,
             'Clínica Principal', st, cores_ag[1 + (h + d) % 5], 'paciente',
             CASE WHEN d BETWEEN 0 AND 3 THEN now() - interval '20 hours' END,
             CASE WHEN d BETWEEN 0 AND 3 THEN (ARRAY['WHATSAPP','EMAIL'])[1 + h % 2] END,
             CASE WHEN st IN ('CONFIRMADO','DESMARCADO') THEN now() - interval '5 hours' END,
             CASE WHEN st IN ('CONFIRMADO','DESMARCADO') THEN 'paciente' END
      FROM pacientes p WHERE p.id = pac[i];
    END LOOP;
    -- Um compromisso por semana
    IF extract(isodow FROM dia) = 3 THEN
      INSERT INTO agendamentos (data, data_consulta, hora_inicio, duracao_minutos, duracao_min, paciente_nome, procedimento,
                                prestador, unidade, status, cor, categoria)
      VALUES (dia, dia, '12:00', 60, 60, 'Reunião de equipe', 'COMPROMISSO • Reunião', 'Dr. Hernani',
              'Clínica Principal', 'AGENDADO', '#cbd5e1', 'compromisso');
    END IF;
  END LOOP;

  -- Orçamentos ------------------------------------------------------------------------
  FOR i IN 1..10 LOOP
    INSERT INTO orcamentos (paciente_id, profissional_id, tipo, convenio_id, itens, subtotal, desconto, total, entrada,
                            parcelas, forma_pagamento, validade, status, enviado_em, aprovado_em, aprovado_pelo_paciente, criado_em)
    SELECT pac[i * 2], prof_hernani,
           CASE WHEN i % 4 = 0 THEN 'CONVENIO' ELSE 'PARTICULAR' END,
           CASE WHEN i % 4 = 0 THEN conv_amil END,
           coalesce(jsonb_agg(jsonb_build_object('registro_id', o.id, 'procedimento', o.procedimento,
                                                 'dente', o.numero_dente, 'face', o.face, 'valor', o.valor)), '[]'),
           coalesce(sum(o.valor), 0), CASE WHEN i % 3 = 0 THEN 100 ELSE 0 END,
           coalesce(sum(o.valor), 0) - CASE WHEN i % 3 = 0 THEN 100 ELSE 0 END,
           CASE WHEN i % 2 = 0 THEN 300 ELSE 0 END, 1 + i % 6, 'Cartão de crédito',
           current_date + 30 - i,
           (ARRAY['APROVADO','ENVIADO','RASCUNHO','APROVADO','RECUSADO'])[1 + i % 5],
           CASE WHEN i % 5 <> 2 THEN now() - ((i + 3) || ' days')::interval END,
           CASE WHEN i % 5 IN (0, 3) THEN now() - ((i + 1) || ' days')::interval END,
           i % 5 IN (0, 3),
           now() - ((i + 5) || ' days')::interval
    FROM odontograma_registros o
    WHERE o.paciente_id = pac[i * 2] AND o.status = 'PLANEJADO';
  END LOOP;

  -- Financeiro da clínica (receitas e despesas dos últimos 3 meses) -------------------
  FOR d IN 0..89 LOOP
    dia := current_date - d;
    CONTINUE WHEN extract(isodow FROM dia) IN (6, 7);
    i := 1 + d % array_length(pac, 1);
    INSERT INTO financeiro_lancamentos (paciente_id, tipo, categoria, descricao, valor, forma_pagamento, status, data_vencimento, criado_por)
    VALUES (pac[i], 'RECEITA', 'Tratamento Odontológico',
            (ARRAY['Restauração','Limpeza','Tratamento de canal','Clareamento','Consulta'])[1 + d % 5],
            (ARRAY[250, 220, 1400, 1200, 150])[1 + d % 5],
            (ARRAY['PIX','Cartão de crédito','Cartão de débito','Dinheiro'])[1 + d % 4],
            CASE WHEN d < 10 AND d % 3 = 0 THEN 'PENDENTE' ELSE 'PAGO' END, dia, 'demo@sorrigo.com.br');
  END LOOP;
  FOR d IN 0..2 LOOP
    dia := (date_trunc('month', current_date) - (d || ' months')::interval)::date;
    INSERT INTO financeiro_lancamentos (tipo, categoria, descricao, valor, forma_pagamento, status, data_vencimento, criado_por) VALUES
      ('DESPESA', 'Aluguel', 'Aluguel do consultório', 3200, 'PIX', 'PAGO', dia + 4, 'demo@sorrigo.com.br'),
      ('DESPESA', 'Materiais / Dental', 'Compra de materiais — Dental Exemplo', 1850, 'Boleto', CASE WHEN d = 0 THEN 'PENDENTE' ELSE 'PAGO' END, dia + 14, 'demo@sorrigo.com.br'),
      ('DESPESA', 'Laboratório', 'Laboratório de prótese (coroas)', 980, 'PIX', 'PAGO', dia + 19, 'demo@sorrigo.com.br'),
      ('DESPESA', 'Salários', 'Salário — auxiliar de saúde bucal', 2400, 'PIX', 'PAGO', dia + 5, 'demo@sorrigo.com.br');
  END LOOP;

  -- Pagamentos lançados na ficha dos pacientes ----------------------------------------
  INSERT INTO paciente_pagamentos (paciente_id, data_pagamento, valor, forma_pagamento, parcelas, observacao, criado_por)
  SELECT pac[n], current_date - (n * 2), (ARRAY[250, 470, 1400, 220])[1 + n % 4],
         (ARRAY['PIX','Cartão de crédito','Dinheiro'])[1 + n % 3], 1 + n % 3, 'Pagamento de procedimento realizado',
         'demo@sorrigo.com.br'
  FROM generate_series(1, 20) n;

  -- Exames (registros sem arquivo) --------------------------------------------------------
  INSERT INTO exames_idoc (paciente_id, titulo, tipo, dente_relacionado, data_exame)
  SELECT pac[n], (ARRAY['Radiografia panorâmica','Radiografia periapical','Tomografia'])[1 + n % 3],
         (ARRAY['PANORAMICA','PERIAPICAL','TOMOGRAFIA'])[1 + n % 3], CASE WHEN n % 3 = 1 THEN 46 END,
         current_date - n * 9
  FROM generate_series(1, 8) n;

  -- Estoque ---------------------------------------------------------------------------
  INSERT INTO estoque_itens (nome, categoria, unidade, quantidade, quantidade_minima, custo_unitario, fornecedor, validade) VALUES
    ('Resina composta A2', 'Dentística', 'seringa', 0, 4, 89.90, 'Dental Exemplo', current_date + 300),
    ('Anestésico lidocaína 2%', 'Anestesia', 'caixa', 0, 2, 145.00, 'Dental Exemplo', current_date + 180),
    ('Luvas de procedimento M', 'Descartáveis', 'caixa', 0, 5, 32.50, 'Distribuidora Fictícia', NULL),
    ('Sugador descartável', 'Descartáveis', 'pacote', 0, 3, 12.90, 'Distribuidora Fictícia', NULL),
    ('Ácido fosfórico 37%', 'Dentística', 'seringa', 0, 3, 18.00, 'Dental Exemplo', current_date + 25),
    ('Lima endodôntica K #15', 'Endodontia', 'caixa', 0, 2, 54.00, 'Endo Exemplo', NULL),
    ('Gel clareador 35%', 'Estética', 'kit', 0, 2, 210.00, 'Dental Exemplo', current_date + 90);
  -- As entradas/saídas atualizam a quantidade pelo gatilho do estoque.
  FOR item_id IN SELECT id FROM estoque_itens LOOP
    INSERT INTO estoque_movimentos (item_id, tipo, quantidade, motivo, criado_por)
    VALUES (item_id, 'ENTRADA', 10, 'Compra inicial', 'demo@sorrigo.com.br');
  END LOOP;
  INSERT INTO estoque_movimentos (item_id, tipo, quantidade, motivo, criado_por)
  SELECT e.id, 'SAIDA', CASE WHEN e.nome LIKE 'Anestésico%' THEN 9 WHEN e.nome LIKE 'Resina%' THEN 7 ELSE 3 END,
         'Uso em atendimentos', 'demo@sorrigo.com.br'
  FROM estoque_itens e;

  -- CRM: funil de vendas --------------------------------------------------------------
  SELECT array_agg(id ORDER BY ordem) INTO etapa FROM crm_etapas;
  IF etapa IS NOT NULL THEN
    INSERT INTO crm_negociacoes (etapa_id, nome, telefone, email, origem, campanha, procedimento_interesse,
                                 valor_estimado, responsavel_id, proxima_acao, proxima_acao_em, criado_por)
    VALUES
      (etapa[1], 'Larissa Prates Moura', '(11) 90000-2001', 'lead1@example.com', 'Instagram', 'Clareamento de verão', 'Clareamento Dental de Consultório (Laser/LED)', 1200, prof_hernani, 'Ligar para agendar avaliação', current_date + 1, 'demo@sorrigo.com.br'),
      (etapa[1], 'Marcos Vieira Salles', '(11) 90000-2002', 'lead2@example.com', 'Google', NULL, 'Implante Dentário Unitário', 3500, prof_hernani, 'Enviar mensagem no WhatsApp', current_date, 'demo@sorrigo.com.br'),
      (etapa[least(2, array_length(etapa, 1))], 'Priscila Andrade Nunes', '(11) 90000-2003', 'lead3@example.com', 'Indicação', NULL, 'Faceta Direta em Resina Composta', 2600, prof_hernani, 'Avaliação marcada', current_date + 3, 'demo@sorrigo.com.br'),
      (etapa[least(3, array_length(etapa, 1))], 'Renato Dias Furtado', '(11) 90000-2004', 'lead4@example.com', 'Site', NULL, 'Tratamento Endodôntico Multirradicular (3 ou mais Canais)', 1400, prof_carlos, 'Cobrar retorno do orçamento', current_date + 2, 'demo@sorrigo.com.br'),
      (etapa[least(3, array_length(etapa, 1))], 'Tainá Barreto Luz', '(11) 90000-2005', 'lead5@example.com', 'Instagram', 'Sorriso alinhado', 'Aparelho ortodôntico', 4800, prof_ana, 'Enviar orçamento', current_date + 4, 'demo@sorrigo.com.br');

    -- Fim do funil: orçamentos apresentados, em negociação e tratamentos fechados.
    INSERT INTO crm_negociacoes (etapa_id, nome, telefone, email, origem, procedimento_interesse,
                                 valor_estimado, responsavel_id, proxima_acao, proxima_acao_em, criado_por)
    SELECT e.id, v.nome, v.telefone, v.email, v.origem, v.proc, v.valor, prof_hernani, v.acao,
           current_date + v.dias, 'demo@sorrigo.com.br'
    FROM (VALUES
      ('Orçamento apresentado', 'Cláudia Meireles Porto', '(11) 90000-2006', 'lead6@example.com', 'Indicação', 'Coroa Total em Cerâmica', 2200, 'Cobrar resposta do orçamento', -2),
      ('Orçamento apresentado', 'Sérgio Amorim Tavares', '(11) 90000-2007', 'lead7@example.com', 'Google', 'Implante Dentário Unitário', 3500, 'Ligar para tirar dúvidas', 1),
      ('Em negociação', 'Helena Duarte Siqueira', '(11) 90000-2008', 'lead8@example.com', 'Instagram', 'Faceta Direta em Resina Composta', 3900, 'Enviar opção de parcelamento', 0),
      ('Fechado (ganho)', 'Murilo Freire Campos', '(11) 90000-2009', 'lead9@example.com', 'Site', 'Implante Dentário Unitário', 3500, NULL, NULL::int),
      ('Fechado (ganho)', 'Bianca Rocha Valente', '(11) 90000-2010', 'lead10@example.com', 'Indicação', 'Clareamento Dental de Consultório (Laser/LED)', 1200, NULL, NULL::int)
    ) AS v(etapa_nome, nome, telefone, email, origem, proc, valor, acao, dias)
    JOIN crm_etapas e ON e.nome = v.etapa_nome;

    -- Alguns perdidos, para a taxa de conversão ficar realista.
    INSERT INTO crm_negociacoes (etapa_id, nome, telefone, email, origem, procedimento_interesse,
                                 valor_estimado, responsavel_id, motivo_perda, criado_por)
    SELECT e.id, v.nome, v.telefone, v.email, v.origem, v.proc, v.valor, prof_hernani, v.motivo,
           'demo@sorrigo.com.br'
    FROM (VALUES
      ('Otávia Lemos Prado', '(11) 90000-2011', 'lead11@example.com', 'Google', 'Implante Dentário Unitário', 3500, 'Achou caro'),
      ('Caio Bentes Moraes', '(11) 90000-2012', 'lead12@example.com', 'Instagram', 'Clareamento Dental de Consultório (Laser/LED)', 1200, 'Não respondeu'),
      ('Lorena Paiva Rangel', '(11) 90000-2013', 'lead13@example.com', 'Site', 'Coroa Total em Cerâmica', 2200, 'Fechou em outra clínica')
    ) AS v(nome, telefone, email, origem, proc, valor, motivo)
    JOIN crm_etapas e ON e.tipo = 'PERDIDO';
  END IF;

  -- Retornos programados. Sete pacientes ficam sem consulta futura (aparecem em
  -- "precisa voltar"); dois já têm horário (seção "já com consulta").
  DELETE FROM agendamentos
   WHERE data >= current_date
     AND paciente_id IN (SELECT id FROM pacientes ORDER BY nome DESC LIMIT 7);
  WITH livres AS (
    SELECT id, nome, row_number() OVER (ORDER BY nome DESC) AS n
      FROM pacientes ORDER BY nome DESC LIMIT 7
  ), marcados AS (
    SELECT p.id, p.nome, 100 + row_number() OVER (ORDER BY p.nome) AS n
      FROM pacientes p
     WHERE EXISTS (SELECT 1 FROM agendamentos a WHERE a.paciente_id = p.id AND a.data >= current_date)
  ), todos AS (SELECT * FROM livres UNION ALL SELECT * FROM marcados)
  INSERT INTO retornos (paciente_id, paciente_nome, previsto_para, motivo, prestador, status, contatado_em)
  SELECT t.id, t.nome, current_date + r.dias, r.motivo, r.prestador, r.status,
         CASE WHEN r.contatado THEN now() - interval '2 days' END
    FROM (VALUES
      (1, -40, 'Profilaxia semestral', 'Dr. Hernani', 'PENDENTE', false),
      (2, -21, 'Revisão de restaurações', 'Dr. Hernani', 'PENDENTE', true),
      (3, -7,  'Controle pós-canal', 'Dr. Carlos', 'PENDENTE', false),
      (4, 2,   'Manutenção ortodôntica', 'Dra. Ana', 'PENDENTE', false),
      (5, 5,   'Profilaxia semestral', 'Dr. Hernani', 'PENDENTE', false),
      (6, 20,  'Revisão de implante', 'Dr. Hernani', 'PENDENTE', false),
      (7, 45,  'Manutenção ortodôntica', 'Dra. Ana', 'PENDENTE', false),
      (101, 3, 'Profilaxia semestral', 'Dr. Hernani', 'PENDENTE', false),
      (102, -3, 'Revisão anual', 'Dr. Hernani', 'PENDENTE', true)
    ) AS r(n, dias, motivo, prestador, status, contatado)
    JOIN todos t ON t.n = r.n;

  -- Trabalhos de prótese em cada etapa do laboratório.
  INSERT INTO trabalhos_protese (paciente_id, tipo, dentes, cor, laboratorio, status, enviado_em, previsto_para, instalado_em, custo, observacoes)
  VALUES
    (pac[2],  'Coroa de porcelana (metalocerâmica)', '11', 'A2', 'Laboratório Sorriso Fictício', 'A_ENVIAR', NULL, NULL, NULL, 450, 'Moldagem feita; enviar na segunda.'),
    (pac[5],  'Coroa de zircônia', '36', 'A3', 'Laboratório Sorriso Fictício', 'NO_LABORATORIO', current_date - 6, current_date + 4, NULL, 620, NULL),
    (pac[8],  'Prótese total superior', 'Arcada superior', 'A3.5', 'Prótese Dental Exemplo', 'NO_LABORATORIO', current_date - 12, current_date - 1, NULL, 900, 'Prova de dentes marcada.'),
    (pac[11], 'Faceta de porcelana', '12, 11, 21, 22', 'BL2', 'Laboratório Sorriso Fictício', 'RECEBIDO', current_date - 15, current_date - 3, NULL, 2400, 'Conferir cor antes de cimentar.'),
    (pac[3],  'Placa miorrelaxante', 'Arcada superior', NULL, 'Prótese Dental Exemplo', 'INSTALADO', current_date - 30, current_date - 20, current_date - 18, 280, NULL),
    (pac[9],  'Coroa sobre implante', '46', 'A2', 'Laboratório Sorriso Fictício', 'INSTALADO', current_date - 45, current_date - 30, current_date - 28, 850, NULL);
END $$;

REVOKE EXECUTE ON FUNCTION public.demo_popular() FROM PUBLIC, anon, authenticated;

SELECT public.demo_popular();

COMMIT;

-- Opcional: restaurar a demo todo dia às 3h (Brasília). Ative a extensão pg_cron
-- em Database → Extensions e rode, separado:
--   SELECT cron.schedule('restaurar-demo', '0 6 * * *', 'SELECT public.demo_popular()');
