// Contrato de prestação de serviços odontológicos e Termo de Consentimento Livre e Esclarecido (TCLE).
// Funções puras: recebem os dados (paciente, dentista, orçamento aprovado) e devolvem o documento
// montado, já preenchido. O que ficou sem dado sai como linha em branco para preencher à mão.
//
// A estrutura de cláusulas segue as minutas de referência do CROSP; a redação é própria e deve ser
// revisada pelo dentista (e, se quiser, pelo seu advogado ou pelo CRO) antes do uso.
import { dataBR, moeda } from '@/lib/formatar';

const EM_BRANCO = '____________________';

export function campo(valor: string | null | undefined, em_branco = EM_BRANCO): string {
  const v = (valor ?? '').trim();
  return v || em_branco;
}

export function formatarCpfDoc(cpf?: string | null): string {
  const d = (cpf ?? '').replace(/\D/g, '');
  if (d.length !== 11) return campo(cpf, '________________');
  return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
}

export interface DadosProfissional {
  nome: string;
  cro: string;
  rg: string;
  cpf: string;
  endereco: string;
  cidade: string;
  uf: string;
  cep: string;
}

export interface DadosPacienteDoc {
  nome: string;
  cpf: string;
  rg: string;
  endereco: string;
  cidade: string;
  uf: string;
  cep: string;
  /** Paciente menor ou sob responsabilidade de outra pessoa: quem assina é o responsável legal. */
  responsavel?: { nome: string; rg: string; cpf: string } | null;
}

export interface ItemPlanoDoc {
  procedimento: string;
  dente?: number | null;
  face?: string | null;
  valor: number;
}

export interface DadosPlano {
  itens: ItemPlanoDoc[];
  total: number;
  entrada: number;
  parcelas: number;
  formaPagamento: string;
}

export interface Secao {
  titulo?: string;
  itens: string[];
}

export interface Anexo {
  titulo: string;
  linhas: string[];
}

export interface DocumentoMontado {
  titulo: string;
  abertura: string;
  secoes: Secao[];
  anexos: Anexo[];
  fecho: string;
  /** Contrato leva duas testemunhas. */
  testemunhas: boolean;
  /** Rótulo de quem assina pelo paciente. */
  rotuloPaciente: string;
}

// ---------------------------------------------------------------------------------------------
// Auxiliares

export function descreverItem(i: ItemPlanoDoc): string {
  const alvo = [i.dente ? `dente ${i.dente}` : '', i.face ? `face ${i.face}` : ''].filter(Boolean).join(', ');
  return alvo ? `${i.procedimento} (${alvo})` : i.procedimento;
}

export function resumoPagamento(p: DadosPlano): string {
  const forma = p.formaPagamento.trim();
  const restante = Math.max(0, p.total - p.entrada);
  const partes: string[] = [];
  if (p.entrada > 0) partes.push(`entrada de ${moeda(p.entrada)}`);
  if (p.parcelas > 1 && restante > 0) partes.push(`${p.parcelas} parcelas de ${moeda(restante / p.parcelas)}`);
  else if (restante > 0) partes.push(`${p.entrada > 0 ? 'saldo' : 'valor'} de ${moeda(restante)} à vista`);
  const base = partes.join(' e ');
  return [base, forma ? `forma de pagamento: ${forma}` : ''].filter(Boolean).join('; ');
}

export function dataPorExtenso(data: Date): string {
  return data.toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' });
}

function qualificarProfissional(p: DadosProfissional): string {
  return (
    `o(a) cirurgião(ã)-dentista ${campo(p.nome)}, inscrito(a) no Conselho Regional de Odontologia sob o nº ` +
    `${campo(p.cro, '__________')}, RG nº ${campo(p.rg, '______________')}, CPF nº ${formatarCpfDoc(p.cpf)}, ` +
    `com consultório em ${campo(p.endereco)}, ${campo(p.cidade, '__________')}/${campo(p.uf, '__')}, CEP ${campo(p.cep, '__________')}`
  );
}

function localidade(cidade: string, uf: string, cep: string): string {
  // O cadastro do paciente guarda o endereço em um campo só; cidade/UF/CEP entram só se existirem.
  const cu = [cidade.trim(), uf.trim()].filter(Boolean).join('/');
  return [cu, cep.trim() ? `CEP ${cep.trim()}` : ''].filter(Boolean).join(', ');
}

