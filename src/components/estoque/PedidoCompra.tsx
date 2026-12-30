'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { unidadeDaQuantidade } from '@/lib/unidades';
import { Copy, Mail, MessageCircle, ShoppingCart, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { avisar } from '@/lib/avisos';
import { Modal as Janela } from '@/components/ui/Modal';
import {
  linkEmail,
  linkWhatsApp,
  mensagemPedido,
  montarPedidos,
  telefoneDoPedido,
  type Fornecedor,
  type GrupoPedido,
  type ItemEstoque,
} from '@/lib/fornecedores';

/** Pedido de compra automático: itens abaixo do mínimo agrupados por fornecedor, prontos para enviar. */
export function PedidoCompra({
  itens,
  fornecedores,
  onFechar,
}: {
  itens: ItemEstoque[];
  fornecedores: Fornecedor[];
  onFechar: () => void;
}) {
  const [grupos, setGrupos] = useState<GrupoPedido[]>(() => montarPedidos(itens, fornecedores));
  const [clinica, setClinica] = useState('clínica');

  useEffect(() => {
    let vivo = true;
    supabase
      .from('clinicas')
      .select('nome')
      .order('criado_em')
      .limit(1)
      .maybeSingle()
      .then(({ data }) => {
        if (vivo && data?.nome) setClinica(String(data.nome));
      });
    return () => {
      vivo = false;
    };
  }, []);

  const total = useMemo(() => grupos.reduce((s, g) => s + g.linhas.length, 0), [grupos]);

  function mudarQuantidade(gi: number, li: number, valor: string) {
    const n = Math.max(0, Number(valor.replace(',', '.')) || 0);
    setGrupos((atual) =>
      atual.map((g, i) => (i !== gi ? g : { ...g, linhas: g.linhas.map((l, j) => (j !== li ? l : { ...l, quantidade: n })) }))
    );
  }

  async function copiar(texto: string) {
    try {
      await navigator.clipboard.writeText(texto);
      avisar.sucesso('Pedido copiado.');
    } catch {
      avisar.erro('Não foi possível copiar. Selecione o texto e copie à mão.');
    }
  }

  return (
    <Janela onFechar={onFechar} rotulo="Pedido de compra" className="fixed inset-0 bg-black/40 z-50 flex items-end sm:items-center justify-center sm:p-4">
      <div className="bg-white w-full sm:max-w-2xl rounded-t-2xl sm:rounded-2xl shadow-xl max-h-[92vh] overflow-y-auto">
        <div className="px-5 py-3.5 border-b flex items-start justify-between gap-3 sticky top-0 bg-white z-10">
          <div>
            <h2 className="font-bold text-slate-800 text-sm flex items-center gap-2">
              <ShoppingCart size={18} /> Pedido de compra — {total} {total === 1 ? 'material' : 'materiais'} abaixo do mínimo
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              As quantidades são sugeridas (repor até o dobro do mínimo). Ajuste e envie ao fornecedor.
            </p>
          </div>
          <button type="button" onClick={onFechar} aria-label="Fechar pedido de compra" className="p-1 text-slate-400 hover:text-slate-700">
            <X size={22} aria-hidden="true" />
          </button>
        </div>
        <div className="p-5 space-y-5">
          {grupos.length === 0 && <p className="text-sm text-slate-500">Nada abaixo do mínimo. Tudo em dia.</p>}
          {grupos.map((g, gi) => {
            const texto = mensagemPedido(g, clinica);
            const wa = g.fornecedor ? linkWhatsApp(telefoneDoPedido(g.fornecedor), texto) : '';
            const mail = g.fornecedor ? linkEmail(g.fornecedor.email, `Pedido de compra - ${clinica}`, texto) : '';
            return (
              <section key={g.fornecedor?.id ?? 'sem'} className="border border-slate-200 rounded-xl overflow-hidden">
                <div className="bg-slate-50 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
                  <div className="font-bold text-sm text-slate-800">
                    {g.fornecedor?.nome ?? 'Sem fornecedor cadastrado'}
                    {g.fornecedor?.prazo_pagamento && (
                      <span className="ml-2 text-xs font-normal text-slate-500">prazo: {g.fornecedor.prazo_pagamento}</span>
                    )}
                  </div>
                  {g.fornecedor && (
                    <div className="flex flex-wrap gap-1.5">
                      {wa && (
                        <a href={wa} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs font-bold px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white">
                          <MessageCircle size={15} /> WhatsApp
                        </a>
                      )}
                      {mail && (
                        <a href={mail} className="inline-flex items-center gap-1 text-xs font-bold px-2.5 py-1.5 rounded-lg border border-slate-300 text-slate-700">
                          <Mail size={15} /> E-mail
                        </a>
                      )}
                      <button type="button" onClick={() => copiar(texto)} className="inline-flex items-center gap-1 text-xs font-bold px-2.5 py-1.5 rounded-lg border border-slate-300 text-slate-700">
                        <Copy size={15} /> Copiar
                      </button>
                    </div>
                  )}
                </div>
                {g.fornecedor && !wa && !mail && (
                  <p className="px-4 py-2 text-xs text-amber-800 bg-amber-50 border-t border-amber-100">
                    Este fornecedor não tem WhatsApp, telefone nem e-mail. <Link href="/fornecedores" className="underline">Complete o cadastro</Link> ou use Copiar.
                  </p>
                )}
                {!g.fornecedor && (
                  <p className="px-4 py-2 text-xs text-slate-600 border-t border-slate-100">
                    Escolha um fornecedor no cadastro destes materiais para gerar o pedido pronto.
                  </p>
                )}
                <ul className="divide-y divide-slate-100">
                  {g.linhas.map((l, li) => (
                    <li key={l.itemId} className="px-4 py-2 flex items-center justify-between gap-3 text-sm">
                      <span className="text-slate-700">{l.nome}</span>
                      <span className="flex items-center gap-1.5">
                        <input
                          type="number"
                          min={0}
                          step="0.01"
                          aria-label={`Quantidade de ${l.nome}`}
                          className="w-20 border border-slate-300 rounded-lg px-2 py-1 text-sm text-right"
                          value={l.quantidade}
                          onChange={(e) => mudarQuantidade(gi, li, e.target.value)}
                        />
                        <span className="text-xs text-slate-500 w-14">{unidadeDaQuantidade(l.quantidade, l.unidade)}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
          <div className="flex justify-end pt-1">
            <button type="button" onClick={onFechar} className="px-4 py-2 text-xs font-bold rounded-lg border border-slate-300 text-slate-700">
              Fechar
            </button>
          </div>
        </div>
      </div>
    </Janela>
  );
}
