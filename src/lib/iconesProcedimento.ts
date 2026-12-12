/**
 * Classifica um procedimento (pelo nome) no tipo de ícone ilustrado mostrado
 * no prontuário: fórceps para extração, aparelho para ortodontia etc.
 * Funciona também com procedimentos criados pela clínica, pelas palavras do nome.
 */
import { semAcento } from '@/lib/formatar';

export type TipoIconeProcedimento =
  | 'ortodontia'
  | 'extracao'
  | 'implante'
  | 'canal'
  | 'clareamento'
  | 'laser'
  | 'hof'
  | 'placa'
  | 'removivel'
  | 'periodontia'
  | 'coroa'
  | 'restauracao'
  | 'radiologia'
  | 'prevencao'
  | 'cirurgia'
  | 'consulta'
  | 'maisusados'
  | 'geral';

// A ordem importa: a primeira regra que casar decide o ícone.
const REGRAS: [TipoIconeProcedimento, string[]][] = [
  ['ortodontia', ['aparelho', 'ortodont', 'braquete', 'alinhador', 'stripping', 'mantenedor', 'expansor', 'hawley']],
  ['extracao', ['extracao', 'exodont']],
  // Antes de implante/periodontia: "reimplantação", "buco-sinusal" e "esplintagem" são cirurgia.
  ['cirurgia', ['reimplant', 'buco-sinusal', 'esplintagem']],
  ['implante', ['implant', 'protocolo', 'overdenture', 'cicatrizador', 'sinus', 'zigomat', 'pilar', 'parafuso', 'prf']],
  ['clareamento', ['clareamento', 'microabrasao', 'mancha branca']],
  ['laser', ['laser', 'fotodinamica']],
  ['canal', ['endodont', 'canal', 'pulp', 'apice', 'apicif', 'retrograda', 'reabsorcao radicular', 'perfuracao radicular', 'instrumento fraturado', 'intrarradicular']],
  ['hof', ['toxina', 'preenchimento de', 'preenchimento labial', 'hialuron', 'bioestimulador', 'skinbooster', 'fios de sustentacao', 'bichectomia', 'agulhamento', 'viscossuplementacao']],
  ['placa', ['miorrelax', 'placa oclusal', 'bruxismo', 'protetor bucal', 'avanco mandibular', 'dtm', 'ajuste oclusal']],
  ['removivel', ['removivel', 'dentadura', 'protese total', 'ppr', 'reembasamento']],
  ['periodontia', ['periodont', 'raspagem', 'gengiv', 'curetagem', 'bolsa', 'recobrimento', 'cunha distal', 'despigmentacao', 'splintagem', 'aumento de coroa', 'periograma']],
  ['coroa', ['coroa', 'protese', 'protetico', 'ponte', 'onlay', 'inlay', 'overlay', 'lente de contato', 'nucleo', 'pino', 'cimentacao', 'faceta ceramica']],
  ['restauracao', ['restaura', 'resina', 'ionomero', 'amalgama', 'faceta', 'diastema', 'recontorno', 'mock-up', 'fragmento', 'cariostatico', 'reconstrucao']],
  ['radiologia', ['radiograf', 'tomograf', 'escaneamento', 'fotografia', 'modelos de estudo', 'documentacao', 'laudo']],
  ['prevencao', ['profilaxia', 'fluor', 'selante', 'verniz', 'higiene', 'dessensibiliz', 'adequacao', 'limpeza', 'fluxo salivar']],
  ['cirurgia', ['cirurgi', 'biopsia', 'cisto', 'sutura', 'frenectomia', 'frenotomia', 'ulectomia', 'alveol', 'torus', 'vestibulo', 'drenagem', 'abscesso', 'enxerto', 'tracionamento', 'reimplant', 'esplint', 'lesao', 'marsupial', 'citologia', 'comunicacao', 'tuberosidade', 'regeneracao ossea', 'biomaterial']],
  ['consulta', ['consulta', 'avaliacao', 'revisao', 'exame', 'urgencia', 'check-up', 'teste', 'orientacao', 'atendimento', 'sedacao', 'estomat', 'candid', 'rastreamento', 'mucosa']],
];

export function tipoIconeProcedimento(nome: string | null | undefined): TipoIconeProcedimento {
  const n = semAcento(nome ?? '');
  for (const [tipo, palavras] of REGRAS) {
    if (palavras.some((p) => n.includes(p))) return tipo;
  }
  return 'geral';
}

