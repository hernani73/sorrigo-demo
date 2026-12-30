'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { moeda, tokenSessao } from '@/lib/gestao';
import { limparCPF, validarCPF } from '@/lib/cpf';
import {
  formatarDocumento,
  linkEmail,
  linkWhatsApp,
  resumoDeCompras,
  somenteDigitos,
  telefoneDoPedido,
  validarCNPJ,
  type Fornecedor,
  type LancamentoResumo,
} from '@/lib/fornecedores';
import { Building2, Mail, MessageCircle, Package, Pencil, Plus, Search, Trash2, Truck, Wand2, X } from 'lucide-react';
import { RecursoBloqueado } from '@/components/layout/RecursoBloqueado';
import { planoAtual, planoLibera, type Plano } from '@/lib/planos';
import { avisar, confirmar } from '@/lib/avisos';
import { Modal as Janela } from '@/components/ui/Modal';
import { Carregando } from '@/components/ui/Carregando';

const inputCls =
  'w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-marca-500';
const labelCls = 'block text-xs font-bold text-slate-700 mb-1';

type FormFornecedor = Omit<Fornecedor, 'id'> & { id?: string };

const VAZIO: FormFornecedor = {
  nome: '',
  razao_social: '',
  segmento: '',
  documento: '',
  telefone: '',
  whatsapp: '',
  email: '',
  contato: '',
  endereco: '',
  cidade: '',
  uf: '',
  prazo_pagamento: '',
  observacoes: '',
  ativo: true,
};

interface ItemLigado {
  id: string;
  nome: string;
  fornecedor_id: string | null;
  ativo: boolean;
}

interface Lancamento extends LancamentoResumo {
  id: string;
  descricao: string | null;
  fornecedor_id: string | null;
}

