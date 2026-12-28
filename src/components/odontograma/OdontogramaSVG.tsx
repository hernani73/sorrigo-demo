'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { BoxSelect, XCircle } from 'lucide-react';
import { useFormularioProcedimento, useMenusOdontograma, useSelecaoDentes } from '@/components/odontograma/useEstadoOdontograma';
import { OdontogramaRegistro } from '@/types/database';
import { useCatalogoProcedimentos } from '@/lib/useCatalogoProcedimentos';
import { useProfissionais } from '@/lib/gestao';
import { ehBocaToda } from '@/lib/prontuario';
import { CondicoesBoca } from '@/components/odontograma/CondicoesBoca';

import { PainelRaiz, type EscolhaRaiz, type PainelRaizAberto } from '@/components/odontograma/PainelRaiz';
import { MenuAcoesProcedimento } from '@/components/prontuario/MenuAcoesProcedimento';
import { FormularioProcedimento } from '@/components/odontograma/FormularioProcedimento';
import { HistoricoDente } from '@/components/odontograma/HistoricoDente';
import { Dente, type AcoesDente, type DadosDente } from '@/components/odontograma/Dente';

import { MenuContextoDente } from '@/components/odontograma/MenuContextoDente';
import { familiaEndodontica, tipoDetalhe, variantePorCanais } from '@/lib/detalhesClinicos';
import { POS_INF_DIR, POS_INF_ESQ, POS_SUP_DIR, POS_SUP_ESQ, calcularCronologiaPorIdade, vizinhosNaTela } from '@/lib/odontograma/dentes';
import { ANALISE_VAZIA, MARCAS_LISTA, analisarRegistros, statusDosItens } from '@/lib/odontograma/analise';
import { montarRegistroAlteracao, type AlteracaoDental } from '@/lib/odontograma/alteracoes';
import { atualizarStatusRegistro, excluirRegistroOdonto, inserirRegistros, montarRegistrosAusencia, montarRegistrosProcedimento, salvarDenticaoOverrides } from '@/lib/odontograma/registros';
import { COR_STATUS } from '@/lib/odontograma/formas';
import { MARCAS, type Marca, type Palavras, type StatusClinico, casa, ehExtracao, ehImplante, exigeFaceEspecifica, mapearPontes, mapearProteses, materialDaCoroa, mesmaPonte, restauracaoIndireta, retentorDoProcedimento } from '@/lib/odontograma/regras';
import { DefsOverlaysClinicos } from '@/components/odontograma/DefsOverlaysClinicos';
import { avisar, confirmar } from '@/lib/avisos';

interface OdontogramaSVGProps {
  pacienteId: string;
  dataNascimento?: string | null;
  /** Override manual, por posição, de qual dentição mostrar (chave = nº do dente permanente). */
  denticaoOverrides?: Record<string, 'PERMANENTE' | 'DECIDUA'>;
  registros: OdontogramaRegistro[];
  onAtualizar: () => void;
  denteFocado?: number | null;
  onSelecionarDenteFocado?: (dente: number | null) => void;
  /** Abre o submenu Endodontia/Implantodontia do procedimento. */
  onAbrirDetalhes?: (reg: OdontogramaRegistro) => void;
  onAbrirEtapas?: (reg: OdontogramaRegistro) => void;
  /** Abre a edição do procedimento (menu do clique esquerdo). */
  onEditar?: (reg: OdontogramaRegistro) => void;
}