/** Ícone de cada categoria (especialidade) do catálogo, como a barra de categorias do EasyDental. */
const TIPO_POR_ESPECIALIDADE: Record<string, TipoIconeProcedimento> = {
  'Mais usados': 'maisusados',
  'Diagnóstico & Prevenção': 'consulta',
  'Radiologia & Documentação': 'radiologia',
  'Dentística (Restaurações & Estética)': 'restauracao',
  'Endodontia (Tratamento de Canal)': 'canal',
  'Periodontia (Gengiva & Suporte)': 'periodontia',
  'Cirurgia Oral Menor': 'extracao',
  'Prótese Dentária & Reabilitação': 'coroa',
  Implantodontia: 'implante',
  'Ortodontia & Ortopedia': 'ortodontia',
  Odontopediatria: 'prevencao',
  'Harmonização Orofacial (HOF) & DTM': 'hof',
  'Harmonização Orofacial (HOF)': 'hof',
  'Laserterapia (Fotobiomodulação & Cirurgia a Laser)': 'laser',
  Laserterapia: 'laser',
  'DTM, Dor Orofacial & Sono': 'placa',
};

/** Ícone da categoria; categorias criadas pela clínica são reconhecidas pelas palavras do nome. */
export function tipoDaEspecialidade(especialidade: string): TipoIconeProcedimento {
  return TIPO_POR_ESPECIALIDADE[especialidade] ?? tipoIconeProcedimento(especialidade);
}

/** Categoria do procedimento no catálogo (padrão + da clínica), se existir. */
export function especialidadeDoProcedimento(
  nome: string | null | undefined,
  catalogo: { especialidade: string; itens: string[] }[]
): string | null {
  if (!nome) return null;
  return catalogo.find((g) => g.itens.includes(nome))?.especialidade ?? null;
}

