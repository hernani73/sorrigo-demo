'use client';

import { useState } from 'react';
import { ClipboardList, Trash2, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import type { OdontogramaRegistro } from '@/types/database';
import { extrairDadosProcedimento } from '@/lib/prontuario';
import {
  MIGRATION_DETALHES,
  endodontiaInicial,
  erroDeColunaAusente,
  etapasDoRegistro,
  semColunaDetalhes,
  tipoDetalhe,
  type DetalhesProcedimento,
  type NotaHistorico,
} from '@/lib/detalhesClinicos';
import { Modal } from '@/components/ui/Modal';

const campo =
  'w-full border border-slate-300 rounded-md px-2 py-1.5 text-sm text-slate-700 bg-white focus:outline-none focus:border-marca-600 placeholder:text-slate-400';

function paraCampoData(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

function deCampoData(valor: string): string | null {
  const d = new Date(valor);
  return valor && !Number.isNaN(d.getTime()) ? d.toISOString() : null;
}

interface Props {
  registro: OdontogramaRegistro;
  onFechar: () => void;
  onSalvo: () => void;
}

/** Anotações das etapas realizadas de um procedimento (data, texto e autor). Vale para qualquer procedimento. */
export function ModalEtapasProcedimento({ registro, onFechar, onSalvo }: Props) {
  const titulo = extrairDadosProcedimento(registro).titulo;
  const semColuna = semColunaDetalhes(registro);
  const [notas, setNotas] = useState<NotaHistorico[]>(() => etapasDoRegistro(registro));
  const [texto, setTexto] = useState('');
  const [data, setData] = useState(() => paraCampoData(new Date().toISOString()));
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function autorAtual(): Promise<string | null> {
    const { data: s } = await supabase.auth.getSession();
    return s.session?.user.email ?? null;
  }

  async function inserir() {
    const t = texto.trim();
    if (!t) return;
    const autor = await autorAtual();
    setNotas((n) => [...n, { em: deCampoData(data) ?? new Date().toISOString(), texto: t, autor }]);
    setTexto('');
    setData(paraCampoData(new Date().toISOString()));
  }

  async function gravar() {
    setErro(null);
    setSalvando(true);
    let final = notas;
    if (texto.trim()) {
      final = [...notas, { em: deCampoData(data) ?? new Date().toISOString(), texto: texto.trim(), autor: await autorAtual() }];
    }
    final = final.filter((n) => n.texto.trim());
    const atual: DetalhesProcedimento = registro.detalhes ?? {};
    const detalhes: DetalhesProcedimento =
      tipoDetalhe(registro.procedimento) === 'ENDODONTIA'
        ? { ...atual, endodontia: { ...(atual.endodontia ?? endodontiaInicial(registro)), historico: final } }
        : { ...atual, etapas: final };
    const { error } = await supabase.from('odontograma_registros').update({ detalhes }).eq('id', registro.id);
    setSalvando(false);
    if (error) {
      setErro(
        erroDeColunaAusente(error.message)
          ? `Ainda não é possível gravar: rode a migration ${MIGRATION_DETALHES} no Supabase e recarregue a página.`
          : 'Não foi possível gravar: ' + error.message
      );
      return;
    }
    onSalvo();
  }

  const ordenadas = notas
    .map((nota, i) => ({ nota, i }))
    .sort((a, b) => new Date(b.nota.em).getTime() - new Date(a.nota.em).getTime());

  return (
    <Modal
      onFechar={onFechar}
      rotulo="Anotações das etapas do procedimento"
      onClick={onFechar}
      className="fixed inset-0 bg-black/40 flex items-center justify-center p-2 sm:p-4 z-50"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white shadow-xl rounded-md w-full max-w-2xl max-h-[92vh] flex flex-col"
      >
        <div className="relative px-12 py-3 border-b border-slate-200 text-center">
          <span className="text-[15px] font-semibold text-marca-600 flex items-center justify-center gap-2">
            <ClipboardList size={18} /> Etapas realizadas | {titulo}
          </span>
          {registro.numero_dente ? (
            <div className="text-xs text-slate-500 mt-0.5">Dente {registro.numero_dente}</div>
          ) : null}
          <button
            type="button"
            onClick={onFechar}
            title="Fechar"
            className="absolute right-2 top-3 bg-marca-600 hover:bg-marca-700 text-white rounded-sm p-0.5"
          >
            <X size={18} />
          </button>
        </div>

        <div className="flex-1 overflow-auto p-4 space-y-3">
          {semColuna && (
            <p className="bg-amber-50 border border-amber-300 text-amber-900 rounded px-3 py-2 text-sm">
              Rode a migration {MIGRATION_DETALHES} no Supabase para poder gravar as anotações.
            </p>
          )}
          <div className="flex flex-col gap-2">
            <input
              type="datetime-local"
              value={data}
              onChange={(e) => setData(e.target.value)}
              title="Data e hora da etapa"
              className={`${campo} sm:w-56`}
            />
            <textarea
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              rows={3}
              placeholder="O que foi feito nesta etapa (ex.: Anestesia, isolamento absoluto, abertura coronária e instrumentação até a lima 25)"
              className={`${campo} resize-y`}
            />
            <button
              type="button"
              onClick={inserir}
              disabled={!texto.trim()}
              className="self-start rounded-md bg-marca-600 hover:bg-marca-700 text-white text-sm font-bold px-4 py-1.5 disabled:bg-slate-300"
            >
              Adicionar etapa
            </button>
          </div>

          {ordenadas.length === 0 ? (
            <p className="text-sm text-slate-500">Nenhuma etapa anotada ainda.</p>
          ) : (
            <ul className="space-y-2">
              {ordenadas.map(({ nota, i }) => (
                <li key={i} className="flex flex-col sm:flex-row gap-2 border border-slate-200 rounded-md p-2 bg-slate-50">
                  <input
                    type="datetime-local"
                    value={paraCampoData(nota.em)}
                    onChange={(e) => {
                      const iso = deCampoData(e.target.value);
                      if (iso) setNotas((n) => n.map((x, j) => (j === i ? { ...x, em: iso } : x)));
                    }}
                    title="Editar data e hora"
                    className={`${campo} sm:w-52 shrink-0 text-xs`}
                  />
                  <div className="flex-1 min-w-0">
                    <textarea
                      value={nota.texto}
                      onChange={(e) => setNotas((n) => n.map((x, j) => (j === i ? { ...x, texto: e.target.value } : x)))}
                      rows={Math.min(6, Math.max(2, nota.texto.split('\n').length))}
                      className={`${campo} resize-y`}
                    />
                    {nota.autor && <div className="text-xs text-slate-400 mt-0.5">{nota.autor}</div>}
                  </div>
                  <button
                    type="button"
                    onClick={() => setNotas((n) => n.filter((_, j) => j !== i))}
                    title="Remover anotação"
                    className="text-slate-400 hover:text-red-600 p-1 self-start"
                  >
                    <Trash2 size={16} />
                  </button>
                </li>
              ))}
            </ul>
          )}
          {erro && <p className="text-red-600 bg-red-50 border border-red-200 rounded px-3 py-2 text-sm">{erro}</p>}
        </div>

        <div className="px-4 py-3 border-t border-slate-200 flex justify-end gap-2">
          <button type="button" onClick={onFechar} className="px-4 py-1.5 rounded-md border border-slate-300 text-sm text-slate-700 hover:bg-slate-50">
            Cancelar
          </button>
          <button
            type="button"
            onClick={gravar}
            disabled={salvando || semColuna}
            className="px-4 py-1.5 rounded-md bg-marca-600 hover:bg-marca-700 text-white text-sm font-bold disabled:bg-slate-300"
          >
            {salvando ? 'Gravando…' : 'Gravar anotações'}
          </button>
        </div>
      </div>
    </Modal>
  );
}
