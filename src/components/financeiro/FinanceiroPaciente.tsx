'use client';

import { useState, useEffect, useMemo } from 'react';
import { supabase } from '@/lib/supabase';
import { formatarDataISO } from '@/lib/agenda';
import { OdontogramaRegistro } from '@/types/database';
import {
  DollarSign,
  Plus,
  Trash2,
  CreditCard,
  CheckCircle2,
  AlertCircle,
  Wallet,
  Calendar,
  Receipt,
} from 'lucide-react';
import { BoletosPaciente } from './BoletosPaciente';
import { ReciboModal } from './ReciboModal';
import { avisar } from '@/lib/avisos';
import { Carregando } from '@/components/ui/Carregando';
import { moeda } from '@/lib/formatar';

interface Pagamento {
  id: string;
  paciente_id: string;
  data_pagamento: string;
  valor: number;
  forma_pagamento: string;
  parcelas: number;
  observacao?: string | null;
}

interface FinanceiroPacienteProps {
  pacienteId: string;
  registrosOdontograma: OdontogramaRegistro[];
  /** Avisa o prontuário (alerta de débito) quando um pagamento entra ou sai. */
  onPagamentosAlterados?: () => void;
}

const FORMAS_PAGAMENTO = [
  'PIX',
  'Cartão de Crédito',
  'Cartão de Débito',
  'Dinheiro',
  'Transferência Bancária',
  'Boleto / Carnê',
];