export default function FornecedoresPage() {
  const [plano, setPlano] = useState<Plano | null>(null);
  useEffect(() => {
    planoAtual().then(setPlano);
  }, []);
  const [lista, setLista] = useState<Fornecedor[]>([]);
  const [itens, setItens] = useState<ItemLigado[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [busca, setBusca] = useState('');
  const [mostrarInativos, setMostrarInativos] = useState(false);
  const [form, setForm] = useState<FormFornecedor | null>(null);
  const [detalhe, setDetalhe] = useState<Fornecedor | null>(null);

  const recarregar = useCallback(async () => {
    const [f, i] = await Promise.all([
      supabase.from('fornecedores').select('*').order('nome', { ascending: true }),
      supabase.from('estoque_itens').select('id, nome, fornecedor_id, ativo'),
    ]);
    setLista((f.data as Fornecedor[]) ?? []);
    setItens((i.data as ItemLigado[]) ?? []);
    setErro(f.error?.message ?? null);
    setCarregando(false);
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    recarregar();
  }, [recarregar]);

  const visiveis = useMemo(() => {
    const t = busca.trim().toLowerCase();
    const digitos = somenteDigitos(busca);
    return lista.filter((f) => {
      if (!mostrarInativos && !f.ativo) return false;
      if (!t) return true;
      return (
        [f.nome, f.razao_social, f.segmento, f.contato, f.email, f.cidade].some((c) => c?.toLowerCase().includes(t)) ||
        (digitos.length >= 3 && [f.documento, f.telefone, f.whatsapp].some((c) => somenteDigitos(c).includes(digitos)))
      );
    });
  }, [lista, busca, mostrarInativos]);

  const itensPorFornecedor = useMemo(() => {
    const m = new Map<string, number>();
    for (const i of itens) if (i.fornecedor_id && i.ativo) m.set(i.fornecedor_id, (m.get(i.fornecedor_id) ?? 0) + 1);
    return m;
  }, [itens]);

  async function excluir(f: Fornecedor) {
    const vinculos = itens.filter((i) => i.fornecedor_id === f.id).length;
    const aviso = vinculos
      ? `Excluir "${f.nome}"? ${vinculos} material(is) e as despesas ligadas a ele ficam sem fornecedor. Para guardar o histórico, prefira arquivar.`
      : `Excluir "${f.nome}"? Para guardar o histórico, prefira arquivar.`;
    if (!(await confirmar(aviso, { perigo: true }))) return;
    const { error } = await supabase.from('fornecedores').delete().eq('id', f.id);
    if (error) return avisar.erro('Erro ao excluir: ' + error.message);
    recarregar();
  }

  if (plano && !planoLibera(plano, 'estoque')) {
    return <RecursoBloqueado titulo="Fornecedores" />;
  }

  return (
    <div className="p-4 md:p-6 space-y-4 max-w-6xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-800 flex items-center gap-2">
            <Truck size={24} className="text-marca-600" /> Fornecedores
          </h1>
          <p className="text-xs text-slate-500">
            Quem vende para o consultório: contatos, materiais que fornece e o que foi comprado. Ligado ao{' '}
            <Link href="/estoque" className="underline text-marca-700">estoque</Link> e às despesas do{' '}
            <Link href="/financeiro" className="underline text-marca-700">financeiro</Link>.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setForm({ ...VAZIO })}
          className="inline-flex items-center gap-1.5 bg-marca-600 hover:bg-marca-700 text-white text-xs font-bold px-3.5 py-2 rounded-lg"
        >
          <Plus size={19} /> Novo fornecedor
        </button>
      </div>

      {erro && (
        <div className="bg-amber-50 border border-amber-200 text-amber-800 text-xs rounded-lg p-3">
          Não foi possível ler os fornecedores ({erro}). Confira se a migration
          <code className="mx-1 font-mono">20270107_fornecedores.sql</code> foi rodada.
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search size={18} className="absolute left-3 top-2.5 text-slate-400" />
          <input
            className={`${inputCls} pl-9`}
            placeholder="Buscar por nome, CNPJ, telefone, contato ou cidade..."
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
          />
        </div>
        <label className="inline-flex items-center gap-2 text-xs text-slate-600">
          <input type="checkbox" checked={mostrarInativos} onChange={(e) => setMostrarInativos(e.target.checked)} />
          Mostrar arquivados
        </label>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
        {carregando ? (
          <div className="p-6">
            <Carregando texto="Carregando..." className="text-xs text-slate-400" />
          </div>
        ) : visiveis.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            <Building2 className="mx-auto mb-2 text-slate-300" size={32} />
            {lista.length === 0 ? 'Nenhum fornecedor cadastrado ainda.' : 'Nenhum fornecedor encontrado.'}
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-[13px] uppercase text-slate-500">
              <tr>
                <th className="text-left px-4 py-2.5">Fornecedor</th>
                <th className="text-left px-4 py-2.5">Contato</th>
                <th className="text-left px-4 py-2.5">Cidade</th>
                <th className="text-right px-4 py-2.5">Materiais</th>
                <th className="px-4 py-2.5" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visiveis.map((f) => (
                <tr key={f.id} className={`hover:bg-slate-50 ${f.ativo ? '' : 'opacity-60'}`}>
                  <td className="px-4 py-2.5">
                    <button type="button" onClick={() => setDetalhe(f)} className="text-left">
                      <div className="font-semibold text-slate-800">{f.nome}</div>
                      <div className="text-xs text-slate-500">
                        {[f.documento ? formatarDocumento(f.documento) : null, f.segmento].filter(Boolean).join(' · ') || '—'}
                      </div>
                    </button>
                  </td>
                  <td className="px-4 py-2.5 text-slate-600">
                    <div>{f.contato || '—'}</div>
                    <div className="text-xs text-slate-500">{telefoneDoPedido(f) || f.email || ''}</div>
                  </td>
                  <td className="px-4 py-2.5 text-slate-600">{[f.cidade, f.uf].filter(Boolean).join('/') || '—'}</td>
                  <td className="px-4 py-2.5 text-right text-slate-600">{itensPorFornecedor.get(f.id) ?? 0}</td>
                  <td className="px-4 py-2.5 text-right whitespace-nowrap">
                    <button type="button" title="Editar" onClick={() => setForm({ ...VAZIO, ...f })} className="p-1 text-slate-400 hover:text-marca-600">
                      <Pencil size={18} />
                    </button>
                    <button type="button" title="Excluir" onClick={() => excluir(f)} className="p-1 text-slate-400 hover:text-red-600">
                      <Trash2 size={18} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {form && (
        <ModalForm
          inicial={form}
          existentes={lista}
          onFechar={() => setForm(null)}
          onSalvo={() => {
            setForm(null);
            recarregar();
          }}
        />
      )}
      {detalhe && (
        <ModalDetalhe
          fornecedor={detalhe}
          itens={itens.filter((i) => i.fornecedor_id === detalhe.id)}
          onFechar={() => setDetalhe(null)}
          onEditar={() => {
            setForm({ ...VAZIO, ...detalhe });
            setDetalhe(null);
          }}
        />
      )}
    </div>
  );
}

function Modal({ titulo, onFechar, largo, children }: { titulo: string; onFechar: () => void; largo?: boolean; children: React.ReactNode }) {
  return (
    <Janela onFechar={onFechar} rotulo={titulo} className="fixed inset-0 bg-black/40 z-50 flex items-end sm:items-center justify-center sm:p-4">
      <div className={`bg-white w-full ${largo ? 'sm:max-w-2xl' : 'sm:max-w-lg'} rounded-t-2xl sm:rounded-2xl shadow-xl max-h-[92vh] overflow-y-auto`}>
        <div className="flex items-center justify-between px-5 py-3.5 border-b">
          <h2 className="font-bold text-slate-800 text-sm">{titulo}</h2>
          <button type="button" onClick={onFechar} className="p-1 text-slate-400 hover:text-slate-700">
            <X size={22} />
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </Janela>
  );
}

function ModalForm({
  inicial,
  existentes,
  onFechar,
  onSalvo,
}: {
  inicial: FormFornecedor;
  existentes: Fornecedor[];
  onFechar: () => void;
  onSalvo: () => void;
}) {
  const [f, setF] = useState<FormFornecedor>({ ...inicial, documento: formatarDocumento(inicial.documento) });
  const [salvando, setSalvando] = useState(false);
  const [consultando, setConsultando] = useState(false);
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null);
  const set = (campo: keyof FormFornecedor, valor: string | boolean) => setF((a) => ({ ...a, [campo]: valor }));
  const digitos = somenteDigitos(f.documento);

  async function consultarCnpj() {
    setAviso(null);
    if (!validarCNPJ(digitos)) return setAviso({ ok: false, texto: 'Digite um CNPJ válido (14 números) para consultar.' });
    setConsultando(true);
    try {
      const token = await tokenSessao();
      const r = await fetch(`/api/cnpj?cnpj=${digitos}`, { headers: { Authorization: `Bearer ${token ?? ''}` } });
      const corpo = await r.json().catch(() => ({}));
      if (!r.ok) return setAviso({ ok: false, texto: corpo.erro ?? 'Não foi possível consultar o CNPJ.' });
      const d = corpo.dados as Record<string, string>;
      // Só preenche o que está vazio: o que a pessoa já digitou não é trocado.
      setF((a) => ({
        ...a,
        nome: a.nome || d.nome,
        razao_social: a.razao_social || d.razao_social,
        segmento: a.segmento || d.segmento,
        telefone: a.telefone || d.telefone,
        email: a.email || d.email,
        endereco: a.endereco || d.endereco,
        cidade: a.cidade || d.cidade,
        uf: a.uf || d.uf,
      }));
      const ativa = !d.situacao || /ativa/i.test(d.situacao);
      setAviso({
        ok: ativa,
        texto: ativa ? 'Dados preenchidos pela Receita. Confira e salve.' : `Atenção: a situação deste CNPJ na Receita é "${d.situacao}".`,
      });
    } finally {
      setConsultando(false);
    }
  }

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (digitos && !(digitos.length === 14 ? validarCNPJ(digitos) : digitos.length === 11 && validarCPF(limparCPF(digitos)))) {
      return setAviso({ ok: false, texto: 'CNPJ ou CPF inválido. Confira os números.' });
    }
    const nome = f.nome.trim();
    const repetido = existentes.find((x) => x.id !== f.id && x.nome.trim().toLowerCase() === nome.toLowerCase());
    if (repetido && !(await confirmar(`Já existe um fornecedor chamado "${repetido.nome}". Cadastrar outro com o mesmo nome?`))) return;
    const limpo = (v?: string | null) => v?.trim() || null;
    const { id, ...resto } = f;
    const payload = {
      ...resto,
      nome,
      razao_social: limpo(f.razao_social),
      segmento: limpo(f.segmento),
      documento: digitos || null,
      telefone: limpo(f.telefone),
      whatsapp: limpo(f.whatsapp),
      email: limpo(f.email)?.toLowerCase() ?? null,
      contato: limpo(f.contato),
      endereco: limpo(f.endereco),
      cidade: limpo(f.cidade),
      uf: limpo(f.uf)?.toUpperCase() ?? null,
      prazo_pagamento: limpo(f.prazo_pagamento),
      observacoes: limpo(f.observacoes),
      atualizado_em: new Date().toISOString(),
    };
    setSalvando(true);
    const { error } = id
      ? await supabase.from('fornecedores').update(payload).eq('id', id)
      : await supabase.from('fornecedores').insert(payload);
    setSalvando(false);
    if (error) {
      return setAviso({
        ok: false,
        texto: error.code === '23505' ? 'Já existe um fornecedor com este CNPJ/CPF.' : 'Erro ao salvar: ' + error.message,
      });
    }
    onSalvo();
  }

  return (
    <Modal titulo={f.id ? 'Editar fornecedor' : 'Novo fornecedor'} onFechar={onFechar} largo>
      <form onSubmit={salvar} className="space-y-3">
        <div>
          <label htmlFor="forn-doc" className={labelCls}>CNPJ ou CPF</label>
          <div className="flex gap-2">
            <input
              id="forn-doc"
              inputMode="numeric"
              className={inputCls}
              placeholder="00.000.000/0000-00"
              value={f.documento ?? ''}
              onChange={(e) => set('documento', formatarDocumento(e.target.value))}
            />
            <button
              type="button"
              onClick={consultarCnpj}
              disabled={consultando || digitos.length !== 14}
              title="Preenche nome, endereço, telefone e e-mail pela Receita"
              className="inline-flex items-center gap-1.5 whitespace-nowrap border border-marca-600 text-marca-700 hover:bg-marca-50 disabled:opacity-40 text-xs font-bold px-3 rounded-lg"
            >
              <Wand2 size={16} /> {consultando ? 'Consultando…' : 'Buscar dados'}
            </button>
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="sm:col-span-2">
            <label htmlFor="forn-nome" className={labelCls}>Nome *</label>
            <input id="forn-nome" required className={inputCls} value={f.nome} onChange={(e) => set('nome', e.target.value)} />
          </div>
          <div>
            <label htmlFor="forn-razao" className={labelCls}>Razão social</label>
            <input id="forn-razao" className={inputCls} value={f.razao_social ?? ''} onChange={(e) => set('razao_social', e.target.value)} />
          </div>
          <div>
            <label htmlFor="forn-segmento" className={labelCls}>Segmento</label>
            <input id="forn-segmento" className={inputCls} placeholder="Ex.: Materiais odontológicos" value={f.segmento ?? ''} onChange={(e) => set('segmento', e.target.value)} />
          </div>
          <div>
            <label htmlFor="forn-contato" className={labelCls}>Pessoa de contato</label>
            <input id="forn-contato" className={inputCls} value={f.contato ?? ''} onChange={(e) => set('contato', e.target.value)} />
          </div>
          <div>
            <label htmlFor="forn-prazo" className={labelCls}>Prazo de pagamento</label>
            <input id="forn-prazo" className={inputCls} placeholder="Ex.: 28 dias, à vista" value={f.prazo_pagamento ?? ''} onChange={(e) => set('prazo_pagamento', e.target.value)} />
          </div>
          <div>
            <label htmlFor="forn-whats" className={labelCls}>WhatsApp</label>
            <input id="forn-whats" inputMode="tel" className={inputCls} value={f.whatsapp ?? ''} onChange={(e) => set('whatsapp', e.target.value)} />
          </div>
          <div>
            <label htmlFor="forn-tel" className={labelCls}>Telefone</label>
            <input id="forn-tel" inputMode="tel" className={inputCls} value={f.telefone ?? ''} onChange={(e) => set('telefone', e.target.value)} />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="forn-email" className={labelCls}>E-mail</label>
            <input id="forn-email" type="email" className={inputCls} value={f.email ?? ''} onChange={(e) => set('email', e.target.value)} />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="forn-end" className={labelCls}>Endereço</label>
            <input id="forn-end" className={inputCls} value={f.endereco ?? ''} onChange={(e) => set('endereco', e.target.value)} />
          </div>
          <div>
            <label htmlFor="forn-cidade" className={labelCls}>Cidade</label>
            <input id="forn-cidade" className={inputCls} value={f.cidade ?? ''} onChange={(e) => set('cidade', e.target.value)} />
          </div>
          <div>
            <label htmlFor="forn-uf" className={labelCls}>UF</label>
            <input id="forn-uf" maxLength={2} className={inputCls} value={f.uf ?? ''} onChange={(e) => set('uf', e.target.value.toUpperCase())} />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="forn-obs" className={labelCls}>Observações</label>
            <textarea id="forn-obs" rows={2} className={inputCls} value={f.observacoes ?? ''} onChange={(e) => set('observacoes', e.target.value)} />
          </div>
        </div>
        <label className="inline-flex items-center gap-2 text-xs text-slate-600">
          <input type="checkbox" checked={f.ativo} onChange={(e) => set('ativo', e.target.checked)} />
          Ativo (desmarque para arquivar sem apagar o histórico)
        </label>
        {aviso && (
          <p className={`text-xs rounded-lg px-3 py-2 border ${aviso.ok ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-amber-50 border-amber-200 text-amber-900'}`}>
            {aviso.texto}
          </p>
        )}
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onFechar} className="px-4 py-2 text-xs font-bold rounded-lg border border-slate-300 text-slate-700">
            Cancelar
          </button>
          <button type="submit" disabled={salvando} className="px-4 py-2 text-xs font-bold rounded-lg bg-marca-600 hover:bg-marca-700 text-white disabled:opacity-50">
            {salvando ? 'Salvando…' : 'Salvar'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function ModalDetalhe({
  fornecedor: f,
  itens,
  onFechar,
  onEditar,
}: {
  fornecedor: Fornecedor;
  itens: ItemLigado[];
  onFechar: () => void;
  onEditar: () => void;
}) {
  const [compras, setCompras] = useState<Lancamento[] | null>(null);
  useEffect(() => {
    let vivo = true;
    supabase
      .from('financeiro_lancamentos')
      .select('id, descricao, valor, status, tipo, data_vencimento, fornecedor_id')
      .eq('fornecedor_id', f.id)
      .order('data_vencimento', { ascending: false })
      .limit(200)
      .then(({ data }) => {
        if (vivo) setCompras((data as Lancamento[]) ?? []);
      });
    return () => {
      vivo = false;
    };
  }, [f.id]);

  const hoje = new Date().toLocaleDateString('en-CA');
  const resumo = compras ? resumoDeCompras(compras, hoje) : null;
  const tel = telefoneDoPedido(f);
  const wa = linkWhatsApp(tel, '');
  const mail = linkEmail(f.email, '', '');

  return (
    <Modal titulo={f.nome} onFechar={onFechar} largo>
      <div className="space-y-4 text-sm">
        <div className="flex flex-wrap gap-2">
          {wa && (
            <a href={wa} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-lg bg-emerald-600 text-white">
              <MessageCircle size={16} /> WhatsApp
            </a>
          )}
          {mail && (
            <a href={mail} className="inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-lg border border-slate-300 text-slate-700">
              <Mail size={16} /> E-mail
            </a>
          )}
          <button type="button" onClick={onEditar} className="inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-lg border border-slate-300 text-slate-700">
            <Pencil size={16} /> Editar
          </button>
        </div>

        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-slate-700">
          {[
            ['Razão social', f.razao_social],
            ['CNPJ/CPF', f.documento ? formatarDocumento(f.documento) : null],
            ['Segmento', f.segmento],
            ['Contato', f.contato],
            ['Telefone', f.telefone],
            ['WhatsApp', f.whatsapp],
            ['E-mail', f.email],
            ['Prazo de pagamento', f.prazo_pagamento],
            ['Endereço', [f.endereco, [f.cidade, f.uf].filter(Boolean).join('/')].filter(Boolean).join(' · ')],
            ['Observações', f.observacoes],
          ]
            .filter(([, v]) => v)
            .map(([k, v]) => (
              <div key={k as string}>
                <dt className="text-[12px] font-bold uppercase text-slate-400">{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
        </dl>

        <section>
          <h3 className="text-xs font-bold uppercase text-slate-500 mb-1.5">Compras (despesas ligadas a este fornecedor)</h3>
          {!resumo ? (
            <Carregando texto="Carregando..." className="text-xs text-slate-400" />
          ) : compras && compras.length === 0 ? (
            <p className="text-xs text-slate-500">
              Nenhuma despesa ligada ainda. Ao lançar uma despesa no <Link href="/financeiro" className="underline">financeiro</Link>, escolha este fornecedor.
            </p>
          ) : (
            <>
              <div className="grid grid-cols-3 gap-2 mb-2">
                <div className="bg-slate-50 rounded-lg p-2.5"><div className="text-[12px] text-slate-500">Pago</div><div className="font-bold">{moeda(resumo.pago)}</div></div>
                <div className="bg-slate-50 rounded-lg p-2.5"><div className="text-[12px] text-slate-500">A pagar</div><div className="font-bold">{moeda(resumo.aPagar)}</div></div>
                <div className={`rounded-lg p-2.5 ${resumo.vencido ? 'bg-red-50' : 'bg-slate-50'}`}><div className="text-[12px] text-slate-500">Vencido</div><div className={`font-bold ${resumo.vencido ? 'text-red-700' : ''}`}>{moeda(resumo.vencido)}</div></div>
              </div>
              <ul className="divide-y divide-slate-100 text-xs">
                {(compras ?? []).slice(0, 8).map((c) => (
                  <li key={c.id} className="flex justify-between gap-3 py-1.5">
                    <span className="truncate text-slate-700">{c.descricao || 'Despesa'}</span>
                    <span className="whitespace-nowrap text-slate-500">
                      {c.data_vencimento ? new Date(`${c.data_vencimento}T12:00:00`).toLocaleDateString('pt-BR') : ''} · {moeda(Number(c.valor))} · {c.status === 'PAGO' ? 'pago' : 'pendente'}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>

        <section>
          <h3 className="text-xs font-bold uppercase text-slate-500 mb-1.5 flex items-center gap-1.5"><Package size={14} /> Materiais que fornece ({itens.length})</h3>
          {itens.length === 0 ? (
            <p className="text-xs text-slate-500">Nenhum material ligado. No <Link href="/estoque" className="underline">estoque</Link>, escolha este fornecedor no cadastro do material.</p>
          ) : (
            <p className="text-xs text-slate-700">{itens.map((i) => i.nome).join(', ')}</p>
          )}
        </section>
      </div>
    </Modal>
  );
}
