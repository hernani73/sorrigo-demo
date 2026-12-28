'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { BellRing, Building2, Calendar as CalendarIcon, Check, Clock, User, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import {
  type Agendamento,
  type PacienteResumo,
  HORARIOS_GRADE,
  OPCOES_COMPROMISSO,
  OPCOES_PACIENTE,
  horaParaMinutos,
} from '@/lib/agenda';
import { ImgPrivada } from '@/components/ArquivoPrivado';
import { avisar, confirmar } from '@/lib/avisos';
import { Modal } from '@/components/ui/Modal';

interface ModalNovoAgendamentoProps {
  data: Date;
  dataISO: string;
  horaInicial: string;
  /** Agendamentos já existentes no dia, para avisar sobre conflito de horário. */
  agendamentosDoDia: Agendamento[];
  /** Profissionais ativos (cadastro). */
  prestadores: { nome: string; cor: string }[];
  unidades: string[];
  /** Paciente já escolhido (ex.: agendar a avaliação de um lead do CRM). */
  pacienteInicial?: { id: string | null; nome: string };
  /** Diz se o horário cai numa pausa da agenda (ex.: "Almoço"); null = livre. */
  avisoPausa?: (prestador: string, hora: string, duracao: number) => string | null;
  onFechar: () => void;
  onSalvo: () => void;
}

/**
 * Formulário de novo agendamento (paciente ou compromisso).
 * O estado vive aqui: cada abertura do modal começa com o formulário limpo.
 */
