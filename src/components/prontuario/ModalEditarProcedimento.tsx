'use client';

import { useState, type FormEvent } from 'react';
import { Check, Eye, Clock, CheckCircle2, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import type { OdontogramaRegistro, StatusOdontograma } from '@/types/database';
import { useCatalogoProcedimentos } from '@/lib/useCatalogoProcedimentos';
import {
  denteValido,
  lerProcedimentoParaEdicao,
  montarProcedimentoEditado,
} from '@/lib/prontuario';
import { Modal } from '@/components/ui/Modal';

const FACES = ['Oclusal', 'Vestibular', 'Lingual', 'Mesial', 'Distal'];
const DENTE_INTEIRO = 'Dente Inteiro';

const OPCOES_STATUS: { valor: StatusOdontograma; rotulo: string; icone: typeof Eye }[] = [
  { valor: 'OBSERVADO', rotulo: 'Observado', icone: Eye },
  { valor: 'PLANEJADO', rotulo: 'A Realizar', icone: Clock },
  { valor: 'REALIZADO', rotulo: 'Realizado', icone: CheckCircle2 },
];

interface ModalEditarProcedimentoProps {
  registro: OdontogramaRegistro;
  onFechar: () => void;
  onSalvo: () => void;
}

/** Corrige um procedimento já lançado: nome, dente, faces, status, valor e data. */
export function ModalEditarProcedimento({ registro, onFechar, onSalvo }: ModalEditarProcedimentoProps) {
  const original = lerProcedimentoParaEdicao(registro);
  const { catalogo } = useCatalogoProcedimentos();

  const [titulo, setTitulo] = useState(original.titulo);
  const [dente, setDente] = useState(String(registro.numero_dente ?? ''));
  const [faces, setFaces] = useState<string[]>(() =>
    (registro.face || DENTE_INTEIRO)
      .split(',')
      .map((f) => f.trim())
      .filter(Boolean)
  );
  const [status, setStatus] = useState<StatusOdontograma>(
    (String(registro.status || 'PLANEJADO').toUpperCase() as StatusOdontograma) || 'PLANEJADO'
  );
  const [valor, setValor] = useState(registro.valor ? String(registro.valor) : '');
  const [dataISO, setDataISO] = useState(original.dataISO);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  function alternarFace(face: string) {
    if (face === DENTE_INTEIRO) {
      setFaces([DENTE_INTEIRO]);
      return;
    }
    setFaces((atual) => {
      const semInteiro = atual.filter((f) => f !== DENTE_INTEIRO);
      const nova = semInteiro.includes(face)
        ? semInteiro.filter((f) => f !== face)
        : FACES.filter((f) => f === face || semInteiro.includes(f)); // mantém a ordem padrão
      return nova.length > 0 ? nova : [DENTE_INTEIRO];
    });
  }

  async function salvar(e: FormEvent) {
    e.preventDefault();
    setErro(null);

    const numeroDente = Number(dente);
    if (!titulo.trim()) return setErro('Informe o procedimento.');
    if (!denteValido(numeroDente)) return setErro('Dente inválido. Use a numeração 11–48 (ou 51–85).');
    if (!dataISO) return setErro('Informe a data.');

    const valorNumerico = status === 'OBSERVADO' ? 0 : valor ? Number(valor.replace(',', '.')) : 0;
    if (Number.isNaN(valorNumerico) || valorNumerico < 0) return setErro('Valor inválido.');

    const alteracoes: Partial<OdontogramaRegistro> = {
      procedimento: montarProcedimentoEditado(titulo, dataISO, original.sufixo),
      numero_dente: numeroDente,
      face: faces.join(', '),
      status,
      valor: valorNumerico,
    };
    // criado_em ordena a lista; acompanha a data escolhida (também nos importados).
    if (dataISO !== original.dataISO) {
      alteracoes.criado_em = `${dataISO}T12:00:00-03:00`;
    }

    setSalvando(true);
    const { error } = await supabase
      .from('odontograma_registros')
      .update(alteracoes)
      .eq('id', registro.id);
    setSalvando(false);

    if (error) {
      setErro('Não foi possível salvar: ' + error.message);
      return;
    }
    onSalvo();
  }

  const campo =
    'w-full border border-slate-300 rounded px-3 py-1.5 text-xs focus:outline-none focus:border-marca-600';

  return (
    <Modal onFechar={onFechar} rotulo="Editar procedimento"
      onClick={onFechar}
      className="fixed inset-0 bg-black/40 flex items-center justify-center p-4 z-50"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-xl border border-slate-200 shadow-lg w-full max-w-lg"
      >
        <div className="bg-marca-600 text-white px-4 py-3 flex items-center justify-between rounded-t-xl">
          <span className="font-bold text-sm">Editar procedimento</span>
          <button type="button" onClick={onFechar} className="p-1 hover:bg-white/15 rounded">
            <X size={20} />
          </button>
        </div>

        <form onSubmit={salvar} className="p-4 space-y-3 text-xs">
          <div>
            <label htmlFor="modaleditarprocedimento-procedimento" className="block font-bold text-slate-700 mb-1">Procedimento</label>
            <input id="modaleditarprocedimento-procedimento"
              type="text"
              list="catalogo-procedimentos"
              value={titulo}
              onChange={(e) => setTitulo(e.target.value)}
              className={campo}
              autoFocus
            />
            <datalist id="catalogo-procedimentos">
              {catalogo.flatMap((c) => c.itens).map((item) => (
                <option key={item} value={item} />
              ))}
            </datalist>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="modaleditarprocedimento-dente" className="block font-bold text-slate-700 mb-1">Dente</label>
              <input id="modaleditarprocedimento-dente"
                type="number"
                inputMode="numeric"
                value={dente}
                onChange={(e) => setDente(e.target.value)}
                className={campo}
              />
            </div>
            <div>
              <label htmlFor="modaleditarprocedimento-campo" className="block font-bold text-slate-700 mb-1">
                {status === 'REALIZADO' ? 'Data de realização' : 'Data'}
              </label>
              <input id="modaleditarprocedimento-campo"
                type="date"
                value={dataISO}
                onChange={(e) => setDataISO(e.target.value)}
                className={campo}
              />
            </div>
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">Faces</label>
            <div className="flex flex-wrap gap-1.5">
              {[DENTE_INTEIRO, ...FACES].map((face) => {
                const marcada = faces.includes(face);
                return (
                  <button
                    key={face}
                    type="button"
                    onClick={() => alternarFace(face)}
                    className={`px-2.5 py-1 rounded border font-semibold transition ${
                      marcada
                        ? 'bg-marca-600 border-marca-600 text-white'
                        : 'border-slate-300 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {face}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 items-end">
            <div>
              <label className="block font-bold text-slate-700 mb-1">Status</label>
              <div className="grid grid-cols-3 gap-1 bg-slate-100 p-1 rounded-lg">
                {OPCOES_STATUS.map(({ valor: v, rotulo, icone: Icone }) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setStatus(v)}
                    className={`flex items-center justify-center gap-1 py-1.5 rounded-md font-bold transition ${
                      status === v ? 'bg-white text-marca-600 shadow-2xs' : 'text-slate-500'
                    }`}
                  >
                    <Icone size={15} /> {rotulo}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label htmlFor="modaleditarprocedimento-valor-r" className="block font-bold text-slate-700 mb-1">Valor (R$)</label>
              <input id="modaleditarprocedimento-valor-r"
                type="text"
                inputMode="decimal"
                placeholder="0,00"
                value={status === 'OBSERVADO' ? '' : valor}
                disabled={status === 'OBSERVADO'}
                onChange={(e) => setValor(e.target.value)}
                className={`${campo} disabled:bg-slate-100`}
              />
            </div>
          </div>

          {erro && (
            <p className="text-red-600 bg-red-50 border border-red-200 rounded px-3 py-2">{erro}</p>
          )}

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onFechar}
              className="px-4 py-2 font-bold text-slate-600 hover:bg-slate-100 rounded-lg"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={salvando}
              className="inline-flex items-center gap-1.5 bg-marca-600 hover:bg-marca-700 text-white px-4 py-2 rounded-lg font-bold transition disabled:opacity-50"
            >
              <Check size={18} /> {salvando ? 'Salvando...' : 'Salvar alterações'}
            </button>
          </div>
        </form>
      </div>
    </Modal>
  );
}
