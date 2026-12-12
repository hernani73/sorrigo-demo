'use client';

import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { formatarDataISO } from '@/lib/agenda';
import { FinanceiroLancamento } from '@/types/database';
import {
  ArrowUpCircle,
  ArrowDownCircle,
  Wallet,
  Plus,
  CheckCircle2,
  Clock,
  Trash2,
  X,
  Save,
  Filter,
} from 'lucide-react';
import { RecursoBloqueado } from '@/components/layout/RecursoBloqueado';
import { planoAtual, planoLibera, type Plano } from '@/lib/planos';
import { avisar, confirmar } from '@/lib/avisos';
import { Modal } from '@/components/ui/Modal';
import { Carregando } from '@/components/ui/Carregando';
import { moeda } from '@/lib/formatar';
import { useConsulta } from '@/lib/cacheConsultas';
import { useNomesPacientes } from '@/lib/nomesPacientes';
import { ErroConsulta } from '@/components/ui/ErroConsulta';

const SEM_LANCAMENTOS: FinanceiroLancamento[] = [];

async function buscarLancamentos(): Promise<FinanceiroLancamento[]> {
  const { data, error } = await supabase
    .from('financeiro_lancamentos')
    .select('*, pacientes(nome)')
    .order('data_vencimento', { ascending: false });
  if (error) throw new Error(error.message);
  return (data as FinanceiroLancamento[]) ?? [];
}

