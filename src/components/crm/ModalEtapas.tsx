'use client';

import { useState } from 'react';
import { ArrowDown, ArrowUp, Plus, Trash2, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { CORES_ETAPA, type EtapaCrm, type TipoEtapa } from '@/lib/crm';
import { Modal } from '@/components/ui/Modal';

type Linha = Omit<EtapaCrm, 'id'> & { id?: string };

const ROTULO_TIPO: Record<TipoEtapa, string> = {
  ABERTA: 'Em andamento',
  GANHO: 'Ganho (fechou)',
  PERDIDO: 'Perdido',
};

interface ModalEtapasProps {
  etapas: EtapaCrm[];
  /** Quantas negociações há em cada etapa (não deixa excluir etapa com cards). */
  contagem: Record<string, number>;
  onFechar: () => void;
  onSalvo: () => void;
}

/** Personaliza o funil: nomes, cores, ordem e tipo das etapas. */
export function ModalEtapas({ etapas, contagem, onFechar, onSalvo }: ModalEtapasProps) {
  const [linhas, setLinhas] = useState<Linha[]>(() =>
    [...etapas].sort((a, b) => a.ordem - b.ordem).map((e) => ({ ...e }))
  );
  const [removidas, setRemovidas] = useState<string[]>([]);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const alterar = (i: number, dados: Partial<Linha>) =>
    setLinhas((ls) => ls.map((l, j) => (j === i ? { ...l, ...dados } : l)));

  function mover(i: number, delta: number) {
    const j = i + delta;
    if (j < 0 || j >= linhas.length) return;
    setLinhas((ls) => {
      const novo = [...ls];
      [novo[i], novo[j]] = [novo[j], novo[i]];
      return novo;
    });
  }

  function remover(i: number) {
    const l = linhas[i];
    if (l.id && (contagem[l.id] ?? 0) > 0) {
      setErro(`Mova as ${contagem[l.id]} negociação(ões) de "${l.nome}" antes de excluir a etapa.`);
      return;
    }
    if (l.id) setRemovidas((r) => [...r, l.id as string]);
    setLinhas((ls) => ls.filter((_, j) => j !== i));
  }

  async function salvar() {
    setErro(null);
    if (linhas.some((l) => !l.nome.trim())) return setErro('Toda etapa precisa de um nome.');
    if (!linhas.some((l) => l.tipo === 'ABERTA')) {
      return setErro('O funil precisa de pelo menos uma etapa "Em andamento".');
    }
    setSalvando(true);
    for (const id of removidas) {
      const { error } = await supabase.from('crm_etapas').delete().eq('id', id);
      if (error) {
        setSalvando(false);
        return setErro('Não foi possível excluir uma etapa: ' + error.message);
      }
    }
    for (const [i, l] of linhas.entries()) {
      const dados = { nome: l.nome.trim(), cor: l.cor, tipo: l.tipo, ordem: i + 1 };
      const { error } = l.id
        ? await supabase.from('crm_etapas').update(dados).eq('id', l.id)
        : await supabase.from('crm_etapas').insert(dados);
      if (error) {
        setSalvando(false);
        return setErro(`Não foi possível salvar "${l.nome}": ${error.message}`);
      }
    }
    setSalvando(false);
    onSalvo();
  }

  return (
    <Modal onFechar={onFechar} rotulo="Etapas do funil" onClick={onFechar} className="fixed inset-0 bg-black/40 flex items-center justify-center p-4 z-50">
      <div onClick={(e) => e.stopPropagation()} className="bg-white rounded-xl border border-slate-200 shadow-lg w-full max-w-2xl text-xs">
        <div className="bg-marca-600 text-white px-4 py-2.5 flex items-center justify-between rounded-t-xl">
          <span className="font-bold text-sm">Etapas do funil</span>
          <button type="button" onClick={onFechar} className="p-1 hover:bg-white/15 rounded">
            <X size={20} />
          </button>
        </div>
        <div className="p-4 space-y-2 max-h-[70vh] overflow-auto">
          {linhas.map((l, i) => (
            <div key={l.id ?? `nova-${i}`} className="flex flex-wrap items-center gap-2 border border-slate-200 rounded p-2">
              <div className="flex flex-col">
                <button type="button" onClick={() => mover(i, -1)} disabled={i === 0} className="text-slate-500 hover:text-marca-700 disabled:opacity-30">
                  <ArrowUp size={16} />
                </button>
                <button type="button" onClick={() => mover(i, 1)} disabled={i === linhas.length - 1} className="text-slate-500 hover:text-marca-700 disabled:opacity-30">
                  <ArrowDown size={16} />
                </button>
              </div>
              <input
                value={l.nome}
                onChange={(e) => alterar(i, { nome: e.target.value })}
                className="flex-1 min-w-[10rem] border border-slate-300 rounded px-2 py-1.5 focus:outline-none focus:border-marca-600"
              />
              <select
                value={l.tipo}
                onChange={(e) => alterar(i, { tipo: e.target.value as TipoEtapa })}
                className="border border-slate-300 rounded px-2 py-1.5"
              >
                {(Object.keys(ROTULO_TIPO) as TipoEtapa[]).map((t) => (
                  <option key={t} value={t}>{ROTULO_TIPO[t]}</option>
                ))}
              </select>
              <div className="flex gap-0.5">
                {CORES_ETAPA.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => alterar(i, { cor: c })}
                    style={{ backgroundColor: c }}
                    className={`w-4 h-4 rounded-full border ${l.cor === c ? 'ring-2 ring-offset-1 ring-slate-700' : 'border-black/10'}`}
                    title={c}
                  />
                ))}
              </div>
              <span className="text-slate-400 w-14 text-right">{l.id ? `${contagem[l.id] ?? 0} card(s)` : 'nova'}</span>
              <button type="button" onClick={() => remover(i)} title="Excluir etapa" className="text-slate-500 hover:text-red-600">
                <Trash2 size={18} />
              </button>
            </div>
          ))}
          <button
            type="button"
            onClick={() => setLinhas((ls) => [...ls, { nome: 'Nova etapa', cor: CORES_ETAPA[0], tipo: 'ABERTA', ordem: ls.length + 1 }])}
            className="inline-flex items-center gap-1 text-marca-600 font-bold hover:underline"
          >
            <Plus size={16} /> Adicionar etapa
          </button>
          {erro && <p className="text-red-600 bg-red-50 border border-red-200 rounded px-3 py-2">{erro}</p>}
        </div>
        <div className="border-t border-slate-200 px-4 py-2.5 flex justify-end gap-2">
          <button type="button" onClick={onFechar} className="px-4 py-2 font-bold text-slate-600 hover:bg-slate-100 rounded-lg">Cancelar</button>
          <button type="button" onClick={salvar} disabled={salvando} className="bg-marca-600 hover:bg-marca-700 text-white px-4 py-2 rounded-lg font-bold disabled:opacity-50">
            {salvando ? 'Salvando...' : 'Salvar funil'}
          </button>
        </div>
      </div>
    </Modal>
  );
}
