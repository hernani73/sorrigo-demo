'use client';

import { useState, useEffect, useMemo, useCallback, type Dispatch, type MouseEvent as ReactMouseEvent, type SetStateAction } from 'react';
import { supabase } from '@/lib/supabase';
import {
  type Agendamento,
  conflitoDeHorario,
  formatarDataISO,
  ocupaHorario,
} from '@/lib/agenda';
import { useNomesUnidades, usePausasAgenda, usePrestadoresAgenda, useProfissionais } from '@/lib/gestao';
import { anosAoRedor, comFeriados, pausaNoHorario, pausasDoDia } from '@/lib/pausasAgenda';
import type { FaixaPausa } from '@/components/agenda/FaixasPausa';
import { useClinicaAtual } from '@/lib/useClinicaAtual';
import { anteciparConsulta, invalidarConsulta, useConsulta } from '@/lib/cacheConsultas';
import { CalendarioFiltros } from '@/components/agenda/CalendarioFiltros';
import { GradeDia, type AcoesCartao } from '@/components/agenda/GradeDia';
import { MenuContextoAgenda, type PosicaoMenu } from '@/components/agenda/MenuContextoAgenda';
import { ModalClonarAgendamento } from '@/components/agenda/ModalClonarAgendamento';
import { ModalMoverOuCopiar } from '@/components/agenda/ModalMoverOuCopiar';
import { useAcoesAgendamento } from '@/components/agenda/useAcoesAgendamento';
import { ModalNovoAgendamento } from '@/components/agenda/ModalNovoAgendamento';
import { GradeSemana, diasDaSemana } from '@/components/agenda/GradeSemana';
import { AcaoPorParametro } from '@/components/layout/AcaoPorParametro';
import { useRedimensionarAgendamento } from '@/components/agenda/useRedimensionarAgendamento';
import { useMoverAgendamento, type AlvoAgenda } from '@/components/agenda/useMoverAgendamento';
import {
  ChevronLeft,
  Copy,
  X,
  ChevronRight,
  Plus,
  Search,
  Filter,
  MessageCircle,
} from 'lucide-react';
import { avisar, confirmar } from '@/lib/avisos';
import { Carregando } from '@/components/ui/Carregando';
import { ErroConsulta } from '@/components/ui/ErroConsulta';
import { FilaWhatsApp } from '@/components/agenda/FilaWhatsApp';

const SEM_AGENDAMENTOS: Agendamento[] = [];
const chaveAgenda = (inicio: string, fim: string) => `agenda:${inicio}|${fim}`;

async function buscarAgendamentos(inicio: string, fim: string): Promise<Agendamento[]> {
  const { data: itens, error } = await supabase
    .from('agendamentos')
    .select('*, pacientes ( telefone, foto_url, email )')
    .gte('data', inicio)
    .lte('data', fim)
    .order('data', { ascending: true })
    .order('hora_inicio', { ascending: true });
  if (error) throw new Error(error.message);
  return (itens as Agendamento[]) ?? [];
}

