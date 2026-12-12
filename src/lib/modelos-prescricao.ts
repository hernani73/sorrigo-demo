// Modelos prontos de receita e recomendações para o consultório odontológico.
// Doses de ADULTO, de uso comum na prática clínica: o cirurgião-dentista deve conferir
// alergias, gestação, uso de outros medicamentos e ajustar ao paciente antes de assinar.
// Não inclui medicamentos de controle especial (exigem receituário próprio).

export interface ModeloPrescricao {
  id: string;
  categoria: string;
  titulo: string;
  texto: string;
}

const item = (n: number, nome: string, qtd: string, posologia: string) => `${n}. ${nome} ${'-'.repeat(Math.max(3, 48 - nome.length))} ${qtd}\n   ${posologia}`;
const uso = (tipo: string, ...itens: string[]) => `${tipo}:\n\n${itens.join('\n\n')}`;
const recomendacoes = (...linhas: string[]) => `\n\nRECOMENDAÇÕES:\n${linhas.map((l) => `- ${l}`).join('\n')}`;
const ALERGIA = 'Em caso de manchas na pele, coceira, inchaço ou falta de ar, suspenda o medicamento e procure atendimento imediato.';
const RETORNO = 'Retorne ao consultório na data combinada ou antes, se houver febre, dor intensa, inchaço crescente ou sangramento persistente.';

const POS_EXODONTIA = [
  'Morda a gaze com firmeza por 30 a 40 minutos; troque se estiver encharcada.',
  'Compressa de gelo no rosto (20 min com 20 min de intervalo) nas primeiras 24 horas.',
  'Alimentação líquida/pastosa e FRIA ou gelada no primeiro dia; mastigue do lado oposto.',
  'Não bocheje, não cuspa com força, não use canudo e não toque o local com língua ou dedos por 24 horas.',
  'Não fume e não consuma álcool por pelo menos 72 horas (atrapalha a cicatrização).',
  'Evite esforço físico, sol e locais quentes por 48 horas; durma com a cabeça elevada.',
  'A partir de 24 horas, higiene normal dos outros dentes; no local, apenas bochechos suaves.',
  'Um pouco de sangue misturado à saliva nas primeiras horas é normal.',
];

const POS_CIRURGIA = [
  'Compressa de gelo no rosto (20 min com 20 min de intervalo) nas primeiras 48 horas; depois, compressa morna.',
  'Inchaço e roxo no rosto são esperados e têm pico em 48 a 72 horas.',
  'Dieta líquida/pastosa e fria por 48 horas; depois, alimentos macios por 7 dias.',
  'Repouso relativo por 3 dias, sem esforço físico, com a cabeça elevada ao dormir.',
  'Não fume e não consuma álcool por 7 dias.',
  'Não bocheje nas primeiras 24 horas; depois, higiene com o bochecho prescrito.',
  'Não mexa nos pontos; eles serão removidos na data marcada.',
];

const POS_ENDO = [
  'Pode haver desconforto leve por 2 a 3 dias; use a medicação apenas se necessário.',
  'Evite mastigar do lado tratado até a restauração definitiva (risco de fratura do dente).',
  'Não deixe de retornar para concluir o tratamento: a restauração provisória é temporária.',
];