export default function FinanceiroPage() {
  const [plano, setPlano] = useState<Plano | null>(null);
  useEffect(() => {
    planoAtual().then(setPlano);
  }, []);
  const hojeIso = formatarDataISO(new Date());
  const [filtroTipo, setFiltroTipo] = useState<'TODOS' | 'RECEITA' | 'DESPESA'>('TODOS');
  const [modalAberto, setModalAberto] = useState(false);
  const [salvando, setSalvando] = useState(false);

  // Estados do formulário de novo lançamento
  const [tipo, setTipo] = useState<'RECEITA' | 'DESPESA'>('RECEITA');
  const [pacienteId, setPacienteId] = useState('');
  const [categoria, setCategoria] = useState('Tratamento Odontológico');
  const [descricao, setDescricao] = useState('');
  const [valor, setValor] = useState('');
  const [formaPagamento, setFormaPagamento] = useState('PIX');
  const [status, setStatus] = useState<'PAGO' | 'PENDENTE'>('PAGO');
  const [dataVencimento, setDataVencimento] = useState(hojeIso);

  // Lançamentos guardados entre telas (src/lib/cacheConsultas.ts): voltar ao Financeiro é
  // instantâneo e a lista se atualiza ao voltar para a aba do navegador.
  const consulta = useConsulta('financeiro:lancamentos', buscarLancamentos, { frescoMs: 0 });
  const lancamentos = consulta.dados ?? SEM_LANCAMENTOS;
  const loading = consulta.dados === undefined && !consulta.erro;
  // A lista de pacientes só serve ao formulário: buscada quando ele abre.
  const { pacientes, carregando: carregandoPacientes } = useNomesPacientes(modalAberto);

  // Recarrega após salvar, baixar ou excluir um lançamento.
  async function carregarDados() {
    await consulta.recarregar();
  }

  function abrirModalComTipo(tipoInicial: 'RECEITA' | 'DESPESA') {
    setTipo(tipoInicial);
    setCategoria(
      tipoInicial === 'RECEITA' ? 'Tratamento Odontológico' : 'Materiais / Dental'
    );
    setModalAberto(true);
  }

  async function handleSalvarLancamento(e: React.FormEvent) {
    e.preventDefault();
    if (!descricao.trim() || !valor) return;

    setSalvando(true);
    const { error } = await supabase.from('financeiro_lancamentos').insert(
      Array.of({
        paciente_id: tipo === 'RECEITA' && pacienteId ? pacienteId : null,
        tipo,
        categoria,
        descricao: descricao.trim(),
        valor: parseFloat(valor.replace(',', '.')),
        forma_pagamento: formaPagamento,
        status,
        data_vencimento: dataVencimento,
      })
    );

    setSalvando(false);

    if (error) {
      avisar.erro('Erro ao salvar lançamento financeiro: ' + error.message);
      return;
    }

    setDescricao('');
    setValor('');
    setPacienteId('');
    setModalAberto(false);
    carregarDados();
  }

  async function alternarStatus(item: FinanceiroLancamento) {
    const novoStatus = item.status === 'PAGO' ? 'PENDENTE' : 'PAGO';
    const { error } = await supabase
      .from('financeiro_lancamentos')
      .update({ status: novoStatus })
      .eq('id', item.id);

    if (error) return avisar.erro('Não foi possível alterar o status: ' + error.message);
    carregarDados();
  }

  async function excluirLancamento(id: string) {
    const confirmou = await confirmar('Deseja excluir este lançamento financeiro?', { perigo: true });
    if (!confirmou) return;

    const { error } = await supabase.from('financeiro_lancamentos').delete().eq('id', id);
    if (error) return avisar.erro('Não foi possível excluir o lançamento: ' + error.message);
    carregarDados();
  }
  const totalReceitasPagas = lancamentos
    .filter((l) => l.tipo === 'RECEITA' && l.status === 'PAGO')
    .reduce((acc, l) => acc + Number(l.valor), 0);

  const totalDespesasPagas = lancamentos
    .filter((l) => l.tipo === 'DESPESA' && l.status === 'PAGO')
    .reduce((acc, l) => acc + Number(l.valor), 0);

  const saldoEmCaixa = totalReceitasPagas - totalDespesasPagas;

  const totalAReceber = lancamentos
    .filter((l) => l.tipo === 'RECEITA' && l.status === 'PENDENTE')
    .reduce((acc, l) => acc + Number(l.valor), 0);

  const lancamentosFiltrados = lancamentos.filter((l) => {
    if (filtroTipo === 'TODOS') return true;
    return l.tipo === filtroTipo;
  });

  if (plano && !planoLibera(plano, 'financeiro')) {
    return <RecursoBloqueado titulo="Financeiro" />;
  }

  return (
    <div className="p-8 max-w-7xl mx-auto space-y-6">
      {/* Cabeçalho e Botões de Ação */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-800">Controle Financeiro</h1>
          <p className="text-sm text-slate-500">
            Fluxo de caixa, recebimentos de pacientes e despesas da clínica
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            onClick={() => abrirModalComTipo('RECEITA')}
            className="flex items-center gap-2 bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2.5 rounded-lg text-sm font-medium shadow-sm transition"
          >
            <Plus size={22} />
            Nova Receita
          </button>

          <button
            onClick={() => abrirModalComTipo('DESPESA')}
            className="flex items-center gap-2 bg-rose-600 hover:bg-rose-700 text-white px-4 py-2.5 rounded-lg text-sm font-medium shadow-sm transition"
          >
            <Plus size={22} />
            Nova Despesa
          </button>
        </div>
      </div>

      {consulta.erro && consulta.dados !== undefined && (
        <ErroConsulta
          mensagem={`Não foi possível atualizar os lançamentos: ${consulta.erro}`}
          onTentar={() => void consulta.recarregar()}
          carregando={consulta.carregando}
          compacto
        />
      )}

      {/* Cards de Resumo Financeiro */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
          <div className="flex items-center justify-between text-emerald-600 mb-2">
            <span className="text-xs font-bold uppercase">Entradas (Recebido)</span>
            <ArrowUpCircle size={24} />
          </div>
          <div className="text-2xl font-bold text-slate-800">
            {moeda(totalReceitasPagas)}
          </div>
        </div>

        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
          <div className="flex items-center justify-between text-rose-600 mb-2">
            <span className="text-xs font-bold uppercase">Saídas (Pago)</span>
            <ArrowDownCircle size={24} />
          </div>
          <div className="text-2xl font-bold text-slate-800">
            {moeda(totalDespesasPagas)}
          </div>
        </div>

        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
          <div className="flex items-center justify-between text-marca-600 mb-2">
            <span className="text-xs font-bold uppercase">Saldo em Caixa</span>
            <Wallet size={24} />
          </div>
          <div
            className={`text-2xl font-bold ${
              saldoEmCaixa >= 0 ? 'text-emerald-700' : 'text-rose-700'
            }`}
          >
            {moeda(saldoEmCaixa)}
          </div>
        </div>

        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
          <div className="flex items-center justify-between text-amber-600 mb-2">
            <span className="text-xs font-bold uppercase">A Receber (Pendente)</span>
            <Clock size={24} />
          </div>
          <div className="text-2xl font-bold text-amber-700">
            {moeda(totalAReceber)}
          </div>
        </div>
      </div>

      {/* Filtros e Tabela de Movimentações */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b bg-slate-50 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-700">
            <Filter size={20} className="text-slate-400" />
            Movimentações ({lancamentosFiltrados.length})
          </div>

          <div className="flex gap-2">
            <button
              onClick={() => setFiltroTipo('TODOS')}
              aria-pressed={filtroTipo === 'TODOS'}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                filtroTipo === 'TODOS'
                  ? 'bg-slate-800 text-white'
                  : 'bg-white border border-slate-300 text-slate-600 hover:bg-slate-100'
              }`}
            >
              Todos
            </button>
            <button
              onClick={() => setFiltroTipo('RECEITA')}
              aria-pressed={filtroTipo === 'RECEITA'}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                filtroTipo === 'RECEITA'
                  ? 'bg-emerald-600 text-white'
                  : 'bg-white border border-slate-300 text-slate-600 hover:bg-slate-100'
              }`}
            >
              Receitas
            </button>
            <button
              onClick={() => setFiltroTipo('DESPESA')}
              aria-pressed={filtroTipo === 'DESPESA'}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                filtroTipo === 'DESPESA'
                  ? 'bg-rose-600 text-white'
                  : 'bg-white border border-slate-300 text-slate-600 hover:bg-slate-100'
              }`}
            >
              Despesas
            </button>
          </div>
        </div>

        {loading ? (
          <Carregando texto="Carregando lançamentos..." className="p-8 text-center text-slate-500" />
        ) : consulta.erro && consulta.dados === undefined ? (
          <div className="p-4">
            <ErroConsulta
              mensagem={`Não foi possível carregar os lançamentos: ${consulta.erro}`}
              onTentar={() => void consulta.recarregar()}
              carregando={consulta.carregando}
            />
          </div>
        ) : lancamentosFiltrados.length === 0 ? (
          <div className="p-10 text-center text-slate-500">
            Nenhuma movimentação encontrada. Clique em <strong>Nova Receita</strong> ou{' '}
            <strong>Nova Despesa</strong> para registrar.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500 font-semibold">
                  <th className="py-3.5 px-6">Data</th>
                  <th className="py-3.5 px-6">Descrição / Paciente</th>
                  <th className="py-3.5 px-6">Categoria / Forma</th>
                  <th className="py-3.5 px-6">Valor</th>
                  <th className="py-3.5 px-6">Status</th>
                  <th className="py-3.5 px-6 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {lancamentosFiltrados.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50 transition">
                    <td className="py-4 px-6 text-slate-600 font-medium">
                      {item.data_vencimento}
                    </td>
                    <td className="py-4 px-6">
                      <div className="font-semibold text-slate-800">{item.descricao}</div>
                      {item.pacientes?.nome && (
                        <div className="text-xs text-marca-700 font-medium">
                          Paciente: {item.pacientes.nome}
                        </div>
                      )}
                    </td>
                    <td className="py-4 px-6">
                      <div className="text-slate-700">{item.categoria}</div>
                      <div className="text-xs text-slate-400">{item.forma_pagamento}</div>
                    </td>
                    <td
                      className={`py-4 px-6 font-bold ${
                        item.tipo === 'RECEITA' ? 'text-emerald-600' : 'text-rose-600'
                      }`}
                    >
                      {item.tipo === 'RECEITA' ? '+ ' : '- '}{moeda(Number(item.valor))}
                    </td>
                    <td className="py-4 px-6">
                      <button
                        onClick={() => alternarStatus(item)}
                        title="Clique para alternar entre Pago e Pendente"
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold transition ${
                          item.status === 'PAGO'
                            ? 'bg-emerald-100 text-emerald-700 hover:bg-emerald-200'
                            : 'bg-amber-100 text-amber-700 hover:bg-amber-200'
                        }`}
                      >
                        {item.status === 'PAGO' ? (
                          <>
                            <CheckCircle2 size={18} /> Pago
                          </>
                        ) : (
                          <>
                            <Clock size={18} /> Pendente
                          </>
                        )}
                      </button>
                    </td>
                    <td className="py-4 px-6 text-right">
                      <button
                        onClick={() => excluirLancamento(item.id)}
                        aria-label={`Excluir lançamento: ${item.descricao}`}
                        title="Excluir lançamento"
                        className="p-1.5 text-slate-400 hover:text-red-600 rounded-lg transition"
                      >
                        <Trash2 size={20} aria-hidden="true" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {/* Modal de Lançamento Financeiro */}
      {modalAberto && (
        <Modal onFechar={() => setModalAberto(false)} rotulo="Lançamento financeiro" className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-lg overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b bg-slate-50">
              <h2 className="text-lg font-bold text-slate-800">
                {tipo === 'RECEITA' ? 'Registrar Nova Receita' : 'Registrar Nova Despesa'}
              </h2>
              <button
                type="button"
                onClick={() => setModalAberto(false)}
                aria-label="Fechar lançamento financeiro"
                className="text-slate-400 hover:text-slate-600"
              >
                <X size={24} aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleSalvarLancamento} className="p-6 space-y-4">
              {/* Seletor Receita / Despesa */}
              <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => {
                    setTipo('RECEITA');
                    setCategoria('Tratamento Odontológico');
                  }}
                  className={`py-2 text-xs font-bold rounded-md transition ${
                    tipo === 'RECEITA'
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'text-slate-600 hover:text-slate-800'
                  }`}
                >
                  RECEITA (ENTRADA)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTipo('DESPESA');
                    setCategoria('Materiais / Dental');
                  }}
                  className={`py-2 text-xs font-bold rounded-md transition ${
                    tipo === 'DESPESA'
                      ? 'bg-rose-600 text-white shadow-sm'
                      : 'text-slate-600 hover:text-slate-800'
                  }`}
                >
                  DESPESA (SAÍDA)
                </button>
              </div>

              {tipo === 'RECEITA' && (
                <div>
                  <label htmlFor="financeiro-vincular-paciente-opcional" className="block text-sm font-medium text-slate-700 mb-1">
                    Vincular Paciente (Opcional)
                  </label>
                  <select id="financeiro-vincular-paciente-opcional"
                    value={pacienteId}
                    onChange={(e) => setPacienteId(e.target.value)}
                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-marca-500"
                  >
                    <option value="">{carregandoPacientes ? 'Carregando pacientes...' : 'Sem vínculo específico'}</option>
                    {pacientes.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.nome}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label htmlFor="financeiro-descricao" className="block text-sm font-medium text-slate-700 mb-1">Descrição *</label>
                <input id="financeiro-descricao"
                  type="text"
                  required
                  value={descricao}
                  onChange={(e) => setDescricao(e.target.value)}
                  placeholder={
                    tipo === 'RECEITA'
                      ? 'Ex: Parcela 1/3 - Implante Dente 36'
                      : 'Ex: Compra de resinas e anestésicos'
                  }
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-marca-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label htmlFor="financeiro-valor-r" className="block text-sm font-medium text-slate-700 mb-1">
                    Valor (R$) *
                  </label>
                  <input id="financeiro-valor-r"
                    type="number"
                    step="0.01"
                    required
                    value={valor}
                    onChange={(e) => setValor(e.target.value)}
                    placeholder="0,00"
                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-marca-500"
                  />
                </div>

                <div>
                  <label htmlFor="financeiro-data" className="block text-sm font-medium text-slate-700 mb-1">Data</label>
                  <input id="financeiro-data"
                    type="date"
                    required
                    value={dataVencimento}
                    onChange={(e) => setDataVencimento(e.target.value)}
                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-marca-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label htmlFor="financeiro-categoria" className="block text-sm font-medium text-slate-700 mb-1">Categoria</label>
                  <select id="financeiro-categoria"
                    value={categoria}
                    onChange={(e) => setCategoria(e.target.value)}
                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-marca-500"
                  >
                    {tipo === 'RECEITA' ? (
                      <>
                        <option value="Tratamento Odontológico">Tratamento Odontológico</option>
                        <option value="Avaliação / Consulta">Avaliação / Consulta</option>
                        <option value="Ortodontia (Manutenção)">Ortodontia (Manutenção)</option>
                        <option value="Outros Recebimentos">Outros Recebimentos</option>
                      </>
                    ) : (
                      <>
                        <option value="Materiais / Dental">Materiais / Dental</option>
                        <option value="Laboratório de Prótese">Laboratório de Prótese</option>
                        <option value="Aluguel / Contas Fixas">Aluguel / Contas Fixas</option>
                        <option value="Equipamentos / Manutenção">Equipamentos / Manutenção</option>
                        <option value="Comissões">Comissões</option>
                        <option value="Outras Despesas">Outras Despesas</option>
                      </>
                    )}
                  </select>
                </div>

                <div>
                  <label htmlFor="financeiro-forma-de-pagamento" className="block text-sm font-medium text-slate-700 mb-1">
                    Forma de Pagamento
                  </label>
                  <select id="financeiro-forma-de-pagamento"
                    value={formaPagamento}
                    onChange={(e) => setFormaPagamento(e.target.value)}
                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-marca-500"
                  >
                    <option value="PIX">PIX</option>
                    <option value="Cartão de Crédito">Cartão de Crédito</option>
                    <option value="Cartão de Débito">Cartão de Débito</option>
                    <option value="Dinheiro">Dinheiro</option>
                    <option value="Boleto / Transferência">Boleto / Transferência</option>
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="financeiro-status" className="block text-sm font-medium text-slate-700 mb-1">Status</label>
                <select id="financeiro-status"
                  value={status}
                  onChange={(e) => setStatus(e.target.value as 'PAGO' | 'PENDENTE')}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-marca-500"
                >
                  <option value="PAGO">Pago / Recebido</option>
                  <option value="PENDENTE">Pendente (Agendado)</option>
                </select>
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t">
                <button
                  type="button"
                  onClick={() => setModalAberto(false)}
                  className="px-4 py-2 text-slate-600 hover:bg-slate-100 rounded-lg text-sm font-medium"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={salvando}
                  className="flex items-center gap-2 px-5 py-2 bg-marca-600 hover:bg-marca-700 text-white rounded-lg text-sm font-medium disabled:opacity-50"
                >
                  <Save size={22} />
                  {salvando ? 'Salvando...' : 'Salvar Lançamento'}
                </button>
              </div>
            </form>
          </div>
        </Modal>
      )}
    </div>
  );
}
