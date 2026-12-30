'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { unidadeDaQuantidade } from '@/lib/unidades';
import { PedidoCompra } from '@/components/estoque/PedidoCompra';
import type { Fornecedor } from '@/lib/fornecedores';
import { supabase } from '@/lib/supabase';
import {
  type EstoqueItem,
  type EstoqueMovimento,
  emailUsuarioAtual,
  moeda,
} from '@/lib/gestao';
import {
  AlertTriangle,
  ArrowDownCircle,
  ArrowUpCircle,
  History,
  Package,
  Pencil,
  Plus,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
  ShoppingCart,
} from 'lucide-react';
import { RecursoBloqueado } from '@/components/layout/RecursoBloqueado';
import { planoAtual, planoLibera, type Plano } from '@/lib/planos';
import { avisar, confirmar } from '@/lib/avisos';
import { Modal as Janela } from '@/components/ui/Modal';
import { Carregando } from '@/components/ui/Carregando';

const inputCls =
  'w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-marca-500';
const labelCls = 'block text-xs font-bold text-slate-700 mb-1';

const CATEGORIAS = ['Descartáveis', 'Anestésicos', 'Resinas e restauradores', 'Endodontia', 'Prótese', 'Implantes', 'Higiene / Biossegurança', 'Medicamentos', 'Instrumentais', 'Outros'];
const UNIDADES = ['un', 'cx', 'pct', 'tubo', 'frasco', 'ml', 'g', 'par', 'rolo', 'kit'];

type FormItem = Omit<EstoqueItem, 'id' | 'quantidade'> & { id?: string; quantidadeInicial?: number };

const ITEM_VAZIO: FormItem = {
  nome: '',
  categoria: 'Descartáveis',
  unidade: 'un',
  quantidade_minima: 0,
  custo_unitario: null,
  fornecedor: '',
  fornecedor_id: null,
  validade: null,
  ativo: true,
  quantidadeInicial: 0,
};

const fmtQtd = (n: number) => Number(n || 0).toLocaleString('pt-BR', { maximumFractionDigits: 2 });

function vencendo(validade?: string | null): 'vencido' | 'proximo' | null {
  if (!validade) return null;
  const hoje = new Date().toLocaleDateString('en-CA');
  if (validade < hoje) return 'vencido';
  const limite = new Date();
  limite.setDate(limite.getDate() + 60);
  return validade <= limite.toLocaleDateString('en-CA') ? 'proximo' : null;
}