function qualificarPaciente(p: DadosPacienteDoc): string {
  const loc = localidade(p.cidade, p.uf, p.cep);
  const base =
    `${campo(p.nome)}, RG nº ${campo(p.rg, '______________')}, CPF nº ${formatarCpfDoc(p.cpf)}, ` +
    `residente em ${campo(p.endereco)}${loc ? `, ${loc}` : ''}`;
  if (!p.responsavel) return base;
  const r = p.responsavel;
  return (
    `${campo(r.nome)}, RG nº ${campo(r.rg, '______________')}, CPF nº ${formatarCpfDoc(r.cpf)}, ` +
    `na qualidade de responsável legal do(a) paciente ${base}`
  );
}

function localEData(prof: DadosProfissional, data: Date): string {
  const cidade = prof.cidade.trim();
  return `${cidade ? `${cidade}, ` : 'Local e data: '}${dataPorExtenso(data)}.`;
}

// ---------------------------------------------------------------------------------------------
// Contrato

export interface DadosContrato {
  profissional: DadosProfissional;
  paciente: DadosPacienteDoc;
  /** Área de atuação (ex.: Implantodontia, Clínica geral). */
  area: string;
  prazo: string;
  plano: DadosPlano;
  foro: string;
  /** Cobra uma consulta se faltar sem avisar com 24 h de antecedência. */
  cobrarFaltaSemAviso: boolean;
  data: Date;
}

