'use client';

import { useLayoutEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';

export interface PainelRaizAberto {
  dente: number;
  x: number;
  y: number;
}

export type RetentorRaiz = 'NENHUM' | 'PINO' | 'NUCLEO';

export interface EscolhaRaiz {
  canal: boolean;
  retratamento: boolean;
  retentor: RetentorRaiz;
}

interface PainelRaizProps {
  painel: PainelRaizAberto | null;
  salvando?: boolean;
  onFechar: () => void;
  /** Lança os procedimentos escolhidos como "A realizar". */
  onLancar: (dente: number, escolha: EscolhaRaiz) => void;
}

/**
 * Painel aberto ao clicar na raiz do dente: já deixa marcado o tratamento de canal e permite
 * incluir pino ou núcleo (um dos dois). Tudo é lançado de uma vez como "A realizar".
 */
export function PainelRaiz(props: PainelRaizProps) {
  const { painel } = props;
  // A chave recomeça o formulário a cada abertura: canal marcado, sem pino/núcleo.
  return painel ? <PainelRaizForm key={`${painel.dente}-${painel.x}-${painel.y}`} {...props} painel={painel} /> : null;
}

function PainelRaizForm({
  painel,
  salvando = false,
  onFechar,
  onLancar,
}: Omit<PainelRaizProps, 'painel'> & { painel: PainelRaizAberto }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const [canal, setCanal] = useState(true);
  const [retratamento, setRetratamento] = useState(false);
  const [retentor, setRetentor] = useState<RetentorRaiz>('NENHUM');

  // Mantém o painel dentro da tela.
  useLayoutEffect(() => {
    if (!ref.current) return;
    const { width, height } = ref.current.getBoundingClientRect();
    const margem = 8;
    setPos({
      left: Math.max(margem, Math.min(painel.x, window.innerWidth - width - margem)),
      top: Math.max(margem, Math.min(painel.y, window.innerHeight - height - margem)),
    });
  }, [painel]);

  const nada = !canal && retentor === 'NENHUM';
  const opcao = 'flex items-center gap-2 rounded-md px-2 py-1.5 text-sm text-slate-700 hover:bg-slate-50 cursor-pointer';

  return (
    <>
      <div className="fixed inset-0 z-40" onClick={onFechar} aria-hidden />
      <div
        ref={ref}
        role="dialog"
        aria-label={`Procedimentos da raiz do dente ${painel.dente}`}
        style={{ left: pos?.left ?? painel.x, top: pos?.top ?? painel.y, visibility: pos ? 'visible' : 'hidden' }}
        className="fixed z-50 w-72 rounded-xl border border-slate-200 bg-white p-3 shadow-xl"
      >
        <div className="mb-2 flex items-center justify-between">
          <p className="text-sm font-bold text-slate-800">Dente {painel.dente} · raiz</p>
          <button type="button" onClick={onFechar} aria-label="Fechar" className="text-slate-400 hover:text-slate-700">
            <X size={16} />
          </button>
        </div>

        <label className={opcao}>
          <input type="checkbox" checked={canal} onChange={(e) => setCanal(e.target.checked)} />
          <span className="font-semibold">Tratamento de canal</span>
        </label>
        {canal && (
          <div className="ml-7 mb-1 flex gap-1">
            {[false, true].map((re) => (
              <button
                key={String(re)}
                type="button"
                onClick={() => setRetratamento(re)}
                className={`rounded-md px-2 py-1 text-xs font-semibold border ${
                  retratamento === re
                    ? 'border-marca-600 bg-marca-50 text-marca-700'
                    : 'border-slate-200 text-slate-500 hover:bg-slate-50'
                }`}
              >
                {re ? 'Retratamento' : 'Tratamento'}
              </button>
            ))}
          </div>
        )}

        <p className="mt-2 px-2 text-xs font-bold uppercase tracking-wide text-slate-400">Retentor (um dos dois)</p>
        {(
          [
            ['NENHUM', 'Nenhum'],
            ['PINO', 'Pino de fibra de vidro'],
            ['NUCLEO', 'Núcleo metálico fundido'],
          ] as [RetentorRaiz, string][]
        ).map(([valor, rotulo]) => (
          <label key={valor} className={opcao}>
            <input type="radio" name={`retentor-${painel.dente}`} checked={retentor === valor} onChange={() => setRetentor(valor)} />
            {rotulo}
          </label>
        ))}

        <p className="mt-2 px-2 text-xs text-slate-500">Os itens marcados entram como “A realizar”.</p>
        <div className="mt-3 flex justify-end gap-2">
          <button type="button" onClick={onFechar} className="rounded-lg px-3 py-1.5 text-sm font-semibold text-slate-600 hover:bg-slate-100">
            Cancelar
          </button>
          <button
            type="button"
            disabled={nada || salvando}
            onClick={() => onLancar(painel.dente, { canal, retratamento, retentor })}
            className="rounded-lg bg-red-600 px-3 py-1.5 text-sm font-bold text-white hover:bg-red-700 disabled:opacity-40"
          >
            {salvando ? 'Lançando...' : 'Lançar a realizar'}
          </button>
        </div>
      </div>
    </>
  );
}