export const MODELOS_PRESCRICAO: ModeloPrescricao[] = [
  // ---------- Pós-operatório ----------
  {
    id: 'pos-exodontia-simples',
    categoria: 'Pós-operatório',
    titulo: 'Extração simples (analgésico + anti-inflamatório)',
    texto:
      uso('USO ORAL', item(1, 'Dipirona Sódica 500mg', '1 caixa', 'Tomar 01 comprimido a cada 6 horas, se houver dor, por até 3 dias.'), item(2, 'Nimesulida 100mg', '1 caixa', 'Tomar 01 comprimido a cada 12 horas, após as refeições, por 3 dias.')) +
      recomendacoes(...POS_EXODONTIA, RETORNO, ALERGIA),
  },
  {
    id: 'pos-exodontia-siso',
    categoria: 'Pós-operatório',
    titulo: 'Cirurgia de siso / extração complexa',
    texto:
      uso(
        'USO ORAL',
        item(1, 'Amoxicilina 500mg', '21 cápsulas', 'Tomar 01 cápsula a cada 8 horas, por 7 dias.'),
        item(2, 'Dexametasona 4mg', '3 comprimidos', 'Tomar 01 comprimido pela manhã, após o café, por 3 dias.'),
        item(3, 'Ibuprofeno 600mg', '1 caixa', 'Tomar 01 comprimido a cada 8 horas, após as refeições, por 3 dias.'),
        item(4, 'Dipirona Sódica 1g', '1 caixa', 'Tomar 01 comprimido a cada 6 horas, se persistir a dor, por até 3 dias.'),
        '\nUSO TÓPICO:\n\n' + item(5, 'Digluconato de Clorexidina 0,12%', '1 frasco', 'A partir de 24 horas, bochechar 15 ml por 1 minuto, 2 vezes ao dia, por 7 dias (não engolir).')
      ) + recomendacoes(...POS_CIRURGIA, RETORNO, ALERGIA),
  },
  {
    id: 'pos-cirurgia-penicilina',
    categoria: 'Pós-operatório',
    titulo: 'Cirurgia, paciente alérgico à penicilina',
    texto:
      uso(
        'USO ORAL',
        item(1, 'Azitromicina 500mg', '3 comprimidos', 'Tomar 01 comprimido ao dia, em jejum (1 h antes ou 2 h após as refeições), por 3 dias.'),
        item(2, 'Ibuprofeno 600mg', '1 caixa', 'Tomar 01 comprimido a cada 8 horas, após as refeições, por 3 dias.'),
        item(3, 'Dipirona Sódica 1g', '1 caixa', 'Tomar 01 comprimido a cada 6 horas, se persistir a dor, por até 3 dias.'),
        '\nUSO TÓPICO:\n\n' + item(4, 'Digluconato de Clorexidina 0,12%', '1 frasco', 'Bochechar 15 ml por 1 minuto, 2 vezes ao dia, por 7 dias (não engolir).')
      ) + recomendacoes(...POS_CIRURGIA, RETORNO, ALERGIA),
  },
  {
    id: 'pos-implante',
    categoria: 'Pós-operatório',
    titulo: 'Implante dentário / enxerto',
    texto:
      uso(
        'USO ORAL',
        item(1, 'Amoxicilina 500mg', '21 cápsulas', 'Tomar 01 cápsula a cada 8 horas, por 7 dias.'),
        item(2, 'Dexametasona 4mg', '3 comprimidos', 'Tomar 01 comprimido pela manhã, por 3 dias.'),
        item(3, 'Ibuprofeno 600mg', '1 caixa', 'Tomar 01 comprimido a cada 8 horas, após as refeições, por 3 dias.'),
        item(4, 'Dipirona Sódica 1g', '1 caixa', 'Tomar 01 comprimido a cada 6 horas, se houver dor, por até 3 dias.'),
        '\nUSO TÓPICO:\n\n' + item(5, 'Digluconato de Clorexidina 0,12%', '1 frasco', 'Bochechar 15 ml por 1 minuto, 2 vezes ao dia, por 14 dias (não engolir).')
      ) + recomendacoes(...POS_CIRURGIA, 'Não use prótese removível sobre a região operada sem a liberação do dentista.', 'Não escove o local da cirurgia nos primeiros 7 dias; escove os demais dentes normalmente.', RETORNO, ALERGIA),
  },
  {
    id: 'pos-endodontia',
    categoria: 'Pós-operatório',
    titulo: 'Tratamento de canal (endodontia)',
    texto:
      uso('USO ORAL', item(1, 'Ibuprofeno 600mg', '1 caixa', 'Tomar 01 comprimido a cada 8 horas, após as refeições, se houver dor, por até 3 dias.'), item(2, 'Dipirona Sódica 500mg', '1 caixa', 'Tomar 01 comprimido a cada 6 horas, se a dor persistir, por até 3 dias.')) +
      recomendacoes(...POS_ENDO, RETORNO, ALERGIA),
  },
  {
    id: 'alveolite',
    categoria: 'Pós-operatório',
    titulo: 'Alveolite (osso seco) após extração',
    texto:
      uso('USO ORAL', item(1, 'Ibuprofeno 600mg', '1 caixa', 'Tomar 01 comprimido a cada 8 horas, após as refeições, por 5 dias.'), item(2, 'Dipirona Sódica 1g', '1 caixa', 'Tomar 01 comprimido a cada 6 horas, se a dor persistir.')) +
      '\n\nUSO TÓPICO:\n\n' + item(3, 'Digluconato de Clorexidina 0,12%', '1 frasco', 'Bochechar suavemente 15 ml, 2 vezes ao dia, por 7 dias (não engolir).') +
      recomendacoes('O curativo no alvéolo é feito no consultório; retorne para troca conforme agendado.', 'Evite fumar, canudo e bochechos fortes.', 'Mantenha alimentação macia e higiene cuidadosa dos demais dentes.', RETORNO, ALERGIA),
  },

  // ---------- Dor e infecção ----------
  {
    id: 'dor-pulpite',
    categoria: 'Dor e infecção',
    titulo: 'Dor de dente / pulpite (sem infecção)',
    texto:
      uso('USO ORAL', item(1, 'Ibuprofeno 600mg', '1 caixa', 'Tomar 01 comprimido a cada 8 horas, após as refeições, por até 3 dias.'), item(2, 'Dipirona Sódica 1g', '1 caixa', 'Tomar 01 comprimido a cada 6 horas, se a dor persistir, por até 3 dias.')) +
      recomendacoes('A medicação alivia a dor, mas não trata a causa: realize o tratamento odontológico indicado.', 'Evite alimentos muito quentes, frios ou doces no dente afetado.', RETORNO, ALERGIA),
  },
  {
    id: 'abscesso',
    categoria: 'Dor e infecção',
    titulo: 'Infecção / abscesso dentário',
    texto:
      uso(
        'USO ORAL',
        item(1, 'Amoxicilina 875mg + Clavulanato de Potássio 125mg', '14 comprimidos', 'Tomar 01 comprimido a cada 12 horas, junto às refeições, por 7 dias.'),
        item(2, 'Dipirona Sódica 1g', '1 caixa', 'Tomar 01 comprimido a cada 6 horas, se houver dor ou febre.'),
        item(3, 'Ibuprofeno 600mg', '1 caixa', 'Tomar 01 comprimido a cada 8 horas, após as refeições, por 3 dias.')
      ) + recomendacoes('Tome o antibiótico até o final, nos horários certos, mesmo que melhore antes.', 'Beba bastante água e mantenha alimentação leve.', 'Compressa morna externa pode ajudar; não aplique calor se houver inchaço crescente.', 'Procure pronto-atendimento se houver dificuldade de engolir, respirar ou abrir a boca, ou febre alta.', RETORNO, ALERGIA),
  },
  {
    id: 'abscesso-penicilina',
    categoria: 'Dor e infecção',
    titulo: 'Infecção, paciente alérgico à penicilina',
    texto:
      uso(
        'USO ORAL',
        item(1, 'Clindamicina 300mg', '28 cápsulas', 'Tomar 01 cápsula a cada 6 horas, com um copo cheio de água, por 7 dias.'),
        item(2, 'Dipirona Sódica 1g', '1 caixa', 'Tomar 01 comprimido a cada 6 horas, se houver dor ou febre.'),
        item(3, 'Ibuprofeno 600mg', '1 caixa', 'Tomar 01 comprimido a cada 8 horas, após as refeições, por 3 dias.')
      ) + recomendacoes('Tome o antibiótico até o final, nos horários certos.', 'Se surgir diarreia intensa ou com sangue durante o uso, suspenda e procure o dentista ou um médico.', 'Procure pronto-atendimento se houver dificuldade de engolir ou respirar, ou febre alta.', RETORNO, ALERGIA),
  },
  {
    id: 'pericoronarite',
    categoria: 'Dor e infecção',
    titulo: 'Pericoronarite (dente do siso inflamado)',
    texto:
      uso('USO ORAL', item(1, 'Amoxicilina 500mg', '21 cápsulas', 'Tomar 01 cápsula a cada 8 horas, por 7 dias.'), item(2, 'Ibuprofeno 600mg', '1 caixa', 'Tomar 01 comprimido a cada 8 horas, após as refeições, por 3 dias.')) +
      '\n\nUSO TÓPICO:\n\n' + item(3, 'Digluconato de Clorexidina 0,12%', '1 frasco', 'Bochechar 15 ml por 1 minuto, 2 vezes ao dia, por 10 dias (não engolir).') +
      recomendacoes('Higienize com cuidado a região do dente do siso, com escova macia.', 'Evite alimentos duros e fibrosos até melhorar.', 'Converse com o dentista sobre a necessidade de remover o dente.', RETORNO, ALERGIA),
  },
  {
    id: 'profilaxia-endocardite',
    categoria: 'Dor e infecção',
    titulo: 'Profilaxia antibiótica (cardiopatas de risco)',
    texto:
      uso('USO ORAL', item(1, 'Amoxicilina 500mg', '4 cápsulas', 'Tomar as 04 cápsulas (2 g) em dose única, 30 a 60 minutos ANTES do procedimento.')) +
      recomendacoes('Indicada apenas a pacientes com condição cardíaca de alto risco, conforme avaliação do dentista e do cardiologista.', 'Alérgicos à penicilina: o antibiótico alternativo deve ser definido pelo dentista.', ALERGIA),
  },

  // ---------- Gengiva e periodontia ----------
  {
    id: 'gengivite',
    categoria: 'Gengiva e periodontia',
    titulo: 'Gengivite',
    texto:
      uso('USO TÓPICO', item(1, 'Digluconato de Clorexidina 0,12% (sem álcool)', '1 frasco', 'Bochechar 15 ml por 1 minuto, 2 vezes ao dia, após a escovação, por 14 dias (não engolir).')) +
      recomendacoes('Escove os dentes 3 vezes ao dia com escova macia e use fio dental todos os dias.', 'Aguarde 30 minutos após a escovação para usar o bochecho (o creme dental reduz o efeito).', 'O uso prolongado pode manchar os dentes de forma reversível; a limpeza profissional remove as manchas.', 'Mantenha as consultas de manutenção periodontal.'),
  },
  {
    id: 'pos-raspagem',
    categoria: 'Gengiva e periodontia',
    titulo: 'Pós-raspagem periodontal',
    texto:
      uso('USO TÓPICO', item(1, 'Digluconato de Clorexidina 0,12% (sem álcool)', '1 frasco', 'Bochechar 15 ml por 1 minuto, 2 vezes ao dia, por 14 dias (não engolir).'), item(2, 'Creme dental para dentes sensíveis (nitrato de potássio)', '1 tubo', 'Escovar 3 vezes ao dia; pode deixar uma camada sobre as áreas sensíveis por 1 minuto.')) +
      '\n\nUSO ORAL (se houver dor):\n\n' + item(3, 'Dipirona Sódica 500mg', '1 caixa', 'Tomar 01 comprimido a cada 6 horas, se necessário.') +
      recomendacoes('Sensibilidade e leve sangramento nos primeiros dias são esperados.', 'Mantenha a escovação suave e o uso diário de fio ou escova interdental.', 'Evite alimentos muito duros ou quentes nas primeiras 24 horas.', 'Compareça às reavaliações periodontais.'),
  },

  // ---------- Mucosa ----------
  {
    id: 'afta',
    categoria: 'Mucosa e lábios',
    titulo: 'Afta / úlcera na boca',
    texto:
      uso('USO TÓPICO', item(1, 'Triancinolona Acetonida 1mg/g (pomada oral)', '1 bisnaga', 'Aplicar uma fina camada sobre a lesão, previamente seca, 3 vezes ao dia (após as refeições e ao deitar), por até 7 dias.'), item(2, 'Digluconato de Clorexidina 0,12% (sem álcool)', '1 frasco', 'Bochechar 15 ml, 2 vezes ao dia, por 7 dias (não engolir).')) +
      recomendacoes('Evite alimentos ácidos, picantes, muito quentes e abrasivos enquanto durar a lesão.', 'Se a ferida persistir por mais de 15 dias, retorne para avaliação.'),
  },
  {
    id: 'herpes-labial',
    categoria: 'Mucosa e lábios',
    titulo: 'Herpes labial',
    texto:
      uso('USO ORAL', item(1, 'Aciclovir 200mg', '25 comprimidos', 'Tomar 01 comprimido 5 vezes ao dia (a cada 4 horas, sem tomar de madrugada), por 5 dias. Iniciar aos primeiros sinais.')) +
      '\n\nOU USO TÓPICO:\n\n' + item(2, 'Aciclovir 5% (creme)', '1 bisnaga', 'Aplicar sobre a lesão 5 vezes ao dia, por 5 a 7 dias.') +
      recomendacoes('A lesão é contagiosa: evite beijar, compartilhar copos e talheres e tocar a ferida.', 'Use protetor solar labial; o sol e o estresse podem provocar novas crises.', 'Procure o dentista se houver crises frequentes ou lesões que não cicatrizem.'),
  },
  {
    id: 'candidiase',
    categoria: 'Mucosa e lábios',
    titulo: 'Candidíase oral (sapinho) / estomatite protética',
    texto:
      uso('USO TÓPICO', item(1, 'Nistatina 100.000 UI/ml (suspensão oral)', '1 frasco', 'Bochechar 4 a 6 ml por 2 minutos, mantendo em contato com as lesões, e engolir, 4 vezes ao dia, por 14 dias.')) +
      recomendacoes('Se usa prótese: retire-a à noite, escove-a e deixe-a imersa em solução própria (hipoclorito de sódio 0,25% por 20 minutos ou limpador de prótese).', 'Higienize a língua e a boca após as refeições.', 'Continue o tratamento por alguns dias após o desaparecimento das lesões.', 'Retorne se não houver melhora em 7 dias.'),
  },
  {
    id: 'xerostomia',
    categoria: 'Mucosa e lábios',
    titulo: 'Boca seca (xerostomia)',
    texto:
      uso('USO TÓPICO', item(1, 'Saliva artificial / gel ou spray umectante bucal', '1 unidade', 'Aplicar na boca sempre que sentir secura, especialmente ao deitar.'), item(2, 'Creme dental fluoretado 1.450 ppm', '1 tubo', 'Escovar 3 vezes ao dia.')) +
      recomendacoes('Beba água em pequenos goles ao longo do dia.', 'Mastigar chicletes ou balas SEM açúcar estimula a saliva.', 'Evite álcool, tabaco e excesso de cafeína.', 'A secura aumenta o risco de cárie: faça consultas de controle a cada 3 a 4 meses.'),
  },

  // ---------- Dentes sensíveis e prevenção ----------
  {
    id: 'sensibilidade',
    categoria: 'Prevenção e sensibilidade',
    titulo: 'Hipersensibilidade dentinária',
    texto:
      uso('USO TÓPICO', item(1, 'Creme dental dessensibilizante (nitrato de potássio 5% ou arginina)', '1 tubo', 'Escovar 2 a 3 vezes ao dia, sem enxaguar em excesso; pode aplicar uma camada sobre o ponto sensível por 1 minuto antes de dormir.')) +
      recomendacoes('Use escova de cerdas macias e escove com pouca força, sem movimentos horizontais bruscos.', 'Evite alimentos e bebidas ácidas (refrigerantes, sucos cítricos); não escove logo após consumi-los.', 'O efeito é progressivo (2 a 4 semanas). Se a dor persistir, retorne para avaliação.'),
  },
  {
    id: 'pos-clareamento',
    categoria: 'Prevenção e sensibilidade',
    titulo: 'Pós-clareamento dental',
    texto:
      uso('USO TÓPICO', item(1, 'Creme dental dessensibilizante (nitrato de potássio)', '1 tubo', 'Escovar 3 vezes ao dia durante o clareamento e por 1 semana após.')) +
      '\n\nUSO ORAL (se houver dor):\n\n' + item(2, 'Ibuprofeno 400mg', '1 cartela', 'Tomar 01 comprimido a cada 8 horas, se necessário, por até 2 dias.') +
      recomendacoes('Nas 48 horas após o clareamento, evite café, chá, vinho, refrigerantes escuros, molho de tomate, beterraba e cigarro (manchas).', 'Evite alimentos muito quentes ou gelados enquanto houver sensibilidade.', 'Sensibilidade passageira é comum; se for intensa, suspenda o clareamento e entre em contato.'),
  },
  {
    id: 'prevencao-carie',
    categoria: 'Prevenção e sensibilidade',
    titulo: 'Prevenção de cárie / alto risco',
    texto:
      uso('USO TÓPICO', item(1, 'Creme dental fluoretado 1.100 a 1.450 ppm de flúor', '1 tubo', 'Escovar 3 vezes ao dia, com cerca de 1 cm de creme; não enxaguar com água, apenas cuspir o excesso.'), item(2, 'Fluoreto de Sódio 0,05% (bochecho diário, sem álcool)', '1 frasco', 'Bochechar 10 ml por 1 minuto, 1 vez ao dia, à noite, após a escovação; não comer nem beber por 30 minutos.')) +
      recomendacoes('Reduza a frequência de açúcar entre as refeições (balas, refrigerantes, sucos adoçados).', 'Use fio dental todos os dias.', 'Retornos de controle e aplicação de flúor profissional a cada 3 a 6 meses.'),
  },
  {
    id: 'bruxismo-dtm',
    categoria: 'Prevenção e sensibilidade',
    titulo: 'Dor muscular / DTM / bruxismo',
    texto:
      uso('USO ORAL', item(1, 'Ciclobenzaprina 5mg', '10 comprimidos', 'Tomar 01 comprimido à noite, ao deitar, por 7 a 10 dias (pode causar sonolência).'), item(2, 'Ibuprofeno 600mg', '1 caixa', 'Tomar 01 comprimido a cada 8 horas, após as refeições, por até 5 dias.')) +
      recomendacoes('Aplique compressa morna na região do músculo dolorido por 15 a 20 minutos, 2 a 3 vezes ao dia.', 'Evite alimentos duros, chiclete e abrir a boca demais (bocejo amplo com a mão no queixo).', 'Mantenha os dentes levemente separados e a língua relaxada durante o dia.', 'Use a placa miorrelaxante todas as noites, se indicada.', 'Evite dirigir ou operar máquinas enquanto estiver com sono pelo relaxante.', ALERGIA),
  },

  // ---------- Orientações (sem medicamento) ----------
  {
    id: 'orient-restauracao',
    categoria: 'Orientações (sem medicamento)',
    titulo: 'Após restauração',
    texto:
      'ORIENTAÇÕES APÓS RESTAURAÇÃO' +
      recomendacoes('Enquanto a anestesia estiver ativa (2 a 3 horas), não mastigue, para não morder a língua, a bochecha ou o lábio.', 'Sensibilidade leve ao frio ou à mastigação pode ocorrer por alguns dias.', 'Se a mordida parecer alta ou desconfortável, retorne para ajuste.', 'Evite morder alimentos muito duros com o dente restaurado.', 'Mantenha a higiene com escova e fio dental normalmente.'),
  },
  {
    id: 'orient-protese',
    categoria: 'Orientações (sem medicamento)',
    titulo: 'Prótese removível (dentadura)',
    texto:
      'ORIENTAÇÕES PARA O USO DA PRÓTESE REMOVÍVEL' +
      recomendacoes('Nos primeiros dias, é normal sentir estranheza, salivação aumentada e dificuldade para falar e mastigar.', 'Comece com alimentos macios, cortados em pedaços pequenos, mastigando dos dois lados.', 'Higienize a prótese após as refeições com escova própria e sabão neutro (nunca pasta de dente comum).', 'À noite, retire a prótese e deixe-a em recipiente com água ou solução limpadora.', 'Higienize também a gengiva e a língua com escova macia ou gaze.', 'Se surgir ferida ou ponto dolorido, retorne para ajuste; não tente ajustar em casa.', 'Faça revisões anuais.'),
  },
  {
    id: 'orient-ortodontia',
    categoria: 'Orientações (sem medicamento)',
    titulo: 'Aparelho ortodôntico',
    texto:
      'ORIENTAÇÕES PARA O USO DE APARELHO ORTODÔNTICO' +
      recomendacoes('Desconforto e sensibilidade nos primeiros dias após a instalação ou ativação são normais; prefira alimentos macios.', 'Para feridas causadas pelo aparelho, use cera ortodôntica sobre o ponto que machuca.', 'Evite alimentos duros, pegajosos (balas, chicletes) e morder diretamente com os dentes da frente.', 'Escove os dentes após TODAS as refeições, com atenção ao redor dos braquetes; use escova interdental e fio dental com passador.', 'Se um braquete ou fio soltar, entre em contato com o consultório.', 'Compareça às manutenções mensais e use os elásticos conforme orientado.'),
  },
  {
    id: 'orient-higiene',
    categoria: 'Orientações (sem medicamento)',
    titulo: 'Higiene bucal completa',
    texto:
      'ORIENTAÇÕES DE HIGIENE BUCAL' +
      recomendacoes('Escove os dentes pelo menos 3 vezes ao dia, por 2 minutos, com escova macia e creme dental com flúor.', 'Use o fio dental ou a escova interdental todos os dias, de preferência à noite.', 'Escove suavemente a língua para reduzir a placa e o mau hálito.', 'Troque a escova a cada 3 meses ou quando as cerdas estiverem abertas.', 'Reduza o açúcar, principalmente entre as refeições.', 'Faça consultas de controle e limpeza a cada 6 meses (ou conforme indicado).'),
  },
  {
    id: 'em-branco',
    categoria: 'Em branco',
    titulo: 'Receituário em branco',
    texto: 'USO ORAL:\n\n1. ',
  },
];

export const CATEGORIAS_PRESCRICAO = Array.from(new Set(MODELOS_PRESCRICAO.map((m) => m.categoria)));