export function montarContrato(d: DadosContrato): DocumentoMontado {
  const total = d.plano.total > 0 ? `${moeda(d.plano.total)}` : 'R$ _______________';
  const pagamento = d.plano.total > 0 ? resumoPagamento(d.plano) : '';

  const obrigacoesPaciente = [
    d.cobrarFaltaSemAviso
      ? 'a) comparecer pontualmente às sessões marcadas; a falta sem aviso com 24 (vinte e quatro) horas de antecedência poderá gerar a cobrança de uma consulta, pelo valor vigente na data;'
      : 'a) comparecer pontualmente às sessões marcadas e avisar com antecedência quando não puder comparecer;',
    'b) seguir as prescrições, os encaminhamentos a outros especialistas ou profissionais de saúde e as demais orientações do(a) CONTRATADO(A), sob pena de o tratamento ser considerado interrompido;',
    'c) comunicar ao(à) CONTRATADO(A) qualquer intercorrência, insatisfação ou dúvida durante o tratamento;',
    'd) manter seus dados cadastrais atualizados, avisando mudanças de endereço, telefone e e-mail.',
  ];

  return {
    titulo: 'Contrato de Prestação de Serviços Odontológicos',
    abertura:
      `Pelo presente instrumento particular, de um lado ${qualificarProfissional(d.profissional)}, ` +
      `doravante CONTRATADO(A); e, de outro, ${qualificarPaciente(d.paciente)}, doravante CONTRATANTE, ` +
      'as partes ajustam o que segue:',
    secoes: [
      {
        titulo: 'Do objeto',
        itens: [
          `Cláusula 1ª – O(A) CONTRATADO(A) prestará ao(à) CONTRATANTE serviços odontológicos na área de ${campo(d.area)}, ` +
            'consistentes nos procedimentos do plano de tratamento aprovado pelas partes (Anexo I), conforme o Termo de Consentimento Livre e Esclarecido assinado.',
          `Parágrafo único – O tratamento tem duração estimada de ${campo(d.prazo, '____________')}, que pode ser prorrogada ou alterada conforme a complexidade do caso, ` +
            'a resposta biológica do organismo do(a) paciente, a assiduidade às consultas e o cumprimento das orientações recebidas.',
        ],
      },
      {
        titulo: 'Dos honorários e do pagamento',
        itens: [
          `Cláusula 2ª – Os honorários profissionais totalizam ${total}` +
            (pagamento ? ` (${pagamento})` : '') +
            ', a serem pagos nas datas constantes do planejamento de custos aprovado (Anexo II).',
          'Parágrafo 1º – Se for preciso alterar o plano de tratamento por razões técnicas ou intercorrências, os novos valores serão ajustados por escrito entre as partes.',
          'Parágrafo 2º – Pagamentos feitos após o vencimento ficam sujeitos a correção monetária, multa de 2% (dois por cento) e juros de 1% (um por cento) ao mês.',
          'Parágrafo 3º – O(A) CONTRATADO(A) pode, por liberalidade, dispensar ou reduzir a multa, o que não importa novação contratual.',
        ],
      },
      {
        titulo: 'Das obrigações do(a) CONTRATANTE',
        itens: [
          'Cláusula 3ª – O(A) CONTRATANTE se obriga a:',
          ...obrigacoesPaciente,
          ...(d.cobrarFaltaSemAviso
            ? ['Parágrafo único – O(A) CONTRATADO(A) pode, por liberalidade, dispensar a cobrança prevista na alínea “a”, sem que isso importe novação contratual.']
            : []),
        ],
      },
      {
        titulo: 'Das garantias e obrigações do(a) CONTRATADO(A)',
        itens: [
          'Cláusula 4ª – O(A) CONTRATADO(A) declara que a técnica e os materiais indicados têm comprovação científica e respeitam o estado atual da ciência e a ética profissional.',
          'Parágrafo único – O(A) CONTRATANTE foi esclarecido(a) sobre os objetivos, os custos, os riscos e as alternativas de tratamento, e sabe que a Odontologia não é uma ciência exata: os resultados esperados podem não se concretizar por causa da resposta biológica, da colaboração do(a) paciente e dos limites da própria ciência.',
          'Cláusula 5ª – O(A) CONTRATADO(A) se compromete a usar técnicas e materiais adequados ao plano aprovado, a responder pelos serviços prestados, a guardar a privacidade e o sigilo profissional e a zelar pela saúde e pela dignidade do(a) CONTRATANTE.',
        ],
      },
      {
        titulo: 'Da documentação e dos exames',
        itens: [
          'Cláusula 6ª – O(A) CONTRATADO(A) deve elaborar e manter atualizado o prontuário, em arquivo próprio, garantindo ao(à) CONTRATANTE o acesso sempre que solicitado e a entrega de cópia mediante recibo.',
          'Parágrafo único – Se o(a) CONTRATANTE pedir as radiografias e demais exames, o(a) CONTRATADO(A) devolverá os originais depois de duplicá-los para o arquivo do consultório. Quando o(a) CONTRATADO(A) tiver pago pelos exames, a duplicação será custeada pelo(a) CONTRATANTE.',
        ],
      },
      {
        titulo: 'Da proteção de dados pessoais (LGPD)',
        itens: [
          'Cláusula 7ª – Os dados pessoais e de saúde do(a) paciente são tratados pelo(a) CONTRATADO(A), na condição de controlador(a), para a prestação do atendimento, a elaboração do prontuário e o cumprimento de obrigações legais e regulatórias (Lei nº 13.709/2018, art. 11, II, “a” e “f”), sem venda ou uso para publicidade.',
          'Parágrafo 1º – O prontuário será guardado pelo prazo mínimo de 20 (vinte) anos a contar do último registro (Lei nº 13.787/2018), e a eliminação de dados dentro desse prazo pode ser negada.',
          'Parágrafo 2º – O(A) CONTRATANTE pode exercer os direitos do art. 18 da LGPD (acesso, correção, portabilidade, informação sobre compartilhamento e outros) pedindo ao(à) CONTRATADO(A).',
        ],
      },
      {
        titulo: 'Da rescisão',
        itens: [
          'Cláusula 8ª – O contrato pode ser rescindido a qualquer tempo, por qualquer das partes, mediante comunicação por escrito, cobrando-se os trabalhos efetivamente realizados.',
          'Parágrafo 1º – Nos termos do Código de Ética Odontológica, se surgirem fatos que, a critério do(a) CONTRATADO(A), prejudiquem a relação com o(a) paciente ou o pleno exercício profissional, o(a) CONTRATADO(A) pode renunciar ao atendimento, comunicando previamente e fornecendo ao(à) cirurgião(ã)-dentista sucessor(a) as informações técnicas necessárias.',
          'Parágrafo 2º – A ausência injustificada a três consultas consecutivas, depois de notificado(a) o(a) CONTRATANTE, caracteriza abandono do tratamento, e o(a) CONTRATADO(A) não responde por prejuízos à saúde bucal ou por despesas decorrentes do agravamento do quadro.',
          'Parágrafo 3º – Em qualquer rescisão, os honorários serão acertados de acordo com os serviços prestados.',
        ],
      },
      {
        titulo: 'Do foro',
        itens: [
          `Cláusula 9ª – As partes elegem o foro da Comarca de ${campo(d.foro || d.profissional.cidade, '______________')} para resolver questões deste contrato.`,
        ],
      },
    ],
    anexos: anexosDoPlano(d.plano),
    fecho: `E, por estarem de acordo, assinam este contrato em duas vias de igual teor, na presença de duas testemunhas. ${localEData(d.profissional, d.data)}`,
    testemunhas: true,
    rotuloPaciente: d.paciente.responsavel ? 'Responsável legal do(a) paciente' : 'Paciente (CONTRATANTE)',
  };
}