export default function EstoquePage() {
  const [plano, setPlano] = useState<Plano | null>(null);
  useEffect(() => {
    planoAtual().then(setPlano);
  }, []);
  const [itens, setItens] = useState<EstoqueItem[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [busca, setBusca] = useState('');
  const [soAbaixo, setSoAbaixo] = useState(false);
  const [mostrarInativos, setMostrarInativos] = useState(false);
  const [formItem, setFormItem] = useState<FormItem | null>(null);
  const [movimento, setMovimento] = useState<{ item: EstoqueItem; tipo: EstoqueMovimento['tipo'] } | null>(null);
  const [historico, setHistorico] = useState<EstoqueItem | null>(null);
  const [mostrarPedido, setMostrarPedido] = useState(false);
  const [fornecedores, setFornecedores] = useState<Fornecedor[]>([]);
  useEffect(() => {
    supabase
      .from('fornecedores')
      .select('*')
      .order('nome', { ascending: true })
      .then(({ data }) => setFornecedores(((data as Fornecedor[]) ?? []).filter((f) => f.ativo)));
  }, []);

  function buscar() {
    return supabase.from('estoque_itens').select('*').order('nome', { ascending: true });
  }

  async function recarregar() {
    const { data, error } = await buscar();
    setItens((data as EstoqueItem[]) ?? []);
    setErro(error?.message ?? null);
  }

  useEffect(() => {
    let ativo = true;
    buscar().then(({ data, error }) => {
      if (!ativo) return;
      setItens((data as EstoqueItem[]) ?? []);
      setErro(error?.message ?? null);
      setCarregando(false);
    });
    return () => {
      ativo = false;
    };
  }, []);

  const abaixoDoMinimo = itens.filter((i) => i.ativo && Number(i.quantidade) <= Number(i.quantidade_minima) && Number(i.quantidade_minima) > 0);
  const valorEmEstoque = itens
    .filter((i) => i.ativo)
    .reduce((s, i) => s + Math.max(0, Number(i.quantidade)) * Number(i.custo_unitario || 0), 0);

  const visiveis = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    return itens.filter((i) => {
      if (!mostrarInativos && !i.ativo) return false;
      if (soAbaixo && !(Number(i.quantidade) <= Number(i.quantidade_minima) && Number(i.quantidade_minima) > 0)) return false;
      if (!termo) return true;
      return [i.nome, i.categoria, i.fornecedor].some((c) => c?.toLowerCase().includes(termo));
    });
  }, [itens, busca, soAbaixo, mostrarInativos]);

  async function salvarItem(e: React.FormEvent) {
    e.preventDefault();
    if (!formItem) return;
    const { id, quantidadeInicial, ...dados } = formItem;
    const payload = {
      ...dados,
      nome: dados.nome.trim(),
      // Guarda o id e também o nome (texto), para relatórios e telas antigas.
      fornecedor_id: dados.fornecedor_id || null,
      fornecedor: fornecedores.find((f) => f.id === dados.fornecedor_id)?.nome ?? (dados.fornecedor?.trim() || null),
      custo_unitario: dados.custo_unitario ?? null,
      validade: dados.validade || null,
      quantidade_minima: Number(dados.quantidade_minima) || 0,
    };
    if (id) {
      const { error } = await supabase.from('estoque_itens').update(payload).eq('id', id);
      if (error) return avisar.erro('Erro ao salvar item: ' + error.message);
    } else {
      const { data, error } = await supabase.from('estoque_itens').insert(payload).select('id').single();
      if (error) return avisar.erro('Erro ao salvar item: ' + error.message);
      if (data && quantidadeInicial && quantidadeInicial > 0) {
        const { error: erroSaldo } = await supabase.from('estoque_movimentos').insert({
          item_id: data.id,
          tipo: 'ENTRADA',
          quantidade: quantidadeInicial,
          motivo: 'Saldo inicial',
          criado_por: await emailUsuarioAtual(),
        });
        if (erroSaldo) avisar.erro('Item criado, mas não foi possível registrar o saldo inicial: ' + erroSaldo.message);
      }
    }
    setFormItem(null);
    recarregar();
  }

  async function excluirItem(i: EstoqueItem) {
    if (!await confirmar(`Excluir "${i.nome}" e todo o histórico de movimentações? Para guardar o histórico, prefira desativar.`, { perigo: true })) return;
    const { error } = await supabase.from('estoque_itens').delete().eq('id', i.id);
    if (error) avisar.erro('Erro ao excluir: ' + error.message);
    recarregar();
  }

  if (plano && !planoLibera(plano, 'estoque')) {
    return <RecursoBloqueado titulo="Estoque" />;
  }

  return (
    <div className="p-4 md:p-6 space-y-4 max-w-6xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-800 flex items-center gap-2">
            <Package size={24} className="text-marca-600" /> Estoque
          </h1>
          <p className="text-xs text-slate-500">Materiais da clínica, entradas, saídas e alerta de estoque mínimo.</p>
        </div>
        <div className="flex flex-wrap gap-2">
        {abaixoDoMinimo.length > 0 && (
          <button type="button" onClick={() => setMostrarPedido(true)}
            className="inline-flex items-center gap-1.5 border border-amber-400 text-amber-800 bg-amber-50 hover:bg-amber-100 text-xs font-bold px-3.5 py-2 rounded-lg">
            <ShoppingCart size={18} /> Gerar pedido de compra
          </button>
        )}
        <button type="button" onClick={() => setFormItem({ ...ITEM_VAZIO })}
          className="inline-flex items-center gap-1.5 bg-marca-600 hover:bg-marca-700 text-white text-xs font-bold px-3.5 py-2 rounded-lg">
          <Plus size={19} /> Novo material
        </button>
        </div>
      </div>

      {erro && (
        <div className="bg-amber-50 border border-amber-200 text-amber-800 text-xs rounded-lg p-3">
          Não foi possível ler o estoque ({erro}). Confira se a migration
          <code className="mx-1 font-mono">20261122_gestao_clinica.sql</code> foi rodada.
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[13px] font-bold uppercase text-slate-400">Materiais ativos</div>
          <div className="text-xl font-extrabold text-slate-800">{itens.filter((i) => i.ativo).length}</div>
        </div>
        <button type="button" onClick={() => setSoAbaixo((v) => !v)}
          className={`text-left bg-white border rounded-xl p-4 ${abaixoDoMinimo.length ? 'border-amber-300' : 'border-slate-200'} ${soAbaixo ? 'ring-2 ring-amber-400' : ''}`}>
          <div className="text-[13px] font-bold uppercase text-amber-600">Abaixo do mínimo</div>
          <div className="text-xl font-extrabold text-amber-700">{abaixoDoMinimo.length}</div>
          <div className="text-[13px] text-slate-500">{soAbaixo ? 'Mostrando só estes (clique para ver todos)' : 'Clique para filtrar'}</div>
        </button>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[13px] font-bold uppercase text-slate-400">Valor em estoque (custo)</div>
          <div className="text-xl font-extrabold text-slate-800">{moeda(valorEmEstoque)}</div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search size={18} className="absolute left-3 top-2.5 text-slate-400" />
          <input className={`${inputCls} pl-9`} placeholder="Buscar material, categoria ou fornecedor..." value={busca} onChange={(e) => setBusca(e.target.value)} />
        </div>
        <label className="inline-flex items-center gap-2 text-xs text-slate-600">
          <input type="checkbox" checked={mostrarInativos} onChange={(e) => setMostrarInativos(e.target.checked)} /> Mostrar inativos
        </label>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-slate-50 text-slate-500 uppercase tracking-wide text-[12px]">
            <tr>
              <th className="text-left px-4 py-2.5">Material</th>
              <th className="text-left px-4 py-2.5">Fornecedor</th>
              <th className="text-right px-4 py-2.5">Saldo</th>
              <th className="text-right px-4 py-2.5">Mínimo</th>
              <th className="text-right px-4 py-2.5">Custo un.</th>
              <th className="px-4 py-2.5" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {carregando ? (
              <tr><td colSpan={6} className="p-6 text-center text-slate-400">Carregando...</td></tr>
            ) : visiveis.length === 0 ? (
              <tr><td colSpan={6} className="p-6 text-center text-slate-400">Nenhum material encontrado.</td></tr>
            ) : (
              visiveis.map((i) => {
                const baixo = Number(i.quantidade_minima) > 0 && Number(i.quantidade) <= Number(i.quantidade_minima);
                const venc = vencendo(i.validade);
                return (
                  <tr key={i.id} className={i.ativo ? '' : 'opacity-50'}>
                    <td className="px-4 py-2.5">
                      <div className="font-bold text-slate-800">{i.nome}</div>
                      <div className="text-slate-500 flex flex-wrap gap-1.5 items-center">
                        {i.categoria}
                        {venc && (
                          <span className={`font-bold px-1.5 rounded ${venc === 'vencido' ? 'bg-rose-100 text-rose-700' : 'bg-amber-100 text-amber-800'}`}>
                            {venc === 'vencido' ? 'Vencido' : 'Vence'} {new Date(i.validade + 'T12:00:00').toLocaleDateString('pt-BR')}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-slate-600">{i.fornecedor || '—'}</td>
                    <td className={`px-4 py-2.5 text-right font-extrabold ${baixo ? 'text-amber-700' : 'text-slate-800'}`}>
                      {baixo && <AlertTriangle size={15} className="inline mr-1 -mt-0.5" />}
                      {fmtQtd(i.quantidade)} {unidadeDaQuantidade(i.quantidade, i.unidade)}
                    </td>
                    <td className="px-4 py-2.5 text-right text-slate-600">{fmtQtd(i.quantidade_minima)}</td>
                    <td className="px-4 py-2.5 text-right text-slate-600">{i.custo_unitario != null ? moeda(i.custo_unitario) : '—'}</td>
                    <td className="px-4 py-2.5 text-right whitespace-nowrap">
                      <button type="button" title="Entrada" onClick={() => setMovimento({ item: i, tipo: 'ENTRADA' })} className="p-1.5 text-emerald-600 hover:bg-emerald-50 rounded"><ArrowDownCircle size={19} /></button>
                      <button type="button" title="Saída / uso" onClick={() => setMovimento({ item: i, tipo: 'SAIDA' })} className="p-1.5 text-rose-600 hover:bg-rose-50 rounded"><ArrowUpCircle size={19} /></button>
                      <button type="button" title="Ajustar saldo (inventário)" onClick={() => setMovimento({ item: i, tipo: 'AJUSTE' })} className="p-1.5 text-slate-500 hover:bg-slate-100 rounded"><SlidersHorizontal size={19} /></button>
                      <button type="button" title="Histórico" onClick={() => setHistorico(i)} className="p-1.5 text-slate-500 hover:bg-slate-100 rounded"><History size={19} /></button>
                      <button type="button" title="Editar" onClick={() => setFormItem({ ...i })} className="p-1.5 text-slate-500 hover:text-marca-700 rounded"><Pencil size={18} /></button>
                      <button type="button" title="Excluir" onClick={() => excluirItem(i)} className="p-1.5 text-slate-400 hover:text-red-600 rounded"><Trash2 size={18} /></button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {mostrarPedido && (
        <PedidoCompra itens={itens} fornecedores={fornecedores} onFechar={() => setMostrarPedido(false)} />
      )}

      {formItem && (
        <Modal titulo={formItem.id ? 'Editar material' : 'Novo material'} onFechar={() => setFormItem(null)}>
          <form onSubmit={salvarItem} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2">
                <label htmlFor="estoque-nome" className={labelCls}>Nome *</label>
                <input id="estoque-nome" required className={inputCls} value={formItem.nome} onChange={(e) => setFormItem({ ...formItem, nome: e.target.value })} />
              </div>
              <div>
                <label htmlFor="estoque-categoria" className={labelCls}>Categoria</label>
                <select id="estoque-categoria" className={inputCls} value={formItem.categoria ?? ''} onChange={(e) => setFormItem({ ...formItem, categoria: e.target.value })}>
                  {CATEGORIAS.map((c) => <option key={c}>{c}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="estoque-unidade" className={labelCls}>Unidade</label>
                <select id="estoque-unidade" className={inputCls} value={formItem.unidade} onChange={(e) => setFormItem({ ...formItem, unidade: e.target.value })}>
                  {UNIDADES.map((u) => <option key={u}>{u}</option>)}
                </select>
              </div>
              {!formItem.id && (
                <div>
                  <label htmlFor="estoque-saldo-inicial" className={labelCls}>Saldo inicial</label>
                  <input id="estoque-saldo-inicial" type="number" min={0} step="0.01" className={inputCls} value={formItem.quantidadeInicial ?? 0}
                    onChange={(e) => setFormItem({ ...formItem, quantidadeInicial: Number(e.target.value) })} />
                </div>
              )}
              <div>
                <label htmlFor="estoque-estoque-minimo" className={labelCls}>Estoque mínimo</label>
                <input id="estoque-estoque-minimo" type="number" min={0} step="0.01" className={inputCls} value={formItem.quantidade_minima}
                  onChange={(e) => setFormItem({ ...formItem, quantidade_minima: Number(e.target.value) })} />
              </div>
              <div>
                <label htmlFor="estoque-custo-unitario-r" className={labelCls}>Custo unitário (R$)</label>
                <input id="estoque-custo-unitario-r" type="number" min={0} step="0.01" className={inputCls} value={formItem.custo_unitario ?? ''}
                  onChange={(e) => setFormItem({ ...formItem, custo_unitario: e.target.value ? Number(e.target.value) : null })} />
              </div>
              <div>
                <label htmlFor="estoque-validade" className={labelCls}>Validade</label>
                <input id="estoque-validade" type="date" className={inputCls} value={formItem.validade ?? ''}
                  onChange={(e) => setFormItem({ ...formItem, validade: e.target.value || null })} />
              </div>
              <div className="col-span-2">
                <label htmlFor="estoque-fornecedor" className={labelCls}>Fornecedor</label>
                <select id="estoque-fornecedor" className={inputCls} value={formItem.fornecedor_id ?? ''} onChange={(e) => setFormItem({ ...formItem, fornecedor_id: e.target.value || null })}>
                  <option value="">— Sem fornecedor —</option>
                  {fornecedores.map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}
                </select>
                <p className="text-[12px] text-slate-500 mt-1">Não está na lista? <Link href="/fornecedores" className="underline text-marca-700">Cadastre o fornecedor</Link>.</p>
              </div>
            </div>
            <label className="inline-flex items-center gap-2 text-xs text-slate-700">
              <input type="checkbox" checked={formItem.ativo} onChange={(e) => setFormItem({ ...formItem, ativo: e.target.checked })} /> Ativo
            </label>
            <button type="submit" className="w-full bg-marca-600 hover:bg-marca-700 text-white py-2.5 rounded-lg text-xs font-bold">Salvar</button>
          </form>
        </Modal>
      )}

      {movimento && (
        <ModalMovimento
          item={movimento.item}
          tipo={movimento.tipo}
          onFechar={() => setMovimento(null)}
          onSalvo={() => {
            setMovimento(null);
            recarregar();
          }}
        />
      )}

      {historico && <ModalHistorico item={historico} onFechar={() => setHistorico(null)} />}
    </div>
  );
}

function Modal({ titulo, onFechar, children }: { titulo: string; onFechar: () => void; children: React.ReactNode }) {
  return (
    <Janela onFechar={onFechar} rotulo={titulo} className="fixed inset-0 bg-black/40 z-50 flex items-end sm:items-center justify-center sm:p-4">
      <div className="bg-white w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl shadow-xl max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between px-5 py-3.5 border-b">
          <h2 className="font-bold text-slate-800 text-sm">{titulo}</h2>
          <button type="button" onClick={onFechar} className="p-1 text-slate-400 hover:text-slate-700"><X size={22} /></button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </Janela>
  );
}

const TITULO_MOVIMENTO: Record<EstoqueMovimento['tipo'], string> = {
  ENTRADA: 'Entrada de material',
  SAIDA: 'Saída / uso de material',
  AJUSTE: 'Ajuste de saldo (inventário)',
};

function ModalMovimento({ item, tipo, onFechar, onSalvo }: { item: EstoqueItem; tipo: EstoqueMovimento['tipo']; onFechar: () => void; onSalvo: () => void }) {
  const [quantidade, setQuantidade] = useState(tipo === 'AJUSTE' ? String(item.quantidade) : '');
  const [motivo, setMotivo] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [lancarConta, setLancarConta] = useState(false);
  const [valorCompra, setValorCompra] = useState('');
  const [vencimento, setVencimento] = useState(() => new Date(Date.now() + 30 * 864e5).toLocaleDateString('en-CA'));
  const [jaPago, setJaPago] = useState(false);
  const qtd = Number(quantidade.replace(',', '.')) || 0;
  // Sugestão: custo unitário × quantidade, até a pessoa digitar o valor da nota.
  const valorSugerido = item.custo_unitario ? Math.round(Number(item.custo_unitario) * qtd * 100) / 100 : 0;
  const valorFinal = Number(valorCompra.replace(',', '.')) || valorSugerido;
  const saldoFinal = tipo === 'ENTRADA' ? Number(item.quantidade) + qtd : tipo === 'SAIDA' ? Number(item.quantidade) - qtd : qtd;

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (tipo !== 'AJUSTE' && qtd <= 0) return;
    if (tipo === 'SAIDA' && saldoFinal < 0 && !await confirmar('A saída deixa o saldo negativo. Registrar mesmo assim?')) return;
    setSalvando(true);
    const { error } = await supabase.from('estoque_movimentos').insert({
      item_id: item.id,
      tipo,
      quantidade: qtd,
      motivo: motivo.trim() || null,
      criado_por: await emailUsuarioAtual(),
    });
    if (error) {
      setSalvando(false);
      return avisar.erro('Erro ao registrar: ' + error.message);
    }
    if (tipo === 'ENTRADA' && lancarConta && valorFinal > 0) {
      const { error: erroConta } = await supabase.from('financeiro_lancamentos').insert({
        tipo: 'DESPESA',
        categoria: 'Materiais / Dental',
        descricao: `Compra: ${item.nome}${motivo.trim() ? ` (${motivo.trim()})` : ''}`,
        valor: valorFinal,
        forma_pagamento: 'PIX',
        status: jaPago ? 'PAGO' : 'PENDENTE',
        data_vencimento: vencimento,
        fornecedor_id: item.fornecedor_id || null,
        criado_por: await emailUsuarioAtual(),
      });
      if (erroConta) avisar.erro('A entrada foi registrada, mas a despesa não: ' + erroConta.message);
      else avisar.sucesso('Entrada registrada e despesa lançada no financeiro.');
    }
    setSalvando(false);
    onSalvo();
  }

  return (
    <Modal titulo={`${TITULO_MOVIMENTO[tipo]} — ${item.nome}`} onFechar={onFechar}>
      <form onSubmit={salvar} className="space-y-3">
        <p className="text-xs text-slate-500">Saldo atual: <strong>{fmtQtd(item.quantidade)} {unidadeDaQuantidade(item.quantidade, item.unidade)}</strong></p>
        <div>
          <label htmlFor="estoque-quantidade" className={labelCls}>{tipo === 'AJUSTE' ? `Saldo contado (${item.unidade})` : `Quantidade (${item.unidade})`}</label>
          <input id="estoque-quantidade" autoFocus required type="number" min={0} step="0.01" className={inputCls} value={quantidade} onChange={(e) => setQuantidade(e.target.value)} />
        </div>
        <div>
          <label htmlFor="estoque-campo" className={labelCls}>{tipo === 'ENTRADA' ? 'Nota fiscal / fornecedor (opcional)' : 'Motivo (opcional)'}</label>
          <input id="estoque-campo" className={inputCls} value={motivo} onChange={(e) => setMotivo(e.target.value)}
            placeholder={tipo === 'SAIDA' ? 'Ex.: uso em atendimento, vencido, quebra...' : ''} />
        </div>
        {tipo === 'ENTRADA' && (
          <div className="border border-slate-200 rounded-lg p-3 space-y-2">
            <label className="flex items-center gap-2 text-xs font-bold text-slate-700">
              <input type="checkbox" checked={lancarConta} onChange={(e) => setLancarConta(e.target.checked)} />
              Lançar esta compra como despesa no financeiro
            </label>
            {lancarConta && (
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label htmlFor="estoque-valor-compra" className={labelCls}>Valor da compra (R$)</label>
                  <input id="estoque-valor-compra" inputMode="decimal" className={inputCls} placeholder={valorSugerido ? String(valorSugerido) : ''} value={valorCompra} onChange={(e) => setValorCompra(e.target.value)} />
                </div>
                <div>
                  <label htmlFor="estoque-vencimento" className={labelCls}>{jaPago ? 'Data do pagamento' : 'Vencimento'}</label>
                  <input id="estoque-vencimento" type="date" className={inputCls} value={vencimento} onChange={(e) => setVencimento(e.target.value)} />
                </div>
                <label className="col-span-2 flex items-center gap-2 text-xs text-slate-600">
                  <input type="checkbox" checked={jaPago} onChange={(e) => setJaPago(e.target.checked)} /> Já foi pago
                </label>
                {!item.fornecedor_id && <p className="col-span-2 text-[12px] text-slate-500">Dica: escolha o fornecedor no cadastro do material para somar nos totais dele.</p>}
              </div>
            )}
          </div>
        )}
        <p className="text-xs text-slate-600">Saldo após o registro: <strong className={saldoFinal < 0 ? 'text-rose-700' : ''}>{fmtQtd(saldoFinal)} {unidadeDaQuantidade(saldoFinal, item.unidade)}</strong></p>
        <button type="submit" disabled={salvando} className="w-full bg-marca-600 hover:bg-marca-700 text-white py-2.5 rounded-lg text-xs font-bold disabled:opacity-50">
          {salvando ? 'Registrando...' : 'Registrar'}
        </button>
      </form>
    </Modal>
  );
}

function ModalHistorico({ item, onFechar }: { item: EstoqueItem; onFechar: () => void }) {
  const [movs, setMovs] = useState<EstoqueMovimento[] | null>(null);

  useEffect(() => {
    let ativo = true;
    supabase
      .from('estoque_movimentos')
      .select('*')
      .eq('item_id', item.id)
      .order('criado_em', { ascending: false })
      .limit(200)
      .then(({ data }) => {
        if (ativo) setMovs((data as EstoqueMovimento[]) ?? []);
      });
    return () => {
      ativo = false;
    };
  }, [item.id]);

  return (
    <Modal titulo={`Histórico — ${item.nome}`} onFechar={onFechar}>
      {!movs ? (
        <Carregando texto="Carregando..." className="text-xs text-slate-400" />
      ) : movs.length === 0 ? (
        <p className="text-xs text-slate-400">Nenhuma movimentação.</p>
      ) : (
        <ul className="divide-y divide-slate-100 text-xs">
          {movs.map((m) => (
            <li key={m.id} className="py-2 flex items-start justify-between gap-3">
              <div>
                <div className="font-bold text-slate-700">
                  {m.tipo === 'ENTRADA' ? '+ ' : m.tipo === 'SAIDA' ? '− ' : '= '}
                  {fmtQtd(m.quantidade)} {unidadeDaQuantidade(m.quantidade, item.unidade)}
                  <span className="ml-2 font-normal text-slate-500">{m.tipo === 'AJUSTE' ? 'Ajuste' : m.tipo === 'ENTRADA' ? 'Entrada' : 'Saída'}</span>
                </div>
                {m.motivo && <div className="text-slate-600">{m.motivo}</div>}
              </div>
              <div className="text-right text-slate-400 shrink-0">
                {new Date(m.criado_em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}
                {m.criado_por && <div>{m.criado_por}</div>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}