export default function AgendaPage() {
  const clinica = useClinicaAtual();
  const [dataSelecionada, setDataSelecionada] = useState<Date>(() => new Date());
  const [mesCalendario, setMesCalendario] = useState<Date>(() => {
    const hoje = new Date();
    return new Date(hoje.getFullYear(), hoje.getMonth(), 1);
  });

  const [filtrosMobileAbertos, setFiltrosMobileAbertos] = useState(false);
  const [buscaTexto, setBuscaTexto] = useState('');

  const prestadores = usePrestadoresAgenda();
  // null = todos os prestadores (inclusive nomes antigos que já não estão no cadastro).
  const [selecaoPrestadores, setSelecaoPrestadores] = useState<string[] | null>(null);
  const prestadoresSelecionados = selecaoPrestadores ?? prestadores.map((p) => p.nome);
  const setPrestadoresSelecionados: Dispatch<SetStateAction<string[]>> = (valor) =>
    setSelecaoPrestadores((anterior) =>
      typeof valor === 'function' ? valor(anterior ?? prestadores.map((p) => p.nome)) : valor
    );
  const unidades = useNomesUnidades();
  // null = todas as unidades (inclusive nomes antigos que já não estão no cadastro).
  const [selecaoUnidades, setSelecaoUnidades] = useState<string[] | null>(null);
  const unidadesSelecionadas = selecaoUnidades ?? unidades;
  const setUnidadesSelecionadas: Dispatch<SetStateAction<string[]>> = (valor) =>
    setSelecaoUnidades((anterior) => (typeof valor === 'function' ? valor(anterior ?? unidades) : valor));

  const [modalAberto, setModalAberto] = useState(false);
  const [horaModal, setHoraModal] = useState('09:00');
  // Data do novo agendamento (na visão Semana pode ser outro dia que não o selecionado).
  const [dataModal, setDataModal] = useState<Date>(() => new Date());
  const [visao, setVisao] = useState<'DIA' | 'SEMANA'>('DIA');
  // Agendamento aguardando o horário da cópia (botão Duplicar).
  const [copiando, setCopiando] = useState<Agendamento | null>(null);
  // Soltou com o dedo: pergunta se é para mover ou copiar.
  const [escolha, setEscolha] = useState<{ item: Agendamento; alvo: AlvoAgenda } | null>(null);

  // Menu do botão direito: copiar/colar e clonar em vários dias.
  const [copiado, setCopiado] = useState<Agendamento | null>(null);
  const [menu, setMenu] = useState<PosicaoMenu | null>(null);
  const fecharMenu = useCallback(() => setMenu(null), []);
  const [clonando, setClonando] = useState<Agendamento | null>(null);

  const dataISO = useMemo(() => formatarDataISO(dataSelecionada), [dataSelecionada]);
  const diasSemana = useMemo(() => diasDaSemana(dataSelecionada), [dataSelecionada]);
  // Intervalo carregado: o dia ou a semana (segunda a domingo).
  const inicioISO = visao === 'DIA' ? dataISO : formatarDataISO(diasSemana[0]);
  const fimISO = visao === 'DIA' ? dataISO : formatarDataISO(diasSemana[6]);
  // Agendamentos do intervalo na tela, guardados por intervalo (src/lib/cacheConsultas.ts):
  // voltar a um dia já visto é instantâneo, e a lista se atualiza ao voltar para a aba.
  // 10 s: o dia antecipado pelas setas abre sem buscar de novo; mudanças de outras pessoas
  // chegam ao voltar para a aba, e as próprias recarregam na hora.
  const consulta = useConsulta(chaveAgenda(inicioISO, fimISO), () => buscarAgendamentos(inicioISO, fimISO), {
    frescoMs: 10_000,
  });
  const agendamentos = consulta.dados ?? SEM_AGENDAMENTOS;
  const carregando = consulta.dados === undefined && !consulta.erro;
  const { alterar: alterarLista, recarregar } = consulta;
  const setAgendamentos = (mudar: (lista: Agendamento[]) => Agendamento[]) =>
    alterarLista((atual) => mudar(atual ?? []));

  // Recarrega o intervalo atual (após confirmar, salvar ou excluir). Os outros intervalos
  // já vistos (ex.: a semana que contém este dia) ficam marcados para buscar de novo.
  async function carregarAgendamentos() {
    invalidarConsulta('agenda:');
    await recarregar();
  }

  // Busca com antecedência o período anterior e o seguinte: as setas abrem na hora.
  useEffect(() => {
    const passo = visao === 'SEMANA' ? 7 : 1;
    for (const delta of [passo, -passo]) {
      const ini = new Date(`${inicioISO}T12:00:00`);
      const fim = new Date(`${fimISO}T12:00:00`);
      ini.setDate(ini.getDate() + delta);
      fim.setDate(fim.getDate() + delta);
      const [a, b] = [formatarDataISO(ini), formatarDataISO(fim)];
      anteciparConsulta(chaveAgenda(a, b), () => buscarAgendamentos(a, b));
    }
  }, [inicioISO, fimISO, visao]);

  function selecionarDia(novaData: Date) {
    setDataSelecionada(novaData);
    setMesCalendario(new Date(novaData.getFullYear(), novaData.getMonth(), 1));
    setFiltrosMobileAbertos(false);
  }

  function navegarDias(delta: number) {
    const nova = new Date(dataSelecionada);
    nova.setDate(nova.getDate() + (visao === 'SEMANA' ? delta * 7 : delta));
    selecionarDia(nova);
  }

  // Pausas da agenda (almoço, férias...): faixas na grade e aviso ao marcar.
  const { pausas: pausasCadastradas } = usePausasAgenda();
  // Os feriados nacionais entram sozinhos, como fechamento do dia todo.
  const pausas = useMemo(() => comFeriados(pausasCadastradas, anosAoRedor(dataISO)), [pausasCadastradas, dataISO]);
  const { profissionais } = useProfissionais();
  const nomePorId = useMemo(() => new Map(profissionais.map((p) => [p.id, p.nome])), [profissionais]);
  const idPorNome = useMemo(() => new Map(profissionais.map((p) => [p.nome, p.id])), [profissionais]);
  const faixasDoDia = useCallback(
    (iso: string): FaixaPausa[] =>
      pausasDoDia(pausas, iso)
        .filter((t) => {
          if (t.profissional_id === null) return true;
          const nome = nomePorId.get(t.profissional_id);
          return !!nome && (selecaoPrestadores === null || selecaoPrestadores.length === 0 || selecaoPrestadores.includes(nome));
        })
        .map((t) => ({
          chave: `${t.id}-${iso}`,
          inicio: t.inicio,
          fim: t.fim,
          rotulo: t.profissional_id ? `${t.motivo} (${nomePorId.get(t.profissional_id)})` : t.motivo,
        })),
    [pausas, nomePorId, selecaoPrestadores]
  );
  const fechadosHoje = useMemo(
    () => pausasDoDia(pausas, dataISO).filter((t) => t.diaTodo),
    [pausas, dataISO]
  );
  const avisoPausa = (iso: string) => (prestador: string, hora: string, duracao: number) => {
    const t = pausaNoHorario(pausasDoDia(pausas, iso, idPorNome.get(prestador) ?? null), hora, duracao);
    return t ? (t.profissional_id ? `${t.motivo} de ${prestador}` : t.motivo) : null;
  };

  // Horário de pausa (almoço, férias...) não abre a marcação direto: pede confirmação antes.
  const [pausaConfirmada, setPausaConfirmada] = useState(false);
  function confirmarPausa(rotulo: string) {
    return confirmar(`Este horário está reservado para "${rotulo}". Só marque se o dentista autorizou. Marcar mesmo assim?`);
  }
  async function abrirNovoHorario(hora: string, data: Date = dataSelecionada) {
    const faixa = faixasDoDia(formatarDataISO(data)).find((f) => hora >= f.inicio && hora < f.fim);
    if (faixa && !(await confirmarPausa(faixa.rotulo))) return;
    setPausaConfirmada(Boolean(faixa));
    setHoraModal(hora);
    setDataModal(data);
    setModalAberto(true);
  }

  /** Pausa que a consulta passaria a ocupar (mover, colar ou esticar); null = livre. */
  function pausaPara(prestador: string, data: string, hora: string, duracao: number) {
    const t = pausaNoHorario(pausasDoDia(pausas, data, idPorNome.get(prestador) ?? null), hora, duracao);
    return t ? (t.profissional_id ? `${t.motivo} de ${prestador}` : t.motivo) : null;
  }

  function abrirDia(data: Date) {
    selecionarDia(data);
    setVisao('DIA');
  }

  const acoes = useAcoesAgendamento(carregarAgendamentos, clinica);
  const [filaWhatsApp, setFilaWhatsApp] = useState<'lembretes' | 'avaliacoes' | null>(null);

  async function alterarDuracao(item: Agendamento, duracao: number) {
    const pausaNova = ocupaHorario(item) ? pausaPara(item.prestador, item.data, item.hora_inicio.slice(0, 5), duracao) : null;
    if (pausaNova && !(await confirmarPausa(pausaNova))) return;
    const conflito = conflitoDeHorario(item, duracao, agendamentos);
    if (
      conflito &&
      !await confirmar(
        `Com ${duracao} min, "${item.paciente_nome}" passa a coincidir com "${conflito.paciente_nome}" (${conflito.hora_inicio.slice(0, 5)}). Deseja manter assim mesmo?`
      )
    ) {
      return;
    }
    // Mostra a nova duração na hora; se o banco recusar, a recarga desfaz.
    setAgendamentos((lista) =>
      lista.map((ag) => (ag.id === item.id ? { ...ag, duracao_minutos: duracao } : ag))
    );
    const { error } = await supabase
      .from('agendamentos')
      .update({ duracao_minutos: duracao })
      .eq('id', item.id);
    if (error) avisar.erro('Erro ao alterar a duração: ' + error.message);
    carregarAgendamentos();
  }

  const redimensionar = useRedimensionarAgendamento(alterarDuracao);

  // Move o agendamento para outro horário/dia, ou cria uma cópia (clone) nele.
  async function moverOuCopiar(item: Agendamento, alvo: AlvoAgenda, copiar: boolean) {
    if (!copiar && alvo.data === item.data && alvo.hora === item.hora_inicio.slice(0, 5)) return;
    const duracao = item.duracao_minutos || 30;
    const pausaNoAlvo = ocupaHorario(item) ? pausaPara(item.prestador, alvo.data, alvo.hora, duracao) : null;
    if (pausaNoAlvo && !(await confirmarPausa(pausaNoAlvo))) return;
    const conflito = ocupaHorario(item)
      ? conflitoDeHorario(
          { id: copiar ? '' : item.id, data: alvo.data, prestador: item.prestador, hora_inicio: alvo.hora },
          duracao,
          agendamentos
        )
      : undefined;
    if (
      conflito &&
      !await confirmar(
        `Às ${alvo.hora} "${item.paciente_nome}" passa a coincidir com "${conflito.paciente_nome}" (${conflito.hora_inicio.slice(0, 5)}). Deseja ${copiar ? 'copiar' : 'mover'} assim mesmo?`
      )
    ) {
      return;
    }

    if (copiar) {
      const { error } = await supabase.from('agendamentos').insert([
        {
          data: alvo.data,
          hora_inicio: alvo.hora,
          duracao_minutos: duracao,
          paciente_id: item.paciente_id ?? null,
          paciente_nome: item.paciente_nome,
          procedimento: item.procedimento,
          prestador: item.prestador,
          unidade: item.unidade,
          status: 'AGENDADO',
          cor: item.cor || '#facc15',
        },
      ]);
      if (error) avisar.erro('Erro ao copiar o agendamento: ' + error.message);
      carregarAgendamentos();
      return;
    }

    const alteracoes: Partial<Agendamento> = { data: alvo.data, hora_inicio: alvo.hora };
    // Mudou o horário: a confirmação e o lembrete antigos já não valem.
    if (item.status === 'AGENDADO' || item.status === 'CONFIRMADO') {
      Object.assign(alteracoes, {
        status: 'AGENDADO',
        confirmado_em: null,
        confirmado_por: null,
        lembrete_enviado_em: null,
        lembrete_canal: null,
      });
    }
    // Mostra a mudança na hora; se o banco recusar, a recarga desfaz.
    setAgendamentos((lista) => lista.map((ag) => (ag.id === item.id ? { ...ag, ...alteracoes } : ag)));
    const { error } = await supabase.from('agendamentos').update(alteracoes).eq('id', item.id);
    if (error) avisar.erro('Erro ao mover o agendamento: ' + error.message);
    carregarAgendamentos();
  }

  function abrirMenuContexto(e: ReactMouseEvent<HTMLElement>) {
    const alvo = e.target as HTMLElement;
    const blocoEl = alvo.closest<HTMLElement>('[data-agendamento-id]');
    const linhaEl = alvo.closest<HTMLElement>('[data-linha-hora]');
    const item = blocoEl ? agendamentos.find((ag) => ag.id === blocoEl.dataset.agendamentoId) ?? null : null;
    if (!item && !linhaEl) return; // fora da agenda: mantém o menu normal do navegador
    e.preventDefault();
    setMenu({
      x: e.clientX,
      y: e.clientY,
      item,
      hora: linhaEl?.dataset.linhaHora ?? null,
      data: linhaEl?.dataset.linhaData ?? null,
    });
  }

  const mover = useMoverAgendamento((item, alvo, { copiar, toque }) => {
    if (toque) setEscolha({ item, alvo });
    else moverOuCopiar(item, alvo, copiar);
  });

  // Clique num horário: cola a cópia (modo Duplicar) ou abre o novo agendamento.
  function colarCopia(hora: string, data: Date) {
    if (!copiando) return;
    const item = copiando;
    setCopiando(null);
    moverOuCopiar(item, { data: formatarDataISO(data), hora }, true);
  }

  useEffect(() => {
    if (!copiando) return;
    const aoTeclar = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setCopiando(null);
    };
    window.addEventListener('keydown', aoTeclar);
    return () => window.removeEventListener('keydown', aoTeclar);
  }, [copiando]);

  const agendamentosFiltrados = useMemo(() => {
    return agendamentos.filter((ag) => {
      if (visao === 'DIA' && ag.data !== dataISO) return false;
      const matchPrestador =
        selecaoPrestadores === null ||
        selecaoPrestadores.length === 0 ||
        selecaoPrestadores.includes(ag.prestador);
      const matchUnidade =
        selecaoUnidades === null || selecaoUnidades.length === 0 || selecaoUnidades.includes(ag.unidade);
      const matchTexto =
        !buscaTexto.trim() ||
        ag.paciente_nome.toLowerCase().includes(buscaTexto.toLowerCase()) ||
        (ag.procedimento ?? '').toLowerCase().includes(buscaTexto.toLowerCase());

      return matchPrestador && matchUnidade && matchTexto;
    });
  }, [agendamentos, selecaoPrestadores, selecaoUnidades, buscaTexto, visao, dataISO]);

  // Durante o arraste da borda, a grade mostra a duração nova antes de salvar.
  const agendamentosNaGrade = redimensionar.comPrevia(agendamentosFiltrados);

  // Pendências do dia: consultas sem confirmação e desmarcadas pelo paciente.
  const pendencias = useMemo(() => {
    const consultas = agendamentosFiltrados.filter((ag) => !(ag.procedimento ?? '').startsWith('COMPROMISSO'));
    return {
      semConfirmacao: consultas.filter((ag) => ag.status === 'AGENDADO').length,
      semLembrete: consultas.filter((ag) => ag.status === 'AGENDADO' && !ag.lembrete_enviado_em).length,
      desmarcados: consultas.filter((ag) => ag.status === 'DESMARCADO').length,
    };
  }, [agendamentosFiltrados]);

  const dataFormatadaCabecalho = useMemo(() => {
    if (visao === 'SEMANA') {
      const [ini, fim] = [diasSemana[0], diasSemana[6]];
      const fimTexto = fim.toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' });
      const iniTexto =
        ini.getMonth() === fim.getMonth()
          ? String(ini.getDate())
          : ini.toLocaleDateString('pt-BR', { day: 'numeric', month: 'long' });
      return `Semana de ${iniTexto} a ${fimTexto}`;
    }
    return dataSelecionada.toLocaleDateString('pt-BR', {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
      year: 'numeric',
    });
  }, [dataSelecionada, visao, diasSemana]);
  const acoesCartao: AcoesCartao = {
    ...acoes,
    onArrastar: mover.iniciar,
    onDuplicar: setCopiando,
  };

  return (
    <div className="flex flex-col lg:flex-row bg-white min-h-full" onContextMenu={abrirMenuContexto}>
      <AcaoPorParametro onAcao={() => abrirNovoHorario('09:00')} />
      <div className="lg:hidden bg-slate-50 border-b border-slate-200 p-3 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setFiltrosMobileAbertos((prev) => !prev)}
          className="inline-flex items-center gap-1.5 bg-white border border-slate-300 text-slate-700 text-xs font-bold px-3 py-2 rounded-lg shadow-2xs"
        >
          <Filter size={18} className="text-marca-700" />
          {filtrosMobileAbertos ? 'Ocultar Calendário' : 'Calendário e Filtros'}
        </button>

        <button
          type="button"
          onClick={() => abrirNovoHorario('09:00')}
          className="inline-flex items-center gap-1 bg-marca-600 hover:bg-marca-700 text-white text-xs font-bold px-3.5 py-2 rounded-lg shadow-xs transition"
        >
          <Plus size={19} /> Novo Agendamento
        </button>
      </div>

      <CalendarioFiltros
        dataISO={dataISO}
        mesCalendario={mesCalendario}
        setMesCalendario={setMesCalendario}
        onSelecionarDia={selecionarDia}
        onAgendar={() => abrirNovoHorario('09:00')}
        visivelMobile={filtrosMobileAbertos}
        prestadores={prestadores}
        prestadoresSelecionados={prestadoresSelecionados}
        setPrestadoresSelecionados={setPrestadoresSelecionados}
        unidades={unidades}
        unidadesSelecionadas={unidadesSelecionadas}
        setUnidadesSelecionadas={setUnidadesSelecionadas}
      />
      <div className="flex-1 min-w-0 flex flex-col">
        <div className="bg-white border-b border-slate-200 px-4 py-3 flex flex-wrap items-center gap-x-4 gap-y-2.5">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => selecionarDia(new Date())}
              className="text-xs font-semibold text-slate-700 border border-slate-300 hover:bg-slate-50 px-3 py-1.5 rounded-lg transition"
            >
              Hoje
            </button>
            <button
              type="button"
              onClick={() => navegarDias(-1)}
              aria-label={visao === 'SEMANA' ? 'Semana anterior' : 'Dia anterior'}
              className="p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800 rounded-lg transition"
              title={visao === 'SEMANA' ? 'Semana anterior' : 'Dia anterior'}
            >
              <ChevronLeft size={21} />
            </button>
            <button
              type="button"
              onClick={() => navegarDias(1)}
              aria-label={visao === 'SEMANA' ? 'Próxima semana' : 'Próximo dia'}
              className="p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800 rounded-lg transition"
              title={visao === 'SEMANA' ? 'Próxima semana' : 'Próximo dia'}
            >
              <ChevronRight size={21} />
            </button>
          </div>

          <h2 className={`text-sm sm:text-base font-semibold text-slate-800 ${visao === 'DIA' ? 'capitalize' : ''}`}>
            {dataFormatadaCabecalho}
          </h2>

          <div className="flex items-center gap-2 ml-auto w-full sm:w-auto">
            <button
              type="button"
              onClick={() => setFilaWhatsApp('lembretes')}
              className="inline-flex shrink-0 items-center gap-1 border border-emerald-600 text-emerald-700 hover:bg-emerald-50 text-xs font-bold px-3 py-1.5 rounded-lg transition"
            >
              <MessageCircle size={18} /> WhatsApp do dia
            </button>
            <div className="relative flex-1 sm:w-56">
              <Search size={18} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                id="filtrar-agendamentos"
                type="text"
                value={buscaTexto}
                onChange={(e) => setBuscaTexto(e.target.value)}
                aria-label="Filtrar agendamentos exibidos"
                placeholder="Filtrar agendamentos..."
                className="w-full bg-slate-50 border border-slate-200 rounded-lg pl-8 pr-3 py-1.5 text-xs focus:outline-none focus:bg-white focus:border-marca-400"
              />
            </div>
            <div className="flex p-0.5 rounded-lg bg-slate-100 text-xs font-semibold">
              {(['DIA', 'SEMANA'] as const).map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setVisao(v)}
                  aria-pressed={visao === v}
                  className={`px-3 py-1 rounded-md transition ${
                    visao === v ? 'bg-white text-marca-700 shadow-sm' : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {v === 'DIA' ? 'Dia' : 'Semana'}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="bg-slate-50/70 border-b border-slate-200 px-4 py-1.5 flex flex-wrap items-center gap-2 text-[13px]">
          <span className="font-semibold text-slate-600">{agendamentosFiltrados.length} agendamento(s)</span>
          {pendencias.semConfirmacao > 0 && (
            <span
              className="inline-flex items-center gap-1 bg-amber-100 text-amber-800 px-2 py-0.5 rounded-full font-semibold"
              title={`${pendencias.semLembrete} ainda sem lembrete enviado`}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
              {pendencias.semConfirmacao} sem confirmação
            </span>
          )}
          {pendencias.desmarcados > 0 && (
            <span className="inline-flex items-center gap-1 bg-rose-100 text-rose-700 px-2 py-0.5 rounded-full font-semibold">
              <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
              {pendencias.desmarcados} desmarcado(s)
            </span>
          )}
        </div>
        {copiando && (
          <div className="bg-marca-50 border-b border-marca-200 px-4 py-2 flex items-center gap-2 text-[13px] text-marca-800">
            <Copy size={16} className="shrink-0" />
            <span className="flex-1 min-w-0">
              Toque no horário (em qualquer dia) para colar a cópia de{' '}
              <strong className="truncate">{copiando.paciente_nome}</strong>.
            </span>
            <button
              type="button"
              onClick={() => setCopiando(null)}
              className="inline-flex items-center gap-1 font-bold bg-white border border-marca-300 px-2 py-1 rounded-lg shrink-0"
            >
              <X size={14} /> Cancelar
            </button>
          </div>
        )}
        {consulta.erro && consulta.dados !== undefined && (
          <div className="border-b border-slate-200 p-3">
            <ErroConsulta
              mensagem={`Não foi possível atualizar a agenda: ${consulta.erro}`}
              onTentar={() => void consulta.recarregar()}
              carregando={consulta.carregando}
              compacto
            />
          </div>
        )}
        {consulta.erro && consulta.dados === undefined ? (
          <div className="p-4">
            <ErroConsulta
              mensagem={`Não foi possível carregar a agenda: ${consulta.erro}`}
              onTentar={() => void consulta.recarregar()}
              carregando={consulta.carregando}
            />
          </div>
        ) : visao === 'SEMANA' ? (
          carregando ? (
            <Carregando texto="Carregando semana..." className="p-8 text-center text-sm text-slate-400" />
          ) : (
            <GradeSemana
              dataSelecionada={dataSelecionada}
              agendamentos={agendamentosNaGrade}
              onAbrirDia={abrirDia}
              onNovoHorario={(data, hora) => (copiando ? colarCopia(hora, data) : abrirNovoHorario(hora, data))}
              onMover={mover.iniciar}
              moverArrastandoId={mover.arrastandoId}
              modoCopia={Boolean(copiando)}
              onRedimensionar={redimensionar.iniciar}
              arrastandoId={redimensionar.arrastandoId}
              faixasDoDia={faixasDoDia}
            />
          )
        ) : (
        <div className="flex-1 overflow-y-auto">
          {carregando ? (
            <Carregando texto="Carregando agenda..." className="p-8 text-center text-sm text-slate-400" />
          ) : (
            <>
            {fechadosHoje.length > 0 && (
              <div className="m-2 rounded-lg border border-slate-300 bg-slate-100 px-3 py-2 text-sm text-slate-700">
                <strong>Agenda fechada o dia todo:</strong>{' '}
                {fechadosHoje
                  .map((t) => (t.profissional_id ? `${t.motivo} (${nomePorId.get(t.profissional_id) ?? 'dentista'})` : `${t.motivo} (clínica toda)`))
                  .join(', ')}
              </div>
            )}
            <GradeDia
              dataISO={dataISO}
              agendamentos={agendamentosNaGrade}
              modoCopia={Boolean(copiando)}
              onClicarHorario={(hora) => (copiando ? colarCopia(hora, dataSelecionada) : abrirNovoHorario(hora))}
              acoes={acoesCartao}
              moverArrastandoId={mover.arrastandoId}
              onRedimensionar={redimensionar.iniciar}
              arrastandoId={redimensionar.arrastandoId}
              faixas={faixasDoDia(dataISO)}
            />
            </>
          )}
        </div>
        )}
      </div>
      {mover.arrasto && (
        <div
          style={{
            left: mover.arrasto.x + 14,
            top: mover.arrasto.y + 14,
            backgroundColor: mover.arrasto.item.cor || '#fef08a',
          }}
          className="fixed z-[70] pointer-events-none max-w-[14rem] truncate rounded-lg border border-black/20 px-2.5 py-1.5 text-xs font-bold text-slate-900 shadow-lg"
        >
          {mover.arrasto.copiar && <Copy size={13} className="inline mr-1 -mt-0.5" />}
          {mover.arrasto.item.hora_inicio.slice(0, 5)} {mover.arrasto.item.paciente_nome}
        </div>
      )}
      {menu && (
        <MenuContextoAgenda
          menu={menu}
          copiado={copiado}
          onFechar={fecharMenu}
          onCopiar={setCopiado}
          onClonar={setClonando}
          onColar={(item, alvo) => moverOuCopiar(item, alvo, true)}
          onNovo={abrirNovoHorario}
        />
      )}
      {clonando && (
        <ModalClonarAgendamento
          item={clonando}
          onFechar={() => setClonando(null)}
          onClonado={() => {
            setClonando(null);
            carregarAgendamentos();
          }}
        />
      )}
      {escolha && (
        <ModalMoverOuCopiar
          item={escolha.item}
          alvo={escolha.alvo}
          onFechar={() => setEscolha(null)}
          onEscolher={(copiar) => {
            const { item, alvo } = escolha;
            setEscolha(null);
            moverOuCopiar(item, alvo, copiar);
          }}
        />
      )}
      {filaWhatsApp && (
        <FilaWhatsApp
          inicial={filaWhatsApp}
          linkAvaliacao={acoes.linkAvaliacao}
          onEnviarLembrete={async (item) => acoes.onWhatsApp(item)}
          onPedirAvaliacao={acoes.onPedirAvaliacao}
          onFechar={() => setFilaWhatsApp(null)}
          onMudou={carregarAgendamentos}
        />
      )}
      {modalAberto && (
        <ModalNovoAgendamento
          data={dataModal}
          dataISO={formatarDataISO(dataModal)}
          horaInicial={horaModal}
          agendamentosDoDia={agendamentos.filter(
            (ag) => ag.data === formatarDataISO(dataModal) && ocupaHorario(ag)
          )}
          prestadores={prestadores}
          unidades={unidades}
          avisoPausa={pausaConfirmada ? undefined : avisoPausa(formatarDataISO(dataModal))}
          onFechar={() => setModalAberto(false)}
          onSalvo={() => {
            setModalAberto(false);
            carregarAgendamentos();
          }}
        />
      )}
    </div>
  );
}