export function anexosDoPlano(plano: DadosPlano): Anexo[] {
  if (plano.itens.length === 0) return [];
  return [
    { titulo: 'Anexo I – Plano de tratamento', linhas: plano.itens.map((i) => descreverItem(i)) },
    {
      titulo: 'Anexo II – Planejamento de custos',
      linhas: [
        ...plano.itens.map((i) => `${descreverItem(i)} — ${moeda(i.valor)}`),
        `Total: ${moeda(plano.total)}${resumoPagamento(plano) ? ` (${resumoPagamento(plano)})` : ''}`,
      ],
    },
  ];
}

// ---------------------------------------------------------------------------------------------
// Termo de Consentimento Livre e Esclarecido

export interface DadosTcle {
  profissional: DadosProfissional;
  paciente: DadosPacienteDoc;
  prazo: string;
  plano: DadosPlano;
  /** Texto livre escrito pelo dentista para este paciente. */
  condicoes: string;
  cuidados: string;
  riscos: string;
  anestesista: { nome: string; crm: string } | null;
  /** Autorização para uso do prontuário em publicações/ensino: '' = não respondido. */
  usoProntuario: 'sim' | 'nao' | '';
  data: Date;
}

export function montarTcle(d: DadosTcle): DocumentoMontado {
  const itens: string[] = [
    'Preenchi e assinei a ficha de anamnese com informações verdadeiras sobre minha saúde geral e bucal, sem omitir doenças, alergias ou medicamentos em uso. Sei que omitir dados pode prejudicar o planejamento e a resposta do meu organismo ao tratamento, com risco de danos à saúde, inclusive reações a medicamentos usados durante ou depois do procedimento.',
    'Depois da avaliação clínica e dos exames complementares, o(a) profissional me explicou o diagnóstico e o plano de tratamento, com as alternativas, os objetivos e os riscos do que foi escolhido, e também a minha responsabilidade de colaborar com o tratamento.',
    `Sei que o tratamento deve durar cerca de ${campo(d.prazo, '____________')}, e que esse prazo pode mudar conforme a complexidade do caso, a resposta do meu organismo, a minha assiduidade e o cumprimento das orientações.`,
    'Sei que faltar às consultas ou deixar de seguir as orientações prejudica o resultado, porque a Odontologia não é uma ciência exata e tem limitações.',
    'Comprometo-me a comparecer pontualmente às sessões marcadas e a seguir as prescrições, os encaminhamentos a outros profissionais e as demais orientações, sabendo que o tratamento pode ser considerado interrompido se eu não o fizer.',
    'Devo avisar o(a) profissional sobre qualquer alteração ligada ao tratamento, insatisfação ou dúvida, e manter meus dados de contato atualizados.',
    'O(A) profissional declarou que a técnica e os materiais propostos têm comprovação científica e são uma das alternativas indicadas para o meu caso.',
    'Estou ciente de que os resultados esperados podem não ser alcançados, total ou parcialmente, por causa da resposta do meu organismo, da minha colaboração e dos limites da ciência. O(A) profissional se compromete a usar técnicas e materiais adequados, a responder pelos serviços prestados e a guardar o sigilo profissional.',
    'O(A) profissional deve manter meu prontuário atualizado e arquivado e garantir meu acesso a ele sempre que eu pedir, com cópia mediante recibo. Se eu pedir a devolução de radiografias e exames, receberei os originais depois de duplicados; se o(a) profissional tiver pago por eles, pagarei a duplicação.',
  ];

  if (d.anestesista && (d.anestesista.nome.trim() || d.anestesista.crm.trim())) {
    itens.push(
      `Sei que o tratamento poderá ser feito em centro cirúrgico, com anestesia geral ou analgesia, sob responsabilidade do(a) médico(a) anestesista ${campo(d.anestesista.nome)}, CRM ${campo(d.anestesista.crm, '__________')}, e que todas as informações e esclarecimentos serão dados antes.`
    );
  }

  itens.push(
    'Estou ciente do plano de tratamento em anexo e de que ele pode ser alterado. Concordo, se for necessário, com extrações parciais ou totais de dentes, que só serão feitas depois do meu consentimento expresso.',
    'Entendo a importância da saúde bucal e me comprometo a seguir as orientações da equipe e a voltar nas consultas de acompanhamento. Cada pessoa tem particularidades e respostas biológicas diferentes: mesmo com profissional habilitado, técnica reconhecida e material de qualidade, o resultado pode não ser alcançado e não pode ser garantido.',
    'Fui esclarecido(a) de que, se o tratamento não atingir o resultado esperado durante ou depois da execução, o(a) profissional me dará explicações sobre as limitações e proporá alternativas, quando houver.',
    `Fui esclarecido(a) de que minhas condições atuais de saúde bucal e geral são as seguintes: ${campo(d.condicoes, '________________________________________')}.`,
    `Em razão dessas condições, devo observar os seguintes cuidados: ${campo(d.cuidados, '________________________________________')}.`,
    `Fui esclarecido(a) de que o tratamento escolhido apresenta os seguintes riscos: ${campo(d.riscos, '________________________________________')}.`,
    'Ao final do tratamento devo voltar para consultas de acompanhamento nos intervalos indicados pelo(a) profissional. Sei que não é possível garantir por quanto tempo os procedimentos vão durar, pois isso depende da minha saúde, dos meus hábitos, da higiene bucal e de outros fatores. O(A) profissional avaliará qualquer dano alegado e o reparará, quando for o caso, dentro dos limites de sua responsabilidade.',
    'Fui informado(a) de que meus dados pessoais e de saúde serão tratados para o meu atendimento e guardados no prontuário pelo prazo legal (mínimo de 20 anos do último registro), e de que posso exercer os direitos previstos na Lei Geral de Proteção de Dados perante o(a) profissional.',
    `Quanto ao uso do meu prontuário, de imagens e de exames em publicações científicas ou com finalidade didático-acadêmica, previsto no Código de Ética Odontológica: ${
      d.usoProntuario === 'sim' ? '(X) Sim   ( ) Não' : d.usoProntuario === 'nao' ? '( ) Sim   (X) Não' : '( ) Sim   ( ) Não'
    }.`
  );

  return {
    titulo: 'Termo de Consentimento Livre e Esclarecido',
    abertura:
      `Eu, ${qualificarPaciente(d.paciente)}, declaro que ${qualificarProfissional(d.profissional)}, é o(a) profissional que escolhi para realizar o tratamento descrito no plano de tratamento e no planejamento de custos constantes do meu prontuário, e declaro que:`,
    secoes: [{ itens: itens.map((t, i) => `${i + 1}. ${t}`) }],
    anexos: anexosDoPlano(d.plano).slice(0, 1),
    fecho: localEData(d.profissional, d.data),
    testemunhas: false,
    rotuloPaciente: d.paciente.responsavel ? 'Responsável legal do(a) paciente' : 'Paciente',
  };
}