export function OdontogramaSVG({
  pacienteId,
  dataNascimento,
  denticaoOverrides = {},
  registros: todosRegistros,
  onAtualizar,
  denteFocado,
  onSelecionarDenteFocado,
  onAbrirDetalhes,
  onAbrirEtapas,
  onEditar,
}: OdontogramaSVGProps) {
  const { menuProcedimento, setMenuProcedimento, fecharMenuProcedimento, menuDente, setMenuDente, fecharMenuDente } =
    useMenusOdontograma();
  const selecao = useSelecaoDentes();
  const { dentesSelecionados, setDentesSelecionados, facesSelecionadas, setFacesSelecionadas } = selecao;
  const formulario = useFormularioProcedimento();
  const { formBocaToda, setFormBocaToda, procedimento, setProcedimento, setBuscaProc, nomePersonalizado, status, profissionalId, valor, setValor, salvando, setSalvando } = formulario;
  const cronologia = calcularCronologiaPorIdade(dataNascimento);
  // Só os registros de dente/região são desenhados; os de boca toda não marcam nenhum.
  const registros = useMemo(() => todosRegistros.filter((r) => !ehBocaToda(r.procedimento)), [todosRegistros]);
  // Análise de cada dente, refeita só quando os registros mudam.
  const analises = useMemo(() => analisarRegistros(registros), [registros]);
  const analiseDe = (dente: number) => analises.get(dente) ?? ANALISE_VAZIA;

  // O filtro precisa trocar o procedimento selecionado de verdade: se o atual sumir da
  // lista filtrada, o <select> mostraria outro item mas salvaria o antigo.
  function filtrarProcedimentos(termo: string) {
    setBuscaProc(termo);
    if (procedimento === 'CUSTOM') return;
    const visiveis = catalogoProcedimentos
      .flatMap((g) => g.itens)
      .filter((item) => item.toLowerCase().includes(termo.toLowerCase()));
    if (visiveis.length > 0 && !visiveis.includes(procedimento)) {
      setProcedimento(visiveis[0]);
    }
  }
  // Profissional responsável (base das comissões). Vazio = profissional padrão.
  const { profissionais } = useProfissionais();
  const profissionaisAtivos = profissionais.filter((p) => p.ativo);
  // Catálogo padrão + procedimentos cadastrados pela clínica, com os preços.
  const { catalogo: catalogoProcedimentos, precos: tabelaPrecos } = useCatalogoProcedimentos();

  // Recalcula o valor sugerido quando procedimento, dentes, status ou tabela mudam.
  const bocaToda = ehBocaToda(procedimento === 'CUSTOM' ? nomePersonalizado : procedimento);
  const mostrarFormulario =
    formBocaToda || (dentesSelecionados.length > 0 && facesSelecionadas.length > 0);
  const qtdSelecionados = bocaToda ? 1 : dentesSelecionados.length;
  const [baseValorAnterior, setBaseValorAnterior] = useState<{
    procedimento: string;
    qtd: number;
    status: StatusClinico;
    tabela: Record<string, number>;
  } | null>(null);
  if (
    !baseValorAnterior ||
    baseValorAnterior.procedimento !== procedimento ||
    baseValorAnterior.qtd !== qtdSelecionados ||
    baseValorAnterior.status !== status ||
    baseValorAnterior.tabela !== tabelaPrecos
  ) {
    setBaseValorAnterior({ procedimento, qtd: qtdSelecionados, status, tabela: tabelaPrecos });
    if (status !== 'OBSERVADO' && procedimento !== 'CUSTOM') {
      const valorUnitario = tabelaPrecos[procedimento];
      if (valorUnitario !== undefined && valorUnitario > 0) {
        setValor((valorUnitario * Math.max(qtdSelecionados, 1)).toFixed(2));
      } else {
        setValor('');
      }
    }
  }

  // Sincroniza a seleção com o dente clicado no odontograma da página.
  const [denteFocadoAnterior, setDenteFocadoAnterior] = useState<number | null | undefined>(
    undefined
  );
  if (denteFocadoAnterior !== denteFocado) {
    setDenteFocadoAnterior(denteFocado);
    if (denteFocado === null) {
      setDentesSelecionados([]);
      setFacesSelecionadas([]);
    } else if (denteFocado !== undefined && !dentesSelecionados.includes(denteFocado)) {
      // Só reinicia a seleção quando o foco vem de fora (ex.: linha do histórico). Se o dente em foco já
      // faz parte da seleção (clique ou retângulo no odontograma), a seleção múltipla é preservada.
      setDentesSelecionados([denteFocado]);
      setFacesSelecionadas(['Dente Inteiro']);
      if (familiaEndodontica(procedimento)) {
        const variante = variantePorCanais(
          procedimento,
          [denteFocado],
          catalogoProcedimentos.flatMap((g) => g.itens)
        );
        if (variante && variante !== procedimento) setProcedimento(variante);
      }
    }
  }

  // Pontes (prótese fixa) por dente, para a faixa que une as coroas.
  const pontes = useMemo(() => mapearPontes(registros), [registros]);
  // Prótese total / parcial removível por dente (base rosa na gengiva).
  const proteses = useMemo(() => mapearProteses(registros), [registros]);
  // O que o procedimento escolhido no formulário desenharia (pré-visualização no dente selecionado).
  const procedimentoEhImplante = ehImplante(procedimento);
  const marcasDoProcedimento = useMemo(() => {
    const r = {} as Record<Marca, boolean>;
    for (const m of MARCAS_LISTA) r[m] = procedimento !== 'CUSTOM' && casa(procedimento, MARCAS[m] as Palavras);
    return r;
  }, [procedimento]);

  // Marcado à mão com "Marcar ausente" (registro "Dente Ausente / Removido").
  function isMarcadoAusente(dente: number) {
    return analiseDe(dente).marcadoAusente;
  }

  function extracoesDoDente(dente: number) {
    return analiseDe(dente).extracoes;
  }

  // Ausente quando marcado à mão ou quando há extração/exodontia realizada.
  function isDenteAusente(dente: number) {
    return isMarcadoAusente(dente) || extracoesDoDente(dente).some((r) => r.status === 'REALIZADO');
  }

  // Cor do X de extração conforme o status (mesmas cores da legenda).
  function corDoXExtracao(dente: number): string | null {
    const st = statusDosItens(extracoesDoDente(dente));
    return st ? COR_STATUS[st] : null;
  }

  function sincronizarProcedimentoPorDenteEFaces(dentes: number[], faces: string[]) {
    if (procedimento === 'CUSTOM' || dentes.length === 0) return;

    // Tratamento/retratamento de canal: Uni, Bi ou Multirradicular pelo número de
    // canais do dente (incisivos e caninos 1, pré-molares superiores 2...).
    if (familiaEndodontica(procedimento)) {
      const variante = variantePorCanais(
        procedimento,
        dentes,
        catalogoProcedimentos.flatMap((g) => g.itens)
      );
      if (variante && variante !== procedimento) setProcedimento(variante);
      return;
    }

    const procAtualLower = procedimento.toLowerCase();
    const isRestauracao =
      procAtualLower.includes('restauração em resina fotopolimerizável') ||
      procAtualLower.includes('restauração em dente decíduo');

    if (!isRestauracao) return;

    const todosDeciduos = dentes.every((d) => d >= 51);

    if (todosDeciduos) {
      const procDeciduo = catalogoProcedimentos.flatMap((g) => g.itens).find(
        (item) => item === 'Restauração em Dente Decíduo'
      );
      if (procDeciduo && procDeciduo !== procedimento) {
        setProcedimento(procDeciduo);
      }
      return;
    }

    const facesReais = faces.filter((f) => f !== 'Dente Inteiro');
    const qtd = facesReais.length <= 1 ? 1 : facesReais.length;

    const sufixoAlvo =
      qtd === 1
        ? '(1 Face)'
        : qtd === 2
        ? '(2 Faces)'
        : qtd === 3
        ? '(3 Faces'
        : '(4 ou mais Faces)';

    const encontrado = catalogoProcedimentos.flatMap((g) => g.itens).find(
      (item) =>
        item.toLowerCase().includes('restauração em resina fotopolimerizável') &&
        item.includes(sufixoAlvo)
    );

    if (encontrado && encontrado !== procedimento) {
      setProcedimento(encontrado);
    }
  }

  // Ao escolher um tratamento de canal com dente já marcado, já vem a variante
  // certa para o dente. Trocar entre Uni/Bi/Multi da mesma família é respeitado
  // (o profissional pode querer outra, ex.: incisivo inferior com 2 canais).
  function escolherProcedimento(novo: string) {
    const familiaNova = familiaEndodontica(novo);
    if (familiaNova && familiaNova !== familiaEndodontica(procedimento) && dentesSelecionados.length > 0) {
      const variante = variantePorCanais(
        novo,
        dentesSelecionados,
        catalogoProcedimentos.flatMap((g) => g.itens)
      );
      setProcedimento(variante ?? novo);
      return;
    }
    setProcedimento(novo);
  }

  function toggleDenteInteiro(numero: number) {
    if (dentesSelecionados.includes(numero) && facesSelecionadas.includes('Dente Inteiro')) {
      const restantes = dentesSelecionados.filter((d) => d !== numero);
      setDentesSelecionados(restantes);
      if (restantes.length === 0) {
        setFacesSelecionadas([]);
        onSelecionarDenteFocado?.(null);
      } else {
        sincronizarProcedimentoPorDenteEFaces(restantes, ['Dente Inteiro']);
        onSelecionarDenteFocado?.(restantes[restantes.length - 1]);
      }
      return;
    }

    const novaLista = dentesSelecionados.includes(numero)
      ? dentesSelecionados
      : dentesSelecionados.concat(numero);

    setDentesSelecionados(novaLista);
    setFacesSelecionadas(Array.of('Dente Inteiro'));
    sincronizarProcedimentoPorDenteEFaces(novaLista, Array.of('Dente Inteiro'));
    onSelecionarDenteFocado?.(numero);
  }

  function toggleFace(dente: number, face: string) {
    if (dentesSelecionados.length !== 1 || dentesSelecionados.at(0) !== dente) {
      const novosDentes = Array.of(dente);
      const novasFaces = Array.of(face);
      setDentesSelecionados(novosDentes);
      setFacesSelecionadas(novasFaces);
      sincronizarProcedimentoPorDenteEFaces(novosDentes, novasFaces);
      onSelecionarDenteFocado?.(dente);
      return;
    }

    const atuais = facesSelecionadas.filter((f) => f !== 'Dente Inteiro');

    if (atuais.includes(face)) {
      const restantes = atuais.filter((f) => f !== face);
      setFacesSelecionadas(restantes);
      if (restantes.length === 0) {
        setDentesSelecionados([]);
        onSelecionarDenteFocado?.(null);
      } else {
        sincronizarProcedimentoPorDenteEFaces(Array.of(dente), restantes);
        onSelecionarDenteFocado?.(dente);
      }
    } else {
      const novasFaces = atuais.concat(face);
      setFacesSelecionadas(novasFaces);
      sincronizarProcedimentoPorDenteEFaces(Array.of(dente), novasFaces);
      onSelecionarDenteFocado?.(dente);
    }
  }

  function getCorFace(dente: number, face: string) {
    const denteSelecionado = dentesSelecionados.includes(dente);

    // Face clicada: fica vermelha (a realizar), mesmo que já esteja azul (realizada),
    // porque é o que será lançado agora.
    if (denteSelecionado && facesSelecionadas.includes(face)) return COR_STATUS.PLANEJADO;

    // Somente faces gravadas explicitamente são coloridas.
    // Procedimentos de "Dente Inteiro" (endodontia, coroa, extração...) já têm
    // seus próprios ícones no desenho anatômico e não pintam as faces.
    // Selecionar o dente inteiro não apaga a marcação já gravada: o status vence.
    const st = analiseDe(dente).faces.get(face);
    if (st) return COR_STATUS[st];

    // Dente inteiro selecionado não muda a cor das faces: a seleção aparece só na moldura branca.
    return '#ffffff';
  }

  /**
   * Status do implante a desenhar no dente (ver statusImplante), mais a pré-visualização
   * do implante escolhido no formulário para o dente selecionado.
   */
  function statusImplanteDoDente(dente: number): StatusClinico | null {
    const doDente = analiseDe(dente).implante;
    if (doDente) return doDente;
    if (dentesSelecionados.includes(dente) && procedimentoEhImplante) return status;
    return null;
  }

  /** Status (para a cor) da marca no dente, com a pré-visualização do procedimento do formulário. */
  function statusDaMarca(dente: number, marca: Marca) {
    const doDente = analiseDe(dente).marcas[marca];
    if (doDente) return doDente;
    if (dentesSelecionados.includes(dente) && marcasDoProcedimento[marca]) return status;
    return null;
  }

  /** Procedimentos do dente que não têm marca própria no desenho (ponto ao lado do número). */
  function outrosProcedimentos(dente: number) {
    return analiseDe(dente).outros;
  }

  function analisarProcedimentosVisuais(dente: number) {
    const cor = (marca: Marca, padrao: StatusClinico = 'PLANEJADO') =>
      COR_STATUS[statusDaMarca(dente, marca) ?? padrao];
    const tem = (marca: Marca) => statusDaMarca(dente, marca) !== null;
    const extraido =
      analiseDe(dente).extracoes.length > 0 ||
      (dentesSelecionados.includes(dente) && ehExtracao(procedimento));
    const implante = statusImplanteDoDente(dente);
    const analise = analiseDe(dente);
    // Pré-visualização do formulário: sem registro da marca no dente, usa o procedimento escolhido.
    const previa = (marca: Marca) => analise.marcas[marca] === null && dentesSelecionados.includes(dente) && marcasDoProcedimento[marca];
    const statusCoroa = statusDaMarca(dente, 'coroa') ?? pontes.get(dente)?.status ?? 'PLANEJADO';

    return {
      extraido,
      implante: implante !== null,
      corImplante: COR_STATUS[implante ?? 'REALIZADO'],
      canal: tem('canal'),
      corCanal: cor('canal'),
      pino: tem('pino'),
      corPino: cor('pino'),
      coroa: tem('coroa') || pontes.has(dente),
      corCoroa: COR_STATUS[statusCoroa],
      coroaPlanejada: statusCoroa === 'PLANEJADO',
      materialCoroa: (previa('coroa') ? materialDaCoroa(procedimento) : analise.materialCoroa) ?? 'porcelana',
      pilar: tem('componente') || tem('coroa') || pontes.has(dente),
      retentor: tem('pino') ? (previa('pino') ? retentorDoProcedimento(procedimento) : analise.retentor) : null,
      pinoPlanejado: statusDaMarca(dente, 'pino') === 'PLANEJADO',
      indireta: tem('indireta')
        ? previa('indireta')
          ? restauracaoIndireta(procedimento, facesSelecionadas)
          : analise.indireta
        : null,
      corIndireta: cor('indireta'),
      indiretaPlanejada: statusDaMarca(dente, 'indireta') === 'PLANEJADO',
      faceta: tem('faceta'),
      corFaceta: cor('faceta'),
      ortodontia: tem('ortodontia'),
      corOrtodontia: cor('ortodontia'),
      clareamento: tem('clareamento'),
      corClareamento: cor('clareamento'),
      raspagem: tem('gengiva'),
      corGengiva: cor('gengiva'),
      enxertoGengival: tem('enxertoGengival'),
      corEnxertoGengival: cor('enxertoGengival'),
      enxertoOsseo: tem('enxertoOsseo'),
      corEnxertoOsseo: cor('enxertoOsseo'),
      polpa: tem('polpa'),
      corPolpa: cor('polpa'),
      apice: tem('apice'),
      corApice: cor('apice'),
      componente: tem('componente'),
      corComponente: cor('componente'),
    };
  }

  // A raiz nunca muda de cor: procedimentos (a realizar, realizados, observados) pintam só as faces
  // e os ícones, e selecionar o dente também não a tinge. '#f8fafc' = sem tinta.
  function getCorRaizAnatomica() {
    return '#f8fafc';
  }

  async function handleAdicionarProcedimento(e: React.FormEvent) {
    e.preventDefault();
    const nomeProcedimento =
      procedimento === 'CUSTOM' ? nomePersonalizado.trim().replace(/\s+/g, ' ') : procedimento;
    if (!nomeProcedimento) {
      avisar.info('Digite o nome do procedimento personalizado.');
      return;
    }

    const lancarBocaToda = ehBocaToda(nomeProcedimento);
    if (!lancarBocaToda && (dentesSelecionados.length === 0 || facesSelecionadas.length === 0)) {
      avisar.info('Selecione um dente ou face no mapa para este procedimento.');
      return;
    }

    if (exigeFaceEspecifica(nomeProcedimento) && facesSelecionadas.includes('Dente Inteiro')) {
      avisar.info(
        'Este procedimento é feito por face. Selecione as faces tratadas (Oclusal, Mesial, Distal, Vestibular, Lingual).'
      );
      return;
    }

    setSalvando(true);

    const { data: inseridos, error } = await inserirRegistros(
      montarRegistrosProcedimento({
        pacienteId,
        nomeProcedimento,
        bocaToda: lancarBocaToda,
        dentes: dentesSelecionados,
        faces: facesSelecionadas,
        status,
        valor,
        profissionalId,
      })
    );

    setSalvando(false);

    if (error) {
      avisar.erro('Erro ao lançar procedimento: ' + error.message);
      return;
    }

    // Endodontia/implante num dente: abre o submenu para registrar os dados técnicos.
    if (inseridos?.length === 1 && tipoDetalhe(nomeProcedimento)) {
      onAbrirDetalhes?.(inseridos[0] as OdontogramaRegistro);
    }

    setValor('');
    setFormBocaToda(false);
    setFacesSelecionadas([]);
    setDentesSelecionados([]);
    onSelecionarDenteFocado?.(null);
    onAtualizar();
  }

  // Lança de uma vez os procedimentos da raiz escolhidos no painel, como "A realizar".
  async function lancarDaRaiz(dente: number, escolha: EscolhaRaiz) {
    const nomes: string[] = [];
    if (escolha.canal) {
      const base = escolha.retratamento
        ? 'Retratamento Endodôntico Unirradicular'
        : 'Tratamento Endodôntico Unirradicular (1 Canal)';
      const todos = catalogoProcedimentos.flatMap((g) => g.itens);
      nomes.push(variantePorCanais(base, Array.of(dente), todos) ?? base);
    }
    if (escolha.retentor === 'PINO') nomes.push('Pino de Fibra de Vidro + Preenchimento');
    if (escolha.retentor === 'NUCLEO') nomes.push('Núcleo Metálico Fundido');
    if (nomes.length === 0) return;

    setSalvando(true);
    const { error } = await inserirRegistros(
      nomes.flatMap((nomeProcedimento) =>
        montarRegistrosProcedimento({
          pacienteId,
          nomeProcedimento,
          bocaToda: false,
          dentes: Array.of(dente),
          faces: Array.of('Dente Inteiro'),
          status: 'PLANEJADO',
          valor: '',
          profissionalId,
        })
      )
    );
    setSalvando(false);

    if (error) return avisar.erro('Erro ao lançar procedimentos da raiz: ' + error.message);
    setPainelRaiz(null);
    avisar.sucesso(`Dente ${dente}: ${nomes.length === 1 ? 'procedimento lançado' : 'procedimentos lançados'} como A realizar.`);
    onAtualizar();
  }

  async function marcarDentesComoAusentes(dentesAlvo: number[] = dentesSelecionados) {
    if (dentesAlvo.length === 0) return;

    setSalvando(true);
    const { error } = await inserirRegistros(montarRegistrosAusencia(pacienteId, dentesAlvo));
    setSalvando(false);

    if (error) return avisar.erro('Não foi possível marcar como ausente: ' + error.message);
    setDentesSelecionados([]);
    setFacesSelecionadas([]);
    onSelecionarDenteFocado?.(null);
    onAtualizar();
  }

  async function registrarAlteracao(dente: number, alteracao: AlteracaoDental) {
    if (analiseDe(dente).alteracoes.includes(alteracao)) {
      return avisar.info(`O dente ${dente} já tem ${alteracao.nome.toLowerCase()} registrada.`);
    }
    setSalvando(true);
    const { error } = await inserirRegistros([montarRegistroAlteracao(pacienteId, dente, alteracao)]);
    setSalvando(false);
    if (error) return avisar.erro('Não foi possível registrar a alteração: ' + error.message);
    avisar.sucesso(`${alteracao.nome} registrada no dente ${dente}.`);
    onAtualizar();
  }

  async function restaurarDenteAusente(dente: number) {
    const registroAusente = registros.find(
      (r) =>
        r.numero_dente === dente &&
        r.procedimento.toLowerCase().includes('dente ausente / removido')
    );

    if (!registroAusente) return;

    const { error } = await excluirRegistroOdonto(registroAusente.id);
    if (error) return avisar.erro('Não foi possível restaurar o dente: ' + error.message);
    onAtualizar();
  }

  async function alterarStatusItem(item: OdontogramaRegistro, novoStatus: StatusClinico) {
    if (item.status === novoStatus) return;

    const { error } = await atualizarStatusRegistro(item.id, novoStatus);

    if (error) {
      avisar.erro('Erro ao atualizar status: ' + error.message);
      return;
    }

    onAtualizar();
  }

  async function excluirRegistro(id: string) {
    const { error } = await excluirRegistroOdonto(id);
    if (error) return avisar.erro('Não foi possível remover o procedimento: ' + error.message);
    onAtualizar();
  }

  /**
   * Decide, por posição, qual número mostrar: override manual > já tem
   * procedimento lançado (sinal clínico real) > cronologia por idade > sem
   * data de nascimento, assume permanente (igual comportamento de antes).
   */
  function numeroAtivoNaPosicao(permNumero: number, decNumero: number | null): number {
    if (decNumero === null) return permNumero;
    const override = denticaoOverrides[String(permNumero)];
    if (override) return override === 'DECIDUA' ? decNumero : permNumero;
    if (registros.some((r) => r.numero_dente === permNumero)) return permNumero;
    if (registros.some((r) => r.numero_dente === decNumero)) return decNumero;
    if (cronologia.idadeAnos === null) return permNumero;
    return cronologia.denteVisivelNaIdade(decNumero) ? decNumero : permNumero;
  }

  async function trocarDenticaoPosicao(permNumero: number, tipo: 'PERMANENTE' | 'DECIDUA') {
    const novo = { ...denticaoOverrides, [String(permNumero)]: tipo };
    const { error } = await salvarDenticaoOverrides(pacienteId, novo);
    if (error) return avisar.erro('Não foi possível trocar a dentição: ' + error.message);
    onAtualizar();
  }

  /** Dados já calculados de um dente, para o componente <Dente>. */
  function dadosDoDente(numero: number, isInferior: boolean, permNumero: number, decNumero: number | null): DadosDente {
    const ausente = isDenteAusente(numero);
    const selecionado = dentesSelecionados.includes(numero);
    const temRegistro = analiseDe(numero).itens.length > 0;
    // Dentição trocada à mão nesta posição ("Trocar por decíduo/permanente"): o dente escolhido aparece
    // por inteiro, mesmo que a idade diga que ele ainda não nasceu ou já caiu.
    const escolhidoPeloUsuario = decNumero !== null && denticaoOverrides[String(permNumero)] !== undefined;
    const naoErupcionado =
      !cronologia.denteVisivelNaIdade(numero) &&
      !temRegistro &&
      !selecionado &&
      !escolhidoPeloUsuario &&
      Boolean(dataNascimento);
    const protese = proteses.get(numero);
    const ponte = pontes.get(numero);
    const [vizinhoEsq, vizinhoDir] = vizinhosNaTela(numero);
    const ausenteComImplante = ausente && (statusImplanteDoDente(numero) !== null || ponte !== undefined || protese !== undefined);

    // Uma só linha de números, entre as arcadas: a numeração fica embaixo do dente
    // de cima e o dente de baixo da mesma posição não repete o número. Só repete
    // quando a dentição difere (ex.: decíduo embaixo e permanente em cima).
    // Posição trocada à mão (decíduo <-> permanente): muda só a aparência, o número mostrado continua
    // sendo o da posição (ex.: 1). Fora disso, o decíduo mostra o número inteiro (ex.: 61).
    const rotuloDe = (n: number, trocadoAMao: boolean) => (n >= 51 && !trocadoAMao ? String(n) : String(n % 10));
    const rotulo = rotuloDe(numero, escolhidoPeloUsuario);
    let numeroProprioNaLinha = true;
    if (isInferior) {
      const permCima = permNumero >= 40 ? permNumero - 30 : permNumero - 10;
      const decCima = decNumero === null ? null : decNumero >= 80 ? decNumero - 30 : decNumero - 10;
      const cimaTrocado = decCima !== null && denticaoOverrides[String(permCima)] !== undefined;
      numeroProprioNaLinha = rotuloDe(numeroAtivoNaPosicao(permCima, decCima), cimaTrocado) !== rotulo;
    }

    return {
      ausente,
      selecionado,
      naoErupcionado,
      protese: protese && { tipo: protese.tipo, status: protese.status, totalRealizada: protese.totalRealizada },
      ponte: ponte && { status: ponte.status },
      ausenteComImplante,
      marcadoAusente: isMarcadoAusente(numero),
      extraidoRealizado: extracoesDoDente(numero).some((r) => r.status === 'REALIZADO'),
      visual: analisarProcedimentosVisuais(numero),
      corRaiz: getCorRaizAnatomica(),
      corX: corDoXExtracao(numero),
      cores: {
        Oclusal: getCorFace(numero, 'Oclusal'),
        Vestibular: getCorFace(numero, 'Vestibular'),
        Lingual: getCorFace(numero, 'Lingual'),
        Mesial: getCorFace(numero, 'Mesial'),
        Distal: getCorFace(numero, 'Distal'),
      },
      ligaEsquerda: mesmaPonte(ponte, vizinhoEsq ? pontes.get(vizinhoEsq) : undefined),
      ligaDireita: mesmaPonte(ponte, vizinhoDir ? pontes.get(vizinhoDir) : undefined),
      ligaBaseEsq: mesmaPonte(protese, vizinhoEsq ? proteses.get(vizinhoEsq) : undefined),
      ligaBaseDir: mesmaPonte(protese, vizinhoDir ? proteses.get(vizinhoDir) : undefined),
      outros: outrosProcedimentos(numero),
      alteracoes: analiseDe(numero).alteracoes,
      numeroProprioNaLinha,
      rotulo,
    };
  }

  // As ações vão para o <Dente> com identidade estável (chamam sempre a versão mais recente).
  // Seleção múltipla: arrastar um retângulo sobre a arcada seleciona todos os dentes que ele toca.
  const [selecaoMultipla, setSelecaoMultipla] = useState(false);
  const [retanguloSelecao, setRetanguloSelecao] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null);
  const arrastouRef = useRef(false);

  // Limpa a seleção (dentes e faces) e solta o dente em foco.
  function desfazerSelecao() {
    setDentesSelecionados([]);
    setFacesSelecionadas([]);
    onSelecionarDenteFocado?.(null);
  }

  function iniciarArrasto(e: React.PointerEvent<HTMLDivElement>) {
    if (!selecaoMultipla || e.button !== 0) return;
    const inicio = { x: e.clientX, y: e.clientY };
    const somar = e.shiftKey || e.ctrlKey || e.metaKey;
    const baseAtual = dentesSelecionados;
    arrastouRef.current = false;

    const mover = (ev: PointerEvent) => {
      if (!arrastouRef.current && Math.hypot(ev.clientX - inicio.x, ev.clientY - inicio.y) < 5) return;
      arrastouRef.current = true;
      setRetanguloSelecao({ x1: inicio.x, y1: inicio.y, x2: ev.clientX, y2: ev.clientY });
    };
    const soltar = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', mover);
      window.removeEventListener('pointerup', soltar);
      window.removeEventListener('pointercancel', soltar);
      setRetanguloSelecao(null);
      if (!arrastouRef.current) return;
      const esq = Math.min(inicio.x, ev.clientX);
      const dir = Math.max(inicio.x, ev.clientX);
      const topo = Math.min(inicio.y, ev.clientY);
      const base = Math.max(inicio.y, ev.clientY);
      const tocados = Array.from(document.querySelectorAll<HTMLElement>('[data-dente]'))
        .filter((el) => {
          const r = el.getBoundingClientRect();
          return r.right >= esq && r.left <= dir && r.bottom >= topo && r.top <= base;
        })
        .map((el) => Number(el.dataset.dente));
      if (tocados.length === 0) return;
      const lista = somar ? Array.from(new Set(baseAtual.concat(tocados))) : tocados;
      setDentesSelecionados(lista);
      setFacesSelecionadas(Array.of('Dente Inteiro'));
      sincronizarProcedimentoPorDenteEFaces(lista, Array.of('Dente Inteiro'));
      onSelecionarDenteFocado?.(lista[lista.length - 1]);
    };
    window.addEventListener('pointermove', mover);
    window.addEventListener('pointerup', soltar);
    window.addEventListener('pointercancel', soltar);
  }

  const [painelRaiz, setPainelRaiz] = useState<PainelRaizAberto | null>(null);
  const acoesRef = useRef<AcoesDente>({ selecionar: () => {}, alternarFace: () => {}, restaurarAusente: () => {}, abrirMenu: () => {}, abrirRaiz: () => {} });
  useEffect(() => {
    acoesRef.current = {
      selecionar: toggleDenteInteiro,
      alternarFace: toggleFace,
      restaurarAusente: restaurarDenteAusente,
      abrirMenu: (p) => setMenuDente(p),
      abrirRaiz: (dente, x, y) => setPainelRaiz({ dente, x, y }),
    };
  });
  const [acoesDente] = useState<AcoesDente>(() => ({
    selecionar: (n) => acoesRef.current.selecionar(n),
    alternarFace: (n, f) => acoesRef.current.alternarFace(n, f),
    restaurarAusente: (n) => acoesRef.current.restaurarAusente(n),
    abrirMenu: (p) => acoesRef.current.abrirMenu(p),
    abrirRaiz: (n, x, y) => acoesRef.current.abrirRaiz(n, x, y),
  }));

  // Desfaz as trocas de dentição feitas à mão: cada posição volta a seguir a idade e os registros.
  async function restaurarDenticaoPadrao() {
    const { error } = await salvarDenticaoOverrides(pacienteId, {});
    if (error) return avisar.erro('Não foi possível restaurar a dentição: ' + error.message);
    onAtualizar();
  }

  function renderDenteAnatomico(
    numero: number,
    isInferior: boolean,
    permNumero: number = numero,
    decNumero: number | null = null
  ) {
    const d = dadosDoDente(numero, isInferior, permNumero, decNumero);
    return (
      <div key={numero} data-dente={numero} className="min-w-0">
      <Dente
        numero={numero}
        isInferior={isInferior}
        permNumero={permNumero}
        decNumero={decNumero}
        d={d}
        chave={JSON.stringify(d)}
        acoes={acoesDente}
      />
      </div>
    );
  }


  const registrosVisiveis = todosRegistros.filter(
    (r) => !r.procedimento.toLowerCase().includes('dente ausente / removido')
  );

  return (
    <div className="flex flex-col lg:h-full gap-2 baixa:gap-1 w-full lg:overflow-y-auto">
      <CondicoesBoca pacienteId={pacienteId} registros={todosRegistros} onAtualizar={onAtualizar} />

      {/* ARCADA DENTÁRIA ÚNICA (dentição decidida por posição, ver numeroAtivoNaPosicao) */}
      <div className="w-full shrink-0">
        <div className="mx-auto mb-1 flex w-full max-w-[889px] baixa:max-w-[649px] items-center justify-end gap-2">
          {selecaoMultipla && (
            <span className="text-xs text-slate-500">
              Arraste sobre os dentes para selecionar (Shift soma à seleção)
            </span>
          )}
          {dentesSelecionados.length > 0 && (
            <button
              type="button"
              onClick={desfazerSelecao}
              title="Limpar os dentes e faces selecionados"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-bold text-slate-600 transition hover:bg-slate-50"
            >
              <XCircle size={14} />
              Desfazer seleção
              <span className="rounded-full bg-violet-100 px-1.5 text-[11px] font-bold text-violet-700">
                {dentesSelecionados.length}
              </span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setSelecaoMultipla((v) => !v)}
            aria-pressed={selecaoMultipla}
            title="Selecionar vários dentes arrastando um retângulo"
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-bold transition ${
              selecaoMultipla
                ? 'border-marca-600 bg-marca-600 text-white'
                : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            <BoxSelect size={14} />
            Seleção múltipla
          </button>
        </div>
        <DefsOverlaysClinicos />
        {/* Moldura fixa em volta da arcada, sem sobra dos lados, com fundo azul-acinzentado suave:
            contrasta com o marfim dos dentes, com as faces brancas e com as cores de status.
            Largura máxima = 16 colunas de 52 px (37 px em janela baixa) + espaços entre as colunas
            (14 x 2 px) e na linha média (2 x 6 px + 1 px). Com a coluna limitada, o dente cresce junto com ela e os vizinhos
            continuam próximos (ver LARGURA_UTIL no Dente.tsx). */}
        <div
          onPointerDown={iniciarArrasto}
          onClickCapture={(e) => {
            if (arrastouRef.current) {
              e.stopPropagation();
              e.preventDefault();
              arrastouRef.current = false;
            }
          }}
          className={`w-full max-w-[889px] baixa:max-w-[649px] mx-auto rounded-lg border border-slate-200 bg-slate-100 px-2 py-1 baixa:py-0.5 flex flex-col space-y-0 ${
            selecaoMultipla ? 'cursor-crosshair select-none touch-none' : ''
          }`}
        >
          <div className="w-full grid grid-cols-[1fr_auto_1fr] items-start gap-1.5">
            <div className="grid grid-cols-8 gap-0.5 w-full">
              {POS_SUP_DIR.map(({ permNumero, decNumero }) =>
                renderDenteAnatomico(numeroAtivoNaPosicao(permNumero, decNumero), false, permNumero, decNumero)
              )}
            </div>
            <div className="h-12 baixa:h-6 w-px bg-transparent"></div>
            <div className="grid grid-cols-8 gap-0.5 w-full">
              {POS_SUP_ESQ.map(({ permNumero, decNumero }) =>
                renderDenteAnatomico(numeroAtivoNaPosicao(permNumero, decNumero), false, permNumero, decNumero)
              )}
            </div>
          </div>

          <div className="w-full grid grid-cols-[1fr_auto_1fr] items-start gap-1.5">
            <div className="grid grid-cols-8 gap-0.5 w-full">
              {POS_INF_DIR.map(({ permNumero, decNumero }) =>
                renderDenteAnatomico(numeroAtivoNaPosicao(permNumero, decNumero), true, permNumero, decNumero)
              )}
            </div>
            <div className="h-12 baixa:h-6 w-px bg-transparent"></div>
            <div className="grid grid-cols-8 gap-0.5 w-full">
              {POS_INF_ESQ.map(({ permNumero, decNumero }) =>
                renderDenteAnatomico(numeroAtivoNaPosicao(permNumero, decNumero), true, permNumero, decNumero)
              )}
            </div>
          </div>
        </div>
      </div>

      {/* ÁREA INFERIOR (como no EasyDental): formulário compacto e, embaixo, o histórico do
          dente ocupando o espaço que sobra, com rolagem só dentro dele. */}
      <div className="flex-1 min-h-0 lg:min-h-[240px] flex flex-col gap-1 lg:overflow-y-auto pr-0.5">
        <FormularioProcedimento
          form={formulario}
          selecao={selecao}
          bocaToda={bocaToda}
          mostrarFormulario={mostrarFormulario}
          catalogoProcedimentos={catalogoProcedimentos}
          profissionaisAtivos={profissionaisAtivos}
          filtrarProcedimentos={filtrarProcedimentos}
          escolherProcedimento={escolherProcedimento}
          onSubmit={handleAdicionarProcedimento}
          onSelecionarDenteFocado={onSelecionarDenteFocado}
        />

        <HistoricoDente
          registros={registrosVisiveis}
          dentesSelecionados={dentesSelecionados}
          denteFocado={denteFocado}
          setDentesSelecionados={setDentesSelecionados}
          setFacesSelecionadas={setFacesSelecionadas}
          onSelecionarDenteFocado={onSelecionarDenteFocado}
          onAbrirDetalhes={onAbrirDetalhes}
          onAbrirEtapas={onAbrirEtapas}
          onEditar={onEditar}
          onMarcarAusente={
            !bocaToda && dentesSelecionados.some((d) => !isDenteAusente(d))
              ? () => marcarDentesComoAusentes()
              : undefined
          }
          setMenuProcedimento={setMenuProcedimento}
          alterarStatusItem={alterarStatusItem}
          excluirRegistro={excluirRegistro}
        />
      </div>

      <MenuAcoesProcedimento
        menu={menuProcedimento}
        onFechar={fecharMenuProcedimento}
        onEditar={onEditar}
        onDetalhes={onAbrirDetalhes}
        onEtapas={onAbrirEtapas}
        onStatus={alterarStatusItem}
        onExcluir={async (reg) => {
          if (await confirmar('Deseja remover este procedimento do prontuário?', { perigo: true })) excluirRegistro(reg.id);
        }}
      />

      {retanguloSelecao && (
        <div
          aria-hidden
          className="pointer-events-none fixed z-50 border border-sky-500 bg-sky-500/15"
          style={{
            left: Math.min(retanguloSelecao.x1, retanguloSelecao.x2),
            top: Math.min(retanguloSelecao.y1, retanguloSelecao.y2),
            width: Math.abs(retanguloSelecao.x2 - retanguloSelecao.x1),
            height: Math.abs(retanguloSelecao.y2 - retanguloSelecao.y1),
          }}
        />
      )}

      <PainelRaiz painel={painelRaiz} salvando={salvando} onFechar={() => setPainelRaiz(null)} onLancar={lancarDaRaiz} />

      <MenuContextoDente
        menu={menuDente}
        onFechar={fecharMenuDente}
        onMarcarAusente={(numero) => marcarDentesComoAusentes([numero])}
        onRestaurar={restaurarDenteAusente}
        onAlteracao={registrarAlteracao}
        onTrocarDenticao={trocarDenticaoPosicao}
        temTrocasDeDenticao={Object.keys(denticaoOverrides).length > 0}
        onRestaurarDenticaoPadrao={restaurarDenticaoPadrao}
      />
    </div>
  );
}