/** Sigla de cada procedimento do catálogo: com o desenho, deixa cada ícone único. */
const SIGLAS: Record<string, string> = {
  'Consulta Odontológica Inicial / Avaliação Clínica': 'Aval',
  'Consulta de Urgência / Alívio da Dor': 'Urg',
  'Profilaxia (Limpeza, Polimento Coronário e Jato de Bicarbonato)': 'Prof',
  'Aplicação Tópica de Flúor': 'Flúor',
  'Aplicação de Selante Oclusal': 'Sel',
  'Dessensibilização Dentinária': 'Dess',
  'Dessensibilização por Dente com Flúor': 'DessF',
  'Radiografia Periapical': 'RX',
  'Radiografia Interproximal (Bite-wing)': 'RXbw',
  'Teste de Vitalidade Pulpar': 'Vital',
  'Orientação de Higiene Bucal e Controle de Placa': 'Hig',
  'Tomografia Computadorizada de Feixe Cônico (Laudo)': 'TC',
  'Fotografias Odontológicas Documentais (Série Clínica)': 'Foto',
  'Rastreamento de Lesões de Mucosa Bucal': 'Muc',
  'Restauração em Resina Fotopolimerizável (1 Face)': '1F',
  'Restauração em Resina Fotopolimerizável (2 Faces)': '2F',
  'Restauração em Resina Fotopolimerizável (3 Faces - MOD)': '3F',
  'Restauração em Resina Fotopolimerizável (4 ou mais Faces)': '4F',
  'Restauração em Ionômero de Vidro': 'Ion',
  'Restauração Provisória / Curativo': 'Prov',
  'Reconstrução Coronária com Pino de Fibra de Vidro': 'RecP',
  'Faceta Direta em Resina Composta': 'Fac',
  'Fechamento de Diastema em Resina': 'Diast',
  'Clareamento Dental de Consultório (Laser/LED)': 'ClarC',
  'Clareamento Dental Caseiro (Moldeiras + Gel)': 'ClarD',
  'Clareamento Interno de Dente Desvitalizado': 'ClarI',
  'Remoção de Restauração Defeituosa / Amálgama': 'Remov',
  'Polimento e Acabamento de Restauração': 'Polim',
  'Contorno e Reanatomização Estética com Resina': 'Contor',
  'Restauração Classe V (Lesão Cervical / Abfração)': 'ClV',
  'Tratamento Endodôntico Unirradicular (1 Canal)': '1C',
  'Tratamento Endodôntico Birradicular (2 Canais)': '2C',
  'Tratamento Endodôntico Multirradicular (3 ou mais Canais)': '3C',
  'Retratamento Endodôntico Unirradicular': 'Re1C',
  'Retratamento Endodôntico Birradicular': 'Re2C',
  'Retratamento Endodôntico Multirradicular': 'Re3C',
  'Pulpectomia / Acesso Endodôntico de Urgência': 'Pulpec',
  'Pulpotomia': 'Pulpot',
  'Capeamento Pulpar Direto / Indireto': 'Capea',
  'Remoção de Núcleo Intrarradicular / Pino': 'Núcleo',
  'Tratamento de Perfuração Radicular (MTA)': 'Perf',
  'Apicectomia com Obturação Retrógrada': 'Apic',
  'Tratamento de Reabsorção Radicular Interna / Externa': 'Reabs',
  'Raspagem Supragengival e Alisamento Coronário': 'Supra',
  'Raspagem Subgengival e Alisamento Radicular (por Sextante)': 'Sub',
  'Curetagem de Bolsa Periodontal': 'Curet',
  'Gengivectomia / Gengivoplastia (Plástica Gengival)': 'Geng',
  'Aumento de Coroa Clínica Estética ou Protética': 'AumC',
  'Enxerto Gengival Livre / Conjuntivo': 'Enx',
  'Recobrimento Radicular': 'Recob',
  'Frenectomia Labial ou Lingual': 'Fren',
  'Splintagem / Contenção Periodontal': 'Splint',
  'Manutenção Periodontal Periódica': 'Manut',
  'Cirurgia Óssea Ressectiva (Osteotomia / Osteoplastia)': 'Osteo',
  'Extração Simples de Dente Permanente': 'Simp',
  'Extração (Exodontia) Atraumática': 'Atrau',
  'Extração de Raiz Residual': 'Raiz',
  'Extração de Dente Semi-Incluso / Impactado': 'Semi',
  'Extração de Dente Incluso (Siso)': 'Siso',
  'Extração de Dente Supranumerário': 'Supran',
  'Ulectomia / Ulotomia': 'Ulec',
  'Alveoloplastia / Regularização de Rebordo': 'Alveo',
  'Drenagem de Abscesso Intraoral': 'Absc',
  'Biópsia de Tecido Mole ou Ósseo': 'Biop',
  'Remoção de Cisto Odontogênico': 'Cisto',
  'Cirurgia Paraendodôntica': 'Parae',
  'Sutura / Remoção de Pontos': 'Sutur',
  'Exodontia de Múltiplos Dentes em Sessão Única': 'Múlt',
  'Regularização de Tuberosidade': 'Tuber',
  'Coroa Total em Porcelana / E-max (Metal-Free)': 'E-max',
  'Coroa Total em Zircônia': 'Zirc',
  'Coroa Metalocerâmica': 'MetC',
  'Coroa Provisória em Resina Acrílica': 'ProvA',
  'Lente de Contato Dental (Porcelana)': 'Lente',
  'Onlay / Inlay / Overlay em Porcelana ou Cerômero': 'Onlay',
  'Núcleo Metálico Fundido': 'NMF',
  'Pino de Fibra de Vidro + Preenchimento': 'PinoF',
  'Prótese Parcial Removível (PPR - Roach)': 'PPR',
  'Prótese Parcial Removível Flexível': 'Flex',
  'Prótese Total Removível (Dentadura Superior/Inferior)': 'Total',
  'Prótese Protocolo sobre Implantes': 'Protoc',
  'Prótese Fixa Adesiva / Ponte Fixa': 'Ponte',
  'Placa Miorrelaxante para Bruxismo (Acrílica / Acetato)': 'Placa',
  'Cimentação Definitiva de Peça Protética': 'Ciment',
  'Recimentação de Trabalho Protético': 'Recim',
  'Reembasamento ou Conserto de Prótese': 'Reemb',
  'Faceta de Porcelana Laminada (Preparo Mínimo)': 'Lamin',
  'Manutenção / Ajuste Periódico de Prótese': 'Ajuste',
  'Implante Dentário Titânio (Cone Morse / Hexágono)': 'Impl',
  'Implante Dentário Carga Imediata': 'Carga',
  'Enxerto Ósseo Particulado (Biomaterial)': 'Ósseo',
  'Levantamento de Seio Maxilar (Sinus Lift)': 'Seio',
  'Instalação de Cicatrizador / Reabertura de Implante': 'Cicat',
  'Componente Protético / Pilar / Munhão Personalizado': 'Pilar',
  'Coroa Parafusada ou Cimentada sobre Implante': 'CorI',
  'Remoção de Implante Fraturado / Explante': 'Expl',
  'Planejamento Digital com Guia Cirúrgico': 'Guia',
  'Regeneração Óssea Guiada (Membrana + Biomaterial)': 'ROG',
  'Documentação Ortodôntica Completa': 'Doc',
  'Instalação de Aparelho Ortodôntico Fixo Metálico': 'Metal',
  'Instalação de Aparelho Ortodôntico Estético (Safira/Porcelana)': 'Estét',
  'Instalação de Aparelho Autoligado': 'Autol',
  'Tratamento com Alinhadores Invisíveis': 'Alinh',
  'Manutenção Mensal de Aparelho Ortodôntico': 'Mensal',
  'Aparelho Ortopédico Funcional / Expansor (Hyrax/Haas)': 'Expan',
  'Instalação de Mini-Implante Ortodôntico (DAT)': 'Mini',
  'Contenção Ortodôntica Fixa (3x3) ou Móvel (Placa de Hawley)': 'Cont',
  'Remoção de Aparelho Fixo + Polimento de Esmalte': 'Retir',
  'Ortodontia Preventiva / Interceptora (Fase I)': 'Interc',
  'Consulta Odontopediátrica / Condicionamento': 'Cond',
  'Extração de Dente Decíduo (Dente de Leite)': 'Decíd',
  'Restauração em Dente Decíduo': 'RestD',
  'Pulpotomia / Tratamento Endodôntico em Dente Decíduo': 'PulpD',
  'Coroa de Aço ou Acetato em Odontopediatria': 'Aço',
  'Mantenedor de Espaço Fixo ou Removível': 'Mant',
  'Aplicação de Cariostático': 'Cario',
  'Selante Preventivo em Molar Decíduo': 'SelD',
  'Orientação sobre Hábitos de Sucção (Chupeta / Dedo)': 'Hábit',
  'Aplicação de Toxina Botulínica (Bruxismo / Sorriso Gengival)': 'Botox',
  'Preenchimento Labial com Ácido Hialurônico': 'Lábio',
  'Bichectomia': 'Bich',
  'Viscossuplementação / Infiltração de ATM': 'ATM',
  'Placa de Reposicionamento Condilar (DTM)': 'Condil',
  'Sessão de Laserterapia de Baixa Potência — DTM / Dor Orofacial': 'DTM',
  'Sessão de Laserterapia de Baixa Potência — Parestesia / Neuropatia': 'Pares',
  'Sessão de Laserterapia de Baixa Potência — Mucosite / Estomatite': 'Mucos',
  'Sessão de Laserterapia de Baixa Potência — Herpes Labial / Aftas': 'Herpes',
  'Sessão de Laserterapia de Baixa Potência — Pós-Operatório (Analgesia e Reparo Tecidual)': 'PósOp',
  'Sessão de Laserterapia de Baixa Potência — Biomodulação em Implantes / Ortodontia': 'Biom',
  'Terapia Fotodinâmica Antimicrobiana (aPDT)': 'aPDT',
  'Descontaminação a Laser de Canal Radicular (Adjuvante Endodôntico)': 'Canal',
  'Cirurgia a Laser de Alta Potência — Frenectomia Labial / Lingual': 'FrenL',
  'Cirurgia a Laser de Alta Potência — Gengivoplastia / Remoção de Fibroma': 'GengL',
  'Despigmentação Gengival a Laser': 'Despig',
  'Dessensibilização Dentinária a Laser': 'DessL',
};

/** Sigla do procedimento; para os criados pela clínica, tirada das primeiras letras do nome. */
export function siglaProcedimento(nome: string): string {
  const fixa = SIGLAS[nome];
  if (fixa) return fixa;
  const palavras = nome.split(/[^\p{L}\p{N}]+/u).filter((p) => p.length > 2 || /\d/.test(p));
  if (palavras.length < 2) return (palavras[0] ?? nome).slice(0, 5);
  return palavras.slice(0, 4).map((p) => p.charAt(0).toUpperCase()).join('');
}
