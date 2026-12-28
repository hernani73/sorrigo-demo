'use client';

import { useRef, useState } from 'react';
import { Check, ClipboardList, Pencil, Trash2, X } from 'lucide-react';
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
import { confirmar } from '@/lib/avisos';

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
  /** Chamado a cada gravação (a janela continua aberta). */
  onSalvo: () => void;
}

function formatarData(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? ''
    : d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

/**
 * Anotações das etapas realizadas de um procedimento (data, texto e autor). Vale para qualquer
 * procedimento, mesmo já Realizado. Cada ação grava na hora: não há botão "Gravar".
 */
export function ModalEtapasProcedimento({ registro, onFechar, onSalvo }: Props) {
  const titulo = extrairDadosProcedimento(registro).titulo;
  const semColuna = semColunaDetalhes(registro);
  const [notas, setNotas] = useState<NotaHistorico[]>(() => etapasDoRegistro(registro));
  const [texto, setTexto] = useState('');
  const [data, setData] = useState(() => paraCampoData(new Date().toISOString()));
  const [editando, setEditando] = useState<{ i: number; texto: string; data: string } | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  // Última versão gravada de `detalhes`, para as gravações seguintes não perderem as seções já salvas.
  const detalhesRef = useRef<DetalhesProcedimento>(registro.detalhes ?? {});

  async function autorAtual(): Promise<string | null> {
    const { data: s } = await supabase.auth.getSession();
    return s.session?.user.email ?? null;
  }

  /** Grava a lista inteira de etapas; só atualiza a tela se o Supabase aceitar. */
  async function persistir(proximas: NotaHistorico[]): Promise<boolean> {
    setErro(null);
    setSalvando(true);
    const atual = detalhesRef.current;
    const detalhes: DetalhesProcedimento =
      tipoDetalhe(registro.procedimento) === 'ENDODONTIA'
        ? { ...atual, endodontia: { ...(atual.endodontia ?? endodontiaInicial(registro)), historico: proximas } }
        : { ...atual, etapas: proximas };
    const { error } = await supabase.from('odontograma_registros').update({ detalhes }).eq('id', registro.id);
    setSalvando(false);
    if (error) {
      setErro(
        erroDeColunaAusente(error.message)
          ? `Ainda não é possível gravar: rode a migration ${MIGRATION_DETALHES} no Supabase e recarregue a página.`
          : 'Não foi possível gravar: ' + error.message
      );
      return false;
    }
    detalhesRef.current = detalhes;
    setNotas(proximas);
    onSalvo();
    return true;
  }

  async function adicionar() {
    const t = texto.trim();
    if (!t) return;
    const nova: NotaHistorico = { em: deCampoData(data) ?? new Date().toISOString(), texto: t, autor: await autorAtual() };
    if (await persistir([...notas, nova])) {
      setTexto('');
      setData(paraCampoData(new Date().toISOString()));
    }
  }

  async function salvarEdicao() {
    if (!editando) return;
    const t = editando.texto.trim();
    if (!t) return setErro('Escreva o texto da etapa ou remova a anotação.');
    const iso = deCampoData(editando.data);
    const ok = await persistir(
      notas.map((n, j) => (j === editando.i ? { ...n, texto: t, em: iso ?? n.em } : n))
    );
    if (ok) setEditando(null);
  }

  async function remover(i: number) {
    if (!(await confirmar('Remover esta anotação de etapa?', { perigo: true }))) return;
    await persistir(notas.filter((_, j) => j !== i));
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
              onClick={adicionar}
              disabled={!texto.trim() || salvando || semColuna}
              className="self-start rounded-md bg-marca-600 hover:bg-marca-700 text-white text-sm font-bold px-4 py-1.5 disabled:bg-slate-300"
            >
              Adicionar etapa
            </button>
          </div>

          {ordenadas.length === 0 ? (
            <p className="text-sm text-slate-500">Nenhuma etapa anotada ainda.</p>
          ) : (
            <ul className="space-y-2">
              {ordenadas.map(({ nota, i }) =>
                editando?.i === i ? (
                  <li key={i} className="border-2 border-marca-600/40 rounded-md p-2 bg-marca-50/40 space-y-2">
                    <input
                      type="datetime-local"
                      value={editando.data}
                      onChange={(e) => setEditando({ ...editando, data: e.target.value })}
                      className={`${campo} sm:w-56`}
                    />
                    <textarea
                      autoFocus
                      value={editando.texto}
                      onChange={(e) => setEditando({ ...editando, texto: e.target.value })}
                      rows={Math.min(8, Math.max(3, editando.texto.split('\n').length))}
                      className={`${campo} resize-y`}
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={salvarEdicao}
                        disabled={salvando}
                        className="inline-flex items-center gap-1 rounded-md bg-marca-600 hover:bg-marca-700 text-white text-sm font-bold px-3 py-1 disabled:bg-slate-300"
                      >
                        <Check size={16} /> Salvar
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditando(null)}
                        className="rounded-md border border-slate-300 text-sm text-slate-700 px-3 py-1 hover:bg-slate-50"
                      >
                        Cancelar
                      </button>
                    </div>
                  </li>
                ) : (
                  <li key={i} className="flex gap-2 border border-slate-200 rounded-md p-2.5 bg-slate-50">
                    <div className="flex-1 min-w-0">
                      <div className="text-xs font-semibold text-slate-500">{formatarData(nota.em)}</div>
                      <p className="text-sm text-slate-800 whitespace-pre-wrap break-words mt-0.5">{nota.texto}</p>
                      {nota.autor && <div className="text-xs text-slate-400 mt-0.5">{nota.autor}</div>}
                    </div>
                    <button
                      type="button"
                      onClick={() => setEditando({ i, texto: nota.texto, data: paraCampoData(nota.em) })}
                      title="Editar etapa"
                      className="text-slate-400 hover:text-marca-600 p-1 self-start"
                    >
                      <Pencil size={16} />
                    </button>
                    <button
                      type="button"
                      onClick={() => remover(i)}
                      title="Remover etapa"
                      className="text-slate-400 hover:text-red-600 p-1 self-start"
                    >
                      <Trash2 size={16} />
                    </button>
                  </li>
                )
              )}
            </ul>
          )}
          {erro && <p className="text-red-600 bg-red-50 border border-red-200 rounded px-3 py-2 text-sm">{erro}</p>}
        </div>

        <div className="px-4 py-3 border-t border-slate-200 flex items-center justify-between gap-2">
          <span className="text-xs text-slate-500">{salvando ? 'Gravando…' : 'As alterações são gravadas na hora.'}</span>
          <button type="button" onClick={onFechar} className="px-4 py-1.5 rounded-md bg-marca-600 hover:bg-marca-700 text-white text-sm font-bold">
            Fechar
          </button>
        </div>
      </div>
    </Modal>
  );
}