export function ModalNovoAgendamento({
  data,
  dataISO,
  horaInicial,
  agendamentosDoDia,
  prestadores,
  unidades,
  pacienteInicial,
  avisoPausa,
  onFechar,
  onSalvo,
}: ModalNovoAgendamentoProps) {
  const [categoriaModal, setCategoriaModal] = useState<'paciente' | 'compromisso'>('paciente');
  const [horaModal, setHoraModal] = useState(horaInicial);
  const [pacienteNome, setPacienteNome] = useState(pacienteInicial?.nome ?? '');
  const [pacienteIdSelecionado, setPacienteIdSelecionado] = useState<string | null>(
    pacienteInicial?.id ?? null
  );
  const [sugestoesPacientes, setSugestoesPacientes] = useState<PacienteResumo[]>([]);
  const [mostrarSugestoes, setMostrarSugestoes] = useState(false);
  const [buscandoPacientes, setBuscandoPacientes] = useState(false);

  const [assuntoCompromisso, setAssuntoCompromisso] = useState('');
  const [procedimento, setProcedimento] = useState('Avaliação / Consulta');
  const [prestadorModal, setPrestadorModal] = useState(() => prestadores.at(0)?.nome ?? '');
  const [unidadeModal, setUnidadeModal] = useState(() => unidades.at(0) ?? '');
  const [duracaoModal, setDuracaoModal] = useState(30);
  const [salvando, setSalvando] = useState(false);

  const buscaSugestoesAtiva =
    categoriaModal === 'paciente' &&
    pacienteNome.trim().length >= 2 &&
    !pacienteIdSelecionado;
  const sugestoesVisiveis = buscaSugestoesAtiva ? sugestoesPacientes : [];

  useEffect(() => {
    const termo = pacienteNome.trim();

    if (!buscaSugestoesAtiva) return;

    let ativo = true;
    const timer = setTimeout(async () => {
      setBuscandoPacientes(true);
      const { data, error } = await supabase
        .from('pacientes')
        .select('id, nome, telefone, cpf, foto_url')
        .is('arquivado_em', null)
        .ilike('nome', `%${termo}%`)
        .order('nome', { ascending: true })
        .limit(8);

      if (!ativo) return;
      setBuscandoPacientes(false);

      if (!error && data) {
        setSugestoesPacientes(data as PacienteResumo[]);
        setMostrarSugestoes(true);
      }
    }, 250);

    return () => {
      ativo = false;
      clearTimeout(timer);
      setBuscandoPacientes(false);
    };
  }, [pacienteNome, buscaSugestoesAtiva]);

  function alternarCategoriaModal(novaCategoria: 'paciente' | 'compromisso') {
    setCategoriaModal(novaCategoria);
    if (novaCategoria === 'paciente') {
      setProcedimento(OPCOES_PACIENTE[0].label);
      setDuracaoModal(OPCOES_PACIENTE[0].duracao);
    } else {
      setPacienteNome('');
      setPacienteIdSelecionado(null);
      setProcedimento(OPCOES_COMPROMISSO[0].label);
      setDuracaoModal(OPCOES_COMPROMISSO[0].duracao);
    }
  }

  function handleProcedimentoChange(valor: string) {
    setProcedimento(valor);
    const lista = categoriaModal === 'paciente' ? OPCOES_PACIENTE : OPCOES_COMPROMISSO;
    const item = lista.find((op) => op.label === valor);
    if (item) {
      setDuracaoModal(item.duracao);
    }
  }

  function selecionarPacienteCadastrado(pac: PacienteResumo) {
    setPacienteNome(pac.nome);
    setPacienteIdSelecionado(pac.id);
    setMostrarSugestoes(false);
    setSugestoesPacientes([]);
  }

  async function handleSalvarAgendamento(e: FormEvent) {
    e.preventDefault();

    if (categoriaModal === 'paciente' && !pacienteNome.trim()) return;
    if (!prestadorModal) {
      avisar.info('Cadastre um profissional em Cadastros antes de agendar.');
      return;
    }

    const novoInicio = horaParaMinutos(horaModal);
    const novoFim = novoInicio + duracaoModal;

    const conflito = agendamentosDoDia.find((ag) => {
      if (ag.prestador !== prestadorModal) return false;
      const agInicio = horaParaMinutos(ag.hora_inicio);
      const agFim = agInicio + (ag.duracao_minutos || 30);
      return novoInicio < agFim && novoFim > agInicio;
    });

    const pausa = categoriaModal === 'paciente' ? avisoPausa?.(prestadorModal, horaModal, duracaoModal) : null;
    if (pausa) {
      const confirmou = await confirmar(`Atenção: este horário está reservado para "${pausa}". Deseja agendar mesmo assim?`);
      if (!confirmou) return;
    }

    if (conflito) {
      const confirmou = await confirmar(
        `Atenção: Este horário entra em conflito com "${conflito.paciente_nome}" (${conflito.hora_inicio.slice(0, 5)}). Deseja agendar mesmo assim?`
      );
      if (!confirmou) return;
    }

    setSalvando(true);

    const listaOpcoes = categoriaModal === 'paciente' ? OPCOES_PACIENTE : OPCOES_COMPROMISSO;
    const opcaoSelecionada = listaOpcoes.find((op) => op.label === procedimento);

    const tituloFinal =
      categoriaModal === 'paciente'
        ? pacienteNome.trim()
        : assuntoCompromisso.trim()
        ? `${procedimento} (${assuntoCompromisso.trim()})`
        : procedimento;

    const procedimentoFinal =
      categoriaModal === 'paciente'
        ? procedimento.trim()
        : `COMPROMISSO • ${procedimento}`;

    const novoRegistro = {
      data: dataISO,
      hora_inicio: horaModal,
      duracao_minutos: duracaoModal,
      paciente_id: categoriaModal === 'paciente' ? pacienteIdSelecionado : null,
      paciente_nome: tituloFinal,
      procedimento: procedimentoFinal,
      prestador: prestadorModal,
      unidade: unidadeModal,
      status: 'AGENDADO',
      cor: opcaoSelecionada?.cor || '#facc15',
    };

    const { error } = await supabase.from('agendamentos').insert([novoRegistro]);
    setSalvando(false);

    if (error) {
      avisar.erro(
        'Não foi possível salvar no Supabase (verifique se a coluna "paciente_id" permite valores nulos): ' +
          error.message
      );
      return;
    }

    onSalvo();
  }

  return (
    <Modal onFechar={onFechar} rotulo="Novo agendamento" className="fixed inset-0 bg-black/40 flex items-center justify-center p-4 z-50">
      <div className="bg-white rounded-xl border border-slate-200 shadow-lg w-full max-w-md overflow-visible">
        <div className="bg-marca-600 text-white px-4 py-3 flex items-center justify-between rounded-t-xl">
          <span className="font-bold text-sm flex items-center gap-2">
            <CalendarIcon size={20} />
            {categoriaModal === 'paciente' ? 'Agendar Paciente' : 'Agendar Compromisso'} (
            {data.toLocaleDateString('pt-BR')} às {horaModal})
          </span>
          <button
            type="button"
            onClick={onFechar}
            className="p-1 hover:bg-marca-700 rounded"
          >
            <X size={20} />
          </button>
        </div>

        <form onSubmit={handleSalvarAgendamento} className="p-4 space-y-3">
          <div className="grid grid-cols-2 gap-1.5 bg-slate-100 p-1 rounded-lg">
            <button
              type="button"
              onClick={() => alternarCategoriaModal('paciente')}
              className={`flex items-center justify-center gap-1.5 py-1.5 text-xs font-bold rounded-md transition ${
                categoriaModal === 'paciente'
                  ? 'bg-white text-marca-700 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <User size={16} /> Agendar Paciente
            </button>
            <button
              type="button"
              onClick={() => alternarCategoriaModal('compromisso')}
              className={`flex items-center justify-center gap-1.5 py-1.5 text-xs font-bold rounded-md transition ${
                categoriaModal === 'compromisso'
                  ? 'bg-white text-marca-700 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <BellRing size={16} /> Agendar Compromisso
            </button>
          </div>

          {categoriaModal === 'paciente' ? (
            <div className="relative">
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-bold text-slate-700">
                  Paciente (digite para buscar ou cadastrar avulso)
                </label>
                {pacienteIdSelecionado && (
                  <span className="text-[12px] font-bold bg-marca-100 text-marca-800 px-1.5 py-0.5 rounded">
                    Ficha vinculada ✓
                  </span>
                )}
              </div>

              <div className="relative">
                <User size={18} className="absolute left-2.5 top-2.5 text-slate-400" />
                <input
                  type="text"
                  required
                  autoFocus
                  autoComplete="off"
                  placeholder="Digite o nome do paciente..."
                  value={pacienteNome}
                  onChange={(e) => {
                    setPacienteNome(e.target.value);
                    setPacienteIdSelecionado(null);
                    setMostrarSugestoes(true);
                  }}
                  onFocus={() => {
                    if (sugestoesVisiveis.length > 0) setMostrarSugestoes(true);
                  }}
                  className="w-full border border-slate-300 rounded-lg pl-8 pr-8 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-marca-500"
                />
                {pacienteNome && (
                  <button
                    type="button"
                    onClick={() => {
                      setPacienteNome('');
                      setPacienteIdSelecionado(null);
                      setSugestoesPacientes([]);
                    }}
                    title="Limpar paciente"
                    className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600"
                  >
                    <X size={18} />
                  </button>
                )}
              </div>

              {mostrarSugestoes && pacienteNome.trim().length >= 2 && !pacienteIdSelecionado && (
                <div className="absolute left-0 right-0 mt-1 bg-white border border-slate-200 rounded-lg shadow-lg max-h-48 overflow-y-auto z-50 divide-y divide-slate-100">
                  {buscandoPacientes ? (
                    <div className="px-3 py-2 text-xs text-slate-400">
                      Buscando pacientes no cadastro...
                    </div>
                  ) : sugestoesVisiveis.length > 0 ? (
                    sugestoesVisiveis.map((pac) => (
                      <button
                        key={pac.id}
                        type="button"
                        onClick={() => selecionarPacienteCadastrado(pac)}
                        className="w-full text-left px-3 py-2 hover:bg-marca-50 transition flex items-center justify-between gap-2"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-7 h-7 rounded-full bg-slate-100 border border-slate-200 overflow-hidden flex items-center justify-center shrink-0">
                            {pac.foto_url ? (
                               
                              <ImgPrivada
                                src={pac.foto_url}
                                alt={pac.nome}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <User size={16} className="text-slate-400" />
                            )}
                          </div>
                          <div className="truncate">
                            <div className="text-xs font-bold text-slate-800 truncate">{pac.nome}</div>
                            <div className="text-[13px] text-slate-500">
                              {pac.telefone ? `Tel: ${pac.telefone}` : 'Sem telefone'}
                              {pac.cpf ? ` • CPF: ${pac.cpf}` : ''}
                            </div>
                          </div>
                        </div>
                        <span className="text-[12px] font-bold text-marca-700 bg-marca-100 px-2 py-0.5 rounded shrink-0">
                          Selecionar
                        </span>
                      </button>
                    ))
                  ) : (
                    <div className="px-3 py-2 text-xs text-slate-500">
                      Nenhum paciente encontrado. Será salvo como agendamento avulso.
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Assunto / Local (Opcional)
              </label>
              <div className="relative">
                <Building2 size={18} className="absolute left-2.5 top-2.5 text-slate-400" />
                <input
                  type="text"
                  autoFocus
                  placeholder="Ex: Clínica Centro, Curso de Implante, etc."
                  value={assuntoCompromisso}
                  onChange={(e) => setAssuntoCompromisso(e.target.value)}
                  className="w-full border border-slate-300 rounded-lg pl-8 pr-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-marca-500"
                />
              </div>
            </div>
          )}
          <div>
            <label htmlFor="modalnovoagendamento-campo" className="block text-xs font-bold text-slate-700 mb-1">
              {categoriaModal === 'paciente'
                ? 'Procedimento / Tipo de Consulta'
                : 'Motivo do Compromisso ou Ausência'}
            </label>
            <select id="modalnovoagendamento-campo"
              value={procedimento}
              onChange={(e) => handleProcedimentoChange(e.target.value)}
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-marca-500"
            >
              {(categoriaModal === 'paciente' ? OPCOES_PACIENTE : OPCOES_COMPROMISSO).map(
                (op) => (
                  <option key={op.label} value={op.label}>
                    {op.label}
                  </option>
                )
              )}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="novoagendamento-horario" className="block text-xs font-bold text-slate-700 mb-1">Horário</label>
              <div className="relative">
                <Clock size={18} className="absolute left-2.5 top-2.5 text-slate-400" />
                <select id="novoagendamento-horario"
                  value={horaModal}
                  onChange={(e) => setHoraModal(e.target.value)}
                  className="w-full border border-slate-300 rounded-lg pl-8 pr-2 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-marca-500"
                >
                  {HORARIOS_GRADE.map((h) => (
                    <option key={h} value={h}>
                      {h}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="modalnovoagendamento-duracao" className="block text-xs font-bold text-slate-700 mb-1">Duração</label>
              <select id="modalnovoagendamento-duracao"
                value={duracaoModal}
                onChange={(e) => setDuracaoModal(Number(e.target.value))}
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-marca-500"
              >
                <option value={30}>30 minutos</option>
                <option value={45}>45 minutos</option>
                <option value={60}>1 hora</option>
                <option value={90}>1h 30min</option>
                <option value={120}>2 horas</option>
                <option value={240}>4 horas (Meio período)</option>
                <option value={480}>8 horas (Dia inteiro)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="modalnovoagendamento-prestador" className="block text-xs font-bold text-slate-700 mb-1">Prestador</label>
              <select id="modalnovoagendamento-prestador"
                value={prestadorModal}
                onChange={(e) => setPrestadorModal(e.target.value)}
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-marca-500"
              >
                {prestadores.length === 0 && <option value="">Nenhum profissional cadastrado</option>}
                {prestadores.map((p) => (
                  <option key={p.nome} value={p.nome}>
                    {p.nome}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="modalnovoagendamento-unidade" className="block text-xs font-bold text-slate-700 mb-1">Unidade</label>
              <select id="modalnovoagendamento-unidade"
                value={unidadeModal}
                onChange={(e) => setUnidadeModal(e.target.value)}
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-marca-500"
              >
                {unidades.length === 0 && <option value="">Nenhuma unidade cadastrada</option>}
                {unidades.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onFechar}
              className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-lg"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={salvando}
              className="inline-flex items-center gap-1.5 bg-marca-600 hover:bg-marca-700 text-white px-4 py-2 rounded-lg text-xs font-bold transition disabled:opacity-50"
            >
              <Check size={18} /> {salvando ? 'Salvando...' : 'Confirmar Agendamento'}
            </button>
          </div>
        </form>
      </div>
    </Modal>
  );
}