export function FinanceiroPaciente({
  pacienteId,
  registrosOdontograma,
  onPagamentosAlterados,
}: FinanceiroPacienteProps) {
  const [pagamentos, setPagamentos] = useState<Pagamento[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [recibo, setRecibo] = useState<Pagamento | null>(null);

  const [dataPagamento, setDataPagamento] = useState(() =>
    formatarDataISO(new Date())
  );
  const [valor, setValor] = useState('');
  const [formaPagamento, setFormaPagamento] = useState('PIX');
  const [parcelas, setParcelas] = useState(1);
  const [observacao, setObservacao] = useState('');
  const [salvando, setSalvando] = useState(false);

  function buscarPagamentos(id: string) {
    return supabase
      .from('paciente_pagamentos')
      .select('*')
      .eq('paciente_id', id)
      .order('data_pagamento', { ascending: false });
  }

  // Recarrega após registrar ou excluir um pagamento.
  async function carregarPagamentos() {
    setCarregando(true);
    const { data, error } = await buscarPagamentos(pacienteId);
    if (!error && data) setPagamentos(data as Pagamento[]);
    setCarregando(false);
  }

  // Total dos orçamentos aprovados do paciente (é o valor combinado a pagar).
  const [totalAprovado, setTotalAprovado] = useState(0);
  // Data (yyyy-mm-dd) em que o orçamento aberto mais antigo foi aprovado: só pagamentos desde então contam.
  const [aprovadoDesde, setAprovadoDesde] = useState<string | null>(null);
  useEffect(() => {
    if (!pacienteId) return;
    let ativo = true;
    supabase
      .from('orcamentos')
      .select('total, aprovado_em, quitado_em')
      .eq('paciente_id', pacienteId)
      .eq('status', 'APROVADO')
      .then(({ data, error }) => {
        if (!ativo || error || !data) return;
        // Orçamento já pago por inteiro (marcado como pago) não entra no saldo a receber.
        const abertos = data.filter((o: { quitado_em: string | null }) => !o.quitado_em);
        setTotalAprovado(abertos.reduce((s, o: { total: number | null }) => s + Number(o.total || 0), 0));
        const datas = abertos
          .map((o: { aprovado_em: string | null }) =>
            o.aprovado_em ? new Date(o.aprovado_em).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' }) : null
          )
          .filter((d): d is string => !!d)
          .sort();
        setAprovadoDesde(datas[0] ?? null);
      });
    return () => {
      ativo = false;
    };
  }, [pacienteId]);

  useEffect(() => {
    if (!pacienteId) return;
    let ativo = true;
    buscarPagamentos(pacienteId).then(({ data, error }) => {
      if (!ativo) return;
      if (!error && data) setPagamentos(data as Pagamento[]);
      setCarregando(false);
    });
    return () => {
      ativo = false;
    };
  }, [pacienteId]);
  const totalAvaliado = useMemo(() => {
    // Com orçamento aprovado, o total é o valor aprovado; sem ele, a soma dos itens do odontograma.
    if (totalAprovado > 0) return totalAprovado;
    return registrosOdontograma
      .filter((r) => r.status === 'PLANEJADO' || r.status === 'REALIZADO')
      .reduce((acc, item) => acc + Number(item.valor || 0), 0);
  }, [registrosOdontograma, totalAprovado]);

  // Com orçamento aberto, só contam os pagamentos feitos desde a aprovação dele.
  const pagamentosContados = useMemo(
    () => (totalAprovado > 0 && aprovadoDesde ? pagamentos.filter((p) => p.data_pagamento >= aprovadoDesde) : pagamentos),
    [pagamentos, totalAprovado, aprovadoDesde]
  );
  const totalPago = useMemo(() => {
    return pagamentosContados.reduce((acc, item) => acc + Number(item.valor || 0), 0);
  }, [pagamentosContados]);

  const saldoRestante = useMemo(() => {
    return Math.max(0, totalAvaliado - totalPago);
  }, [totalAvaliado, totalPago]);

  // Quanto faltava pagar logo depois de cada pagamento (a lista vem do mais novo para o mais antigo).
  const saldoApos = useMemo(() => {
    const mapa = new Map<string, number>();
    let acumulado = 0;
    for (let i = pagamentos.length - 1; i >= 0; i--) {
      if (!pagamentosContados.includes(pagamentos[i])) continue;
      acumulado += Number(pagamentos[i].valor || 0);
      mapa.set(pagamentos[i].id, Math.max(0, totalAvaliado - acumulado));
    }
    return mapa;
  }, [pagamentos, pagamentosContados, totalAvaliado]);

  async function handleRegistrarPagamento(e: React.FormEvent) {
    e.preventDefault();
    const valorNumerico = parseFloat(valor.replace(',', '.'));
    if (!valorNumerico || valorNumerico <= 0) return;

    setSalvando(true);
    const { error } = await supabase.from('paciente_pagamentos').insert([
      {
        paciente_id: pacienteId,
        data_pagamento: dataPagamento,
        valor: valorNumerico,
        forma_pagamento: formaPagamento,
        parcelas: formaPagamento === 'Cartão de Crédito' ? parcelas : 1,
        observacao: observacao.trim() || null,
      },
    ]);

    setSalvando(false);

    if (error) {
      avisar.erro('Erro ao registrar pagamento: ' + error.message);
      return;
    }

    setValor('');
    setParcelas(1);
    setObservacao('');
    carregarPagamentos();
    onPagamentosAlterados?.();
  }

  async function handleExcluirPagamento(id: string) {
    const { error } = await supabase.from('paciente_pagamentos').delete().eq('id', id);
    if (error) return avisar.erro('Não foi possível excluir o pagamento: ' + error.message);
    carregarPagamentos();
    onPagamentosAlterados?.();
  }
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs flex items-center justify-between">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Total Avaliado (Orçamento)
            </span>
            <div className="text-2xl font-extrabold text-slate-800 mt-1">
              {moeda(totalAvaliado)}
            </div>
            <span className="text-[13px] text-slate-500">
              {totalAprovado > 0 ? 'Soma dos orçamentos aprovados' : 'Soma dos itens A Realizar e Realizados'}
            </span>
          </div>
          <div className="p-3 bg-blue-50 text-blue-600 rounded-xl">
            <Wallet size={28} />
          </div>
        </div>

        <div className="bg-white p-5 rounded-xl border border-emerald-200 shadow-xs flex items-center justify-between">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-emerald-600">
              Total Já Pago
            </span>
            <div className="text-2xl font-extrabold text-emerald-700 mt-1">
              {moeda(totalPago)}
            </div>
            <span className="text-[13px] text-emerald-600">
              {pagamentos.length} recebimento(s) registrado(s)
            </span>
          </div>
          <div className="p-3 bg-emerald-50 text-emerald-600 rounded-xl">
            <CheckCircle2 size={28} />
          </div>
        </div>

        <div
          className={`bg-white p-5 rounded-xl border shadow-xs flex items-center justify-between ${
            saldoRestante > 0 ? 'border-amber-200' : 'border-slate-200'
          }`}
        >
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-amber-600">
              Saldo a Receber
            </span>
            <div
              className={`text-2xl font-extrabold mt-1 ${
                saldoRestante > 0 ? 'text-amber-700' : 'text-slate-600'
              }`}
            >
              {moeda(saldoRestante)}
            </div>
            <span className="text-[13px] text-slate-500">
              {saldoRestante === 0 && totalAvaliado > 0
                ? 'Orçamento quitado ✓'
                : 'Diferença entre avaliado e pago'}
            </span>
          </div>
          <div
            className={`p-3 rounded-xl ${
              saldoRestante > 0
                ? 'bg-amber-50 text-amber-600'
                : 'bg-slate-100 text-slate-500'
            }`}
          >
            <AlertCircle size={28} />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs h-fit">
          <h3 className="font-bold text-slate-800 text-sm mb-1 flex items-center gap-2">
            <CreditCard size={20} className="text-marca-600" />
            Registrar Novo Pagamento
          </h3>
          <p className="text-xs text-slate-500 mb-4">
            Lance entradas avulsas, sinais ou parcelas pagas pelo paciente.
          </p>

          <form onSubmit={handleRegistrarPagamento} className="space-y-3.5">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-bold text-slate-700">Valor Pago (R$)</label>
                {saldoRestante > 0 && (
                  <button
                    type="button"
                    onClick={() => setValor(saldoRestante.toFixed(2))}
                    className="text-[13px] font-bold text-marca-700 hover:underline"
                  >
                    Quitar saldo ({moeda(saldoRestante)})
                  </button>
                )}
              </div>
              <div className="relative">
                <DollarSign size={18} className="absolute left-2.5 top-2.5 text-slate-400" />
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  placeholder="0,00"
                  value={valor}
                  onChange={(e) => setValor(e.target.value)}
                  className="w-full border border-slate-300 rounded-lg pl-8 pr-3 py-2 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-marca-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="financeiropaciente-forma-de-pagamento" className="block text-xs font-bold text-slate-700 mb-1">
                  Forma de Pagamento
                </label>
                <select id="financeiropaciente-forma-de-pagamento"
                  value={formaPagamento}
                  onChange={(e) => setFormaPagamento(e.target.value)}
                  className="w-full border border-slate-300 rounded-lg px-2.5 py-2 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-marca-500"
                >
                  {FORMAS_PAGAMENTO.map((forma) => (
                    <option key={forma} value={forma}>
                      {forma}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="financeiropaciente-data" className="block text-xs font-bold text-slate-700 mb-1">Data</label>
                <div className="relative">
                  <Calendar size={16} className="absolute left-2.5 top-2.5 text-slate-400" />
                  <input id="financeiropaciente-data"
                    type="date"
                    required
                    value={dataPagamento}
                    onChange={(e) => setDataPagamento(e.target.value)}
                    className="w-full border border-slate-300 rounded-lg pl-8 pr-2 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-marca-500"
                  />
                </div>
              </div>
            </div>

            {formaPagamento === 'Cartão de Crédito' && (
              <div>
                <label htmlFor="financeiropaciente-numero-de-parcelas" className="block text-xs font-bold text-slate-700 mb-1">
                  Número de Parcelas
                </label>
                <select id="financeiropaciente-numero-de-parcelas"
                  value={parcelas}
                  onChange={(e) => setParcelas(Number(e.target.value))}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-marca-500"
                >
                  {Array.from({ length: 12 }, (_, i) => i + 1).map((n) => (
                    <option key={n} value={n}>
                      {n}x {valor ? `(${moeda((parseFloat(valor) / n))}/mês)` : ''}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label htmlFor="financeiropaciente-observacao-opcional" className="block text-xs font-bold text-slate-700 mb-1">
                Observação (opcional)
              </label>
              <input id="financeiropaciente-observacao-opcional"
                type="text"
                placeholder="Ex: Entrada referente ao canal do dente 16..."
                value={observacao}
                onChange={(e) => setObservacao(e.target.value)}
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-marca-500"
              />
            </div>

            <button
              type="submit"
              disabled={salvando}
              className="w-full flex items-center justify-center gap-1.5 bg-marca-600 hover:bg-marca-700 text-white py-2.5 rounded-lg text-xs font-bold transition disabled:opacity-50"
            >
              <Plus size={19} /> {salvando ? 'Registrando...' : 'Lançar Pagamento'}
            </button>
          </form>
        </div>
        <div className="lg:col-span-2 bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-5 py-3.5 border-b bg-slate-50 flex items-center justify-between">
            <span className="font-bold text-sm text-slate-800">
              Histórico de Pagamentos Recebidos ({pagamentos.length})
            </span>
          </div>
          <div className="grid grid-cols-3 divide-x divide-slate-200 border-b bg-white text-center">
            <div className="px-3 py-3">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Total do orçamento</div>
              <div className="text-base font-extrabold text-slate-800">{moeda(totalAvaliado)}</div>
            </div>
            <div className="px-3 py-3">
              <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-600">Já pago</div>
              <div className="text-base font-extrabold text-emerald-700">{moeda(totalPago)}</div>
            </div>
            <div className="px-3 py-3">
              <div className="text-[11px] font-bold uppercase tracking-wider text-amber-600">Falta pagar</div>
              <div className={`text-base font-extrabold ${saldoRestante > 0 ? 'text-amber-700' : 'text-emerald-700'}`}>
                {saldoRestante === 0 && totalAvaliado > 0 ? 'Quitado ✓' : moeda(saldoRestante)}
              </div>
            </div>
          </div>

          {carregando ? (
            <Carregando texto="Carregando histórico financeiro..." className="p-8 text-center text-sm text-slate-400" />
          ) : pagamentos.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-400">
              Nenhum pagamento registrado para este paciente ainda.
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              {pagamentos.map((pag) => (
                <div
                  key={pag.id}
                  className="p-4 flex flex-wrap sm:flex-nowrap items-center justify-between gap-4 hover:bg-slate-50"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 bg-marca-100 text-marca-800 text-xs font-bold rounded">
                        {pag.forma_pagamento}
                        {pag.forma_pagamento === 'Cartão de Crédito' && pag.parcelas > 1
                          ? ` (${pag.parcelas}x)`
                          : ''}
                      </span>
                      <span className="text-xs text-slate-500">
                        {new Date(pag.data_pagamento + 'T12:00:00').toLocaleDateString('pt-BR')}
                      </span>
                    </div>
                    {pag.observacao && (
                      <div className="text-xs text-slate-600">{pag.observacao}</div>
                    )}
                    {saldoApos.has(pag.id) && (
                      <div className="text-xs text-slate-500">
                        Falta após este pagamento: <strong>{moeda(saldoApos.get(pag.id) ?? 0)}</strong>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-3 ml-auto">
                    <span className="text-sm font-extrabold text-emerald-700">
                      + {moeda(Number(pag.valor))}
                    </span>
                    <button
                      type="button"
                      onClick={() => setRecibo(pag)}
                      title="Gerar recibo"
                      className="p-1.5 text-slate-400 hover:text-marca-600 rounded-lg"
                    >
                      <Receipt size={19} />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleExcluirPagamento(pag.id)}
                      title="Excluir lançamento"
                      className="p-1.5 text-slate-400 hover:text-red-600 rounded-lg"
                    >
                      <Trash2 size={19} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {recibo && (
        <ReciboModal pacienteId={pacienteId} pagamento={recibo} aoFechar={() => setRecibo(null)} />
      )}

      <BoletosPaciente
        pacienteId={pacienteId}
        aoPagar={() => {
          carregarPagamentos();
          onPagamentosAlterados?.();
        }}
      />
    </div>
  );
}
