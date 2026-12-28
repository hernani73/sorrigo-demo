'use client';

import { useMemo, useState, Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { Paciente } from '@/types/database';
import { NovoPacienteModal } from '@/components/pacientes/NovoPacienteModal';
import { formatarCPF, limparCPF, formatarTelefone } from '@/lib/cpf';
import {
  UserPlus,
  Search,
  AlertCircle,
  Phone,
  FileText,
  Pencil,
  EyeOff,
  RotateCcw,
  Trash2,
  User,
  X,
  Loader2,
} from 'lucide-react';
import { ImgPrivada } from '@/components/ArquivoPrivado';
import { arquivarPacienteNoServidor } from '@/lib/arquivarPaciente';
import ExcluirPacienteModal from '@/components/pacientes/ExcluirPacienteModal';
import { semAcento } from '@/lib/formatar';
import { avisar, confirmar } from '@/lib/avisos';
import { invalidarConsulta, useConsulta } from '@/lib/cacheConsultas';
import { anteciparFichaPaciente } from '@/lib/fichaPaciente';
import { Carregando } from '@/components/ui/Carregando';
import { ErroConsulta } from '@/components/ui/ErroConsulta';

const normalizarTexto = (texto: string): string => semAcento(texto).trim();

const PACIENTES_POR_PAGINA = 100;

const SEM_PACIENTES: Paciente[] = [];

interface PaginaPacientes {
  pacientes: Paciente[];
  total: number;
}

async function buscarPacientes(mostrarArquivados: boolean, pagina: number, cadastradosDesde?: string): Promise<PaginaPacientes> {
  const consulta = supabase
    .from('pacientes')
    .select('id,nome,cpf,telefone,profissao,alergias,foto_url,arquivado_em', { count: 'exact' })
    .order('nome', { ascending: true })
    .order('id', { ascending: true });
  const porEscopo = mostrarArquivados
    ? consulta.not('arquivado_em', 'is', null)
    : consulta.is('arquivado_em', null);
  // Mesmo critério do card "Pacientes novos" do painel (cadastrados desde o 1º dia do mês).
  // Importados do Easy Dental ficam de fora: a data de criação deles é a da importação, não a do cadastro real.
  const filtrada = cadastradosDesde ? porEscopo.is('id_easydental', null).gte('criado_em', `${cadastradosDesde}T00:00:00-03:00`) : porEscopo;
  const { data, error, count } = await filtrada
    .range(pagina * PACIENTES_POR_PAGINA, (pagina + 1) * PACIENTES_POR_PAGINA - 1);
  if (error) throw new Error(error.message);
  return { pacientes: (data ?? []) as Paciente[], total: count ?? 0 };
}

interface AcoesPacienteProps {
  paciente: Paciente;
  compacto?: boolean;
  carregandoEditar?: boolean;
  onEditar: () => void;
  onArquivar: () => void;
  onExcluir: () => void;
}

function AcoesPaciente({
  paciente,
  compacto = false,
  carregandoEditar = false,
  onEditar,
  onArquivar,
  onExcluir,
}: AcoesPacienteProps) {
  return (
    <div
      role="group"
      aria-label={`Ações para ${paciente.nome}`}
      className={`flex items-center gap-1.5 ${compacto ? '' : 'justify-end'}`}
    >
      <Link
        href={`/pacientes/${paciente.id}`}
        aria-label={`Abrir prontuário de ${paciente.nome}`}
        className="inline-flex items-center gap-1 rounded bg-marca-600/10 px-2.5 py-1 font-semibold text-marca-600 transition hover:bg-marca-600 hover:text-white"
      >
        <FileText size={16} aria-hidden="true" />
        <span className={compacto ? 'sr-only' : ''}>Prontuário</span>
      </Link>
      <button
        type="button"
        onClick={onEditar}
        aria-label={carregandoEditar ? `Carregando dados de ${paciente.nome}` : `Editar ${paciente.nome}`}
        title={carregandoEditar ? 'Carregando dados do paciente' : 'Editar paciente'}
        disabled={carregandoEditar}
        className="rounded p-1.5 text-slate-500 transition hover:bg-amber-50 hover:text-amber-600 disabled:cursor-wait disabled:opacity-60"
      >
        {carregandoEditar ? (
          <Loader2 size={18} className="animate-spin" aria-hidden="true" />
        ) : (
          <Pencil size={18} aria-hidden="true" />
        )}
      </button>
      <button
        type="button"
        onClick={onArquivar}
        aria-label={`${paciente.arquivado_em ? 'Reativar' : 'Arquivar'} ${paciente.nome}`}
        title={paciente.arquivado_em ? 'Reativar paciente' : 'Arquivar paciente'}
        className="rounded p-1.5 text-slate-500 transition hover:bg-amber-50 hover:text-amber-700"
      >
        {paciente.arquivado_em ? <RotateCcw size={18} aria-hidden="true" /> : <EyeOff size={18} aria-hidden="true" />}
      </button>
      <button
        type="button"
        onClick={onExcluir}
        aria-label={`Excluir ${paciente.nome} definitivamente`}
        title="Excluir paciente definitivamente"
        className="rounded p-1.5 text-slate-500 transition hover:bg-red-50 hover:text-red-600"
      >
        <Trash2 size={18} aria-hidden="true" />
      </button>
    </div>
  );
}

function ConteudoPacientes() {
  const searchParams = useSearchParams();

  const [busca, setBusca] = useState(() => searchParams.get('busca') ?? '');
  const [modalAberto, setModalAberto] = useState(() => searchParams.get('novo') === '1');
  const [pacienteEditando, setPacienteEditando] = useState<Paciente | null>(null);
  const [pacienteEditandoId, setPacienteEditandoId] = useState<string | null>(null);
  const [mostrarArquivados, setMostrarArquivados] = useState(false);
  const [paginaAtual, setPaginaAtual] = useState(0);
  const [pacientesPorEscopo, setPacientesPorEscopo] = useState<Record<string, Paciente[]>>({});
  const [totaisPorEscopo, setTotaisPorEscopo] = useState<Record<string, number>>({});
  const novosDesdeBruto = searchParams.get('novos');
  const novosDesde = novosDesdeBruto && /^\d{4}-\d{2}-\d{2}$/.test(novosDesdeBruto) ? novosDesdeBruto : undefined;
  const escopo = `${mostrarArquivados ? 'arquivados' : 'ativos'}${novosDesde ? `:novos-${novosDesde}` : ''}`;

  // Atualiza a busca / abre o cadastro quando a URL muda (ex.: busca do topo, atalho "Novo Paciente").
  const [paramsAnteriores, setParamsAnteriores] = useState(searchParams);
  if (searchParams !== paramsAnteriores) {
    setParamsAnteriores(searchParams);
    const buscaUrl = searchParams.get('busca');
    if (buscaUrl !== null) setBusca(buscaUrl);
    if (searchParams.get('novo') === '1') {
      setPacienteEditando(null);
      setModalAberto(true);
    }
  }

  // Lista guardada entre telas (src/lib/cacheConsultas.ts): voltar da ficha para a lista
  // é instantâneo, e ela se atualiza em segundo plano.
  const consulta = useConsulta(
    `pacientes:lista:${escopo}:${paginaAtual}`,
    () => buscarPacientes(mostrarArquivados, paginaAtual, novosDesde),
    { frescoMs: 0 }
  );
  const paginasAnteriores = pacientesPorEscopo[escopo] ?? SEM_PACIENTES;
  const paginaAtualPacientes = consulta.dados?.pacientes ?? SEM_PACIENTES;
  const pacientes = useMemo(() => {
    const porId = new Map<string, Paciente>();
    for (const paciente of paginasAnteriores) porId.set(paciente.id, paciente);
    for (const paciente of paginaAtualPacientes) porId.set(paciente.id, paciente);
    return [...porId.values()];
  }, [paginaAtualPacientes, paginasAnteriores]);
  const totalNoEscopo = consulta.dados?.total ?? totaisPorEscopo[escopo] ?? 0;
  const carregandoInicial = consulta.dados === undefined && pacientes.length === 0 && !consulta.erro;
  const temMaisPacientes = pacientes.length < totalNoEscopo;

  // Recarrega a lista após criar, editar ou arquivar (e as listas de nomes de outras telas).
  async function carregarPacientes() {
    invalidarConsulta('pacientes:');
    setPacientesPorEscopo({});
    setTotaisPorEscopo({});
    if (paginaAtual === 0) await consulta.recarregar();
    else setPaginaAtual(0);
  }

  function carregarMaisPacientes() {
    const paginaCarregada = consulta.dados;
    if (!paginaCarregada) return;
    setPacientesPorEscopo((anteriores) => ({
      ...anteriores,
      [escopo]: [...(anteriores[escopo] ?? []), ...paginaCarregada.pacientes],
    }));
    setTotaisPorEscopo((anteriores) => ({ ...anteriores, [escopo]: paginaCarregada.total }));
    setPaginaAtual((pagina) => pagina + 1);
  }

  function abrirNovoCadastro() {
    setPacienteEditando(null);
    setModalAberto(true);
  }

  async function abrirEdicao(paciente: Paciente) {
    if (pacienteEditandoId) return;
    setPacienteEditandoId(paciente.id);
    try {
      const { data, error } = await supabase.from('pacientes').select('*').eq('id', paciente.id).single();
      if (error) throw new Error(error.message);
      setPacienteEditando(data as Paciente);
      setModalAberto(true);
    } catch (erro) {
      avisar.erro(
        `Não foi possível abrir o cadastro de ${paciente.nome}: ${
          erro instanceof Error ? erro.message : 'Erro inesperado.'
        }`
      );
    } finally {
      setPacienteEditandoId(null);
    }
  }

  const [pacienteExcluindo, setPacienteExcluindo] = useState<Paciente | null>(null);

  // Arquivar não apaga nada: o prontuário fica guardado e o paciente pode ser reativado.
  async function alternarArquivamento(paciente: Paciente) {
    const arquivar = !paciente.arquivado_em;
    const confirmou = await confirmar(
      arquivar
        ? `Arquivar "${paciente.nome}"? O paciente sai da lista e da agenda, mas o prontuário, os exames e as fotos continuam guardados.`
        : `Reativar "${paciente.nome}"?`
    );
    if (!confirmou) return;

    try {
      await arquivarPacienteNoServidor(paciente.id, arquivar);
    } catch (err) {
      avisar.erro(err instanceof Error ? err.message : 'Erro inesperado.');
      return;
    }

    carregarPacientes();
  }

  // Normaliza nomes/números uma vez por carga da lista, não a cada tecla digitada.
  // A lista mostra os ativos ou, marcando a opção, só os arquivados.
  const indiceBusca = useMemo(
    () =>
      pacientes.map((p) => ({
        paciente: p,
        nome: normalizarTexto(p.nome),
        cpf: p.cpf ? limparCPF(p.cpf) : '',
        telefone: p.telefone ? limparCPF(p.telefone) : '',
      })),
    [pacientes]
  );

  const pacientesFiltrados = useMemo(() => {
    if (!busca.trim()) return indiceBusca.map((i) => i.paciente);

    const buscaNorm = normalizarTexto(busca);
    const buscaNumeros = limparCPF(busca);

    return indiceBusca
      .filter(
        (i) =>
          i.nome.includes(buscaNorm) ||
          (buscaNumeros.length > 0 &&
            (i.cpf.includes(buscaNumeros) || i.telefone.includes(buscaNumeros)))
      )
      .map((i) => i.paciente);
  }, [busca, indiceBusca]);

  const pacientesVisiveis = pacientesFiltrados;
  return (
    <div className="p-4 md:p-6 max-w-7xl mx-auto text-slate-700">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
        <div>
          <h1 className="text-lg font-bold text-slate-800">Pacientes</h1>
          <p className="text-xs text-slate-500" aria-live="polite">
            Gerencie cadastros, prontuários clínicos e documentações iDoc.{' '}
            {busca.trim()
              ? `${pacientesFiltrados.length} encontrados entre ${pacientes.length} carregados`
              : `${pacientes.length} de ${totalNoEscopo} pacientes carregados`}
          </p>
        </div>

        <button
          type="button"
          onClick={abrirNovoCadastro}
          className="inline-flex items-center justify-center gap-1.5 bg-marca-600 hover:bg-marca-700 text-white px-3.5 py-2 rounded text-xs font-semibold shadow-xs transition"
        >
          <UserPlus size={20} />
          Novo Paciente
        </button>
      </div>

      {/* BARRA DE BUSCA INSTANTÂNEA */}
      <div className="bg-white p-3 rounded-lg border border-slate-200 mb-4 space-y-2">
        <div className="relative">
          <Search className="absolute left-3 top-2.5 text-slate-400" size={20} />
          <input
            id="buscar-pacientes"
            type="text"
            aria-describedby="ajuda-busca-pacientes"
            aria-label="Buscar pacientes carregados por nome, CPF ou telefone"
            placeholder="Buscar por nome, CPF ou telefone..."
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            className="w-full rounded border border-slate-300 py-2 pl-9 pr-9 text-sm focus:border-marca-600 focus:outline-none"
          />
          {busca && (
            <button
              type="button"
              onClick={() => setBusca('')}
              aria-label="Limpar busca de pacientes"
              title="Limpar busca"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
            >
              <X size={18} aria-hidden="true" />
            </button>
          )}
        </div>
        <p id="ajuda-busca-pacientes" className="text-xs text-slate-500">
          A busca inclui os registros carregados. Carregue mais pacientes para ampliar os resultados.
        </p>
        {novosDesde && (
          <p className="text-xs font-semibold text-marca-700">
            Mostrando só os cadastrados neste mês.{' '}
            <Link href="/pacientes" className="font-normal underline">Ver todos</Link>
          </p>
        )}
        <Link href="/pacientes/historico" className="text-xs text-marca-600 hover:underline mr-3">
          Histórico de todos os pacientes
        </Link>
        <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer">
          <input
            type="checkbox"
            checked={mostrarArquivados}
            onChange={(e) => {
              setMostrarArquivados(e.target.checked);
              setPaginaAtual(0);
            }}
          />
          Mostrar só os arquivados
        </label>
      </div>

      {/* Lista paginada: cartões no celular e tabela em telas maiores. */}
      <div className="bg-white rounded-lg border border-slate-200 overflow-hidden" aria-busy={consulta.carregando}>
        {carregandoInicial ? (
          <Carregando texto="Carregando fichas clínicas..." className="p-8 text-center text-xs text-slate-500" />
        ) : consulta.erro && pacientes.length === 0 ? (
          <div className="p-4">
            <ErroConsulta
              mensagem={`Não foi possível carregar os pacientes: ${consulta.erro}`}
              onTentar={() => void consulta.recarregar()}
              carregando={consulta.carregando}
            />
          </div>
        ) : (
          <>
            {consulta.erro && (
              <div className="p-3">
                <ErroConsulta
                  mensagem={`Não foi possível atualizar a lista de pacientes: ${consulta.erro}`}
                  onTentar={() => void consulta.recarregar()}
                  carregando={consulta.carregando}
                  compacto
                />
              </div>
            )}
            {pacientesVisiveis.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-600">
                {temMaisPacientes
                  ? `Nenhum paciente encontrado entre os ${pacientes.length} registros carregados.`
                  : mostrarArquivados && !busca.trim()
                    ? 'Nenhum paciente arquivado.'
                    : `Nenhum paciente encontrado para “${busca}”.`}
              </div>
            ) : (
              <>
                <ul className="divide-y divide-slate-100 md:hidden">
                  {pacientesVisiveis.map((paciente) => (
                    <li key={paciente.id} className="space-y-3 p-4">
                      <div className="flex min-w-0 items-center gap-3">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full border border-slate-200 bg-slate-100">
                          {paciente.foto_url ? (
                            <ImgPrivada src={paciente.foto_url} alt={paciente.nome} className="h-full w-full object-cover" />
                          ) : (
                            <User size={20} className="text-slate-400" aria-hidden="true" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <Link
                            href={`/pacientes/${paciente.id}`}
                            onPointerDown={() => anteciparFichaPaciente(paciente.id)}
                            onFocus={() => anteciparFichaPaciente(paciente.id)}
                            className="block truncate font-semibold text-slate-800 hover:text-marca-700"
                          >
                            {paciente.nome}
                          </Link>
                          <p className="text-xs text-slate-500">
                            CPF: {paciente.cpf ? formatarCPF(paciente.cpf) : 'Não informado'}
                          </p>
                        </div>
                      </div>
                      <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
                        <div>
                          <dt className="font-medium text-slate-500">Telefone</dt>
                          <dd className="text-slate-700">{paciente.telefone ? formatarTelefone(paciente.telefone) : 'Não informado'}</dd>
                        </div>
                        <div>
                          <dt className="font-medium text-slate-500">Profissão</dt>
                          <dd className="text-slate-700">{paciente.profissao || 'Não informada'}</dd>
                        </div>
                        <div className="col-span-2">
                          <dt className="font-medium text-slate-500">Alertas clínicos</dt>
                          <dd className={paciente.alergias ? 'font-medium text-red-700' : 'text-slate-500'}>
                            {paciente.alergias || 'Sem restrições informadas'}
                          </dd>
                        </div>
                      </dl>
                      <AcoesPaciente
                        paciente={paciente}
                        compacto
                        carregandoEditar={pacienteEditandoId === paciente.id}
                        onEditar={() => void abrirEdicao(paciente)}
                        onArquivar={() => void alternarArquivamento(paciente)}
                        onExcluir={() => setPacienteExcluindo(paciente)}
                      />
                    </li>
                  ))}
                </ul>

                <div className="hidden overflow-x-auto md:block">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-100 text-[13px] font-semibold uppercase text-slate-500">
                        <th scope="col" className="px-4 py-2.5">Paciente</th>
                        <th scope="col" className="px-4 py-2.5">Contato</th>
                        <th scope="col" className="px-4 py-2.5">Profissão</th>
                        <th scope="col" className="px-4 py-2.5">Alertas Clínicos</th>
                        <th scope="col" className="px-4 py-2.5 text-right">Ações</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {pacientesVisiveis.map((paciente) => (
                        <tr key={paciente.id} className="transition-colors hover:bg-marca-50/40">
                          <td className="px-4 py-2.5">
                            <div className="flex items-center gap-2.5">
                              <div className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full border border-slate-200 bg-slate-100">
                                {paciente.foto_url ? (
                                  <ImgPrivada src={paciente.foto_url} alt={paciente.nome} className="h-full w-full object-cover" />
                                ) : (
                                  <User size={19} className="text-slate-400" aria-hidden="true" />
                                )}
                              </div>
                              <div>
                                <Link
                                  href={`/pacientes/${paciente.id}`}
                                  onPointerDown={() => anteciparFichaPaciente(paciente.id)}
                                  onFocus={() => anteciparFichaPaciente(paciente.id)}
                                  className="font-semibold text-slate-800 hover:text-marca-700"
                                >
                                  {paciente.nome}
                                </Link>
                                <div className="text-[13px] text-slate-500">
                                  CPF: {paciente.cpf ? formatarCPF(paciente.cpf) : 'Não informado'}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-2.5">
                            <div className="flex items-center gap-1.5 text-slate-600">
                              <Phone size={16} className="text-marca-600" aria-hidden="true" />
                              {paciente.telefone ? formatarTelefone(paciente.telefone) : '-'}
                            </div>
                          </td>
                          <td className="px-4 py-2.5 text-slate-600">{paciente.profissao || '-'}</td>
                          <td className="px-4 py-2.5">
                            {paciente.alergias ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2 py-0.5 text-[13px] font-medium text-red-700">
                                <AlertCircle size={15} aria-hidden="true" />
                                {paciente.alergias}
                              </span>
                            ) : (
                              <span className="text-[13px] text-slate-500">Sem restrições</span>
                            )}
                          </td>
                          <td className="px-4 py-2.5">
                            <AcoesPaciente
                              paciente={paciente}
                              carregandoEditar={pacienteEditandoId === paciente.id}
                              onEditar={() => void abrirEdicao(paciente)}
                              onArquivar={() => void alternarArquivamento(paciente)}
                              onExcluir={() => setPacienteExcluindo(paciente)}
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
            {temMaisPacientes && (
              <div className="border-t border-slate-100 p-3 text-center">
                <button
                  type="button"
                  onClick={carregarMaisPacientes}
                  disabled={consulta.carregando || Boolean(consulta.erro)}
                  className="rounded-lg px-3 py-2 text-sm font-semibold text-marca-700 hover:bg-marca-50 disabled:cursor-wait disabled:opacity-60"
                >
                  {consulta.carregando
                    ? 'Carregando pacientes...'
                    : busca.trim()
                      ? 'Buscar nos próximos pacientes'
                      : 'Carregar mais pacientes'}{' '}
                  ({pacientes.length} de {totalNoEscopo})
                </button>
              </div>
            )}
          </>
        )}
      </div>

      <ExcluirPacienteModal
        pacienteId={pacienteExcluindo?.id ?? ''}
        pacienteNome={pacienteExcluindo?.nome ?? ''}
        aberto={pacienteExcluindo !== null}
        onFechar={() => setPacienteExcluindo(null)}
        onExcluido={() => {
          setPacienteExcluindo(null);
          carregarPacientes();
        }}
      />

      <NovoPacienteModal
        isOpen={modalAberto}
        onClose={() => setModalAberto(false)}
        onSuccess={carregarPacientes}
        pacienteParaEditar={pacienteEditando}
      />
    </div>
  );
}

export default function PacientesPage() {
  return (
    <Suspense fallback={<Carregando texto="Carregando pacientes..." className="p-6 text-xs text-slate-500" />}>
      <ConteudoPacientes />
    </Suspense>
  );
}
