'use client';

import { useState } from 'react';
import { Plus, X } from 'lucide-react';
import { avisar, confirmar } from '@/lib/avisos';
import { CONDICOES_BOCA, montarRegistroCondicao, nomeDaCondicao, type CondicaoBoca } from '@/lib/odontograma/condicoes';
import { excluirRegistroOdonto, inserirRegistros } from '@/lib/odontograma/registros';
import type { OdontogramaRegistro } from '@/types/database';

interface Props {
  pacienteId: string;
  registros: OdontogramaRegistro[];
  onAtualizar: () => void;
}

/** Linha fina acima da arcada: etiquetas das condições da boca toda e um "+" discreto para adicionar. */
export function CondicoesBoca({ pacienteId, registros, onAtualizar }: Props) {
  const [aberto, setAberto] = useState(false);
  const [salvando, setSalvando] = useState(false);

  const ativas = registros
    .map((r) => ({ id: r.id, nome: nomeDaCondicao(r.procedimento) }))
    .filter((c): c is { id: string; nome: string } => c.nome !== null);
  const disponiveis = CONDICOES_BOCA.filter((c) => !ativas.some((a) => a.nome === c.nome));

  async function adicionar(c: CondicaoBoca) {
    setAberto(false);
    setSalvando(true);
    const { error } = await inserirRegistros([montarRegistroCondicao(pacienteId, c)]);
    setSalvando(false);
    if (error) return avisar.erro('Não foi possível registrar: ' + error.message);
    onAtualizar();
  }

  async function remover(id: string, nome: string) {
    if (!(await confirmar(`Remover "${nome}" do prontuário?`, { perigo: true }))) return;
    const { error } = await excluirRegistroOdonto(id);
    if (error) return avisar.erro('Não foi possível remover: ' + error.message);
    onAtualizar();
  }

  if (ativas.length === 0 && disponiveis.length === 0) return null;

  return (
    <div className="relative flex flex-wrap items-center gap-1.5 text-[12px] min-h-5">
      {ativas.map((c) => (
        <span key={c.id} className="inline-flex items-center gap-1 rounded-full bg-amber-100 border border-amber-300 text-amber-900 font-semibold pl-2 pr-1 py-0.5">
          {c.nome}
          <button type="button" onClick={() => remover(c.id, c.nome)} aria-label={`Remover ${c.nome}`} className="text-amber-700 hover:text-red-600">
            <X size={12} />
          </button>
        </span>
      ))}
      {disponiveis.length > 0 && (
        <>
          <button
            type="button"
            onClick={() => setAberto((v) => !v)}
            disabled={salvando}
            aria-expanded={aberto}
            title="Condição que vale para a boca toda"
            className="inline-flex items-center gap-0.5 text-slate-500 hover:text-marca-700 font-medium"
          >
            <Plus size={13} /> Condição da boca
          </button>
          {aberto && (
            <div role="menu" className="absolute left-0 top-full mt-1 z-30 w-60 rounded-md border border-slate-300 bg-white py-1 shadow-lg">
              {disponiveis.map((c) => (
                <button key={c.nome} type="button" role="menuitem" onClick={() => adicionar(c)} className="w-full px-3 py-1.5 text-left text-[14px] text-slate-700 hover:bg-slate-100">
                  {c.nome} <span className="text-slate-400">({c.detalhe})</span>
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