// ---------------------------------------------------------------------------------------------

/** Texto corrido do documento, usado para assinar com certificado ICP-Brasil (limite de 20 mil caracteres). */
export function textoPlano(doc: DocumentoMontado): string {
  const partes = [doc.abertura];
  for (const s of doc.secoes) {
    if (s.titulo) partes.push(s.titulo.toUpperCase());
    partes.push(...s.itens);
  }
  for (const a of doc.anexos) partes.push(a.titulo, ...a.linhas);
  partes.push(doc.fecho);
  return partes.join('\n\n').slice(0, 20_000);
}

export function idadeEmAnos(nascimentoISO: string | null | undefined, hoje: Date): number | null {
  if (!nascimentoISO) return null;
  const [a, m, d] = nascimentoISO.slice(0, 10).split('-').map(Number);
  if (!a || !m || !d) return null;
  let idade = hoje.getFullYear() - a;
  if (hoje.getMonth() + 1 < m || (hoje.getMonth() + 1 === m && hoje.getDate() < d)) idade--;
  return idade;
}

/** Plano preenchido a partir de um orçamento aprovado. */
export function planoDoOrcamento(o: {
  itens?: ItemPlanoDoc[] | null;
  total?: number | null;
  entrada?: number | null;
  parcelas?: number | null;
  forma_pagamento?: string | null;
}): DadosPlano {
  return {
    itens: o.itens ?? [],
    total: Number(o.total ?? 0),
    entrada: Number(o.entrada ?? 0),
    parcelas: Number(o.parcelas ?? 1) || 1,
    formaPagamento: o.forma_pagamento ?? '',
  };
}

export { dataBR };
