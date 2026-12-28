'use client';

import Link from 'next/link';
import { useState } from 'react';
import { X } from 'lucide-react';
import { textoDoAparelho, type Aparelho } from '@/lib/tutorialCenas';
import { Modal } from '@/components/ui/Modal';
import type { Plano } from '@/lib/planos';
import { passosParaPlano } from '@/lib/tutorial';
import { DemoTutorial, useAparelhoAtual } from './DemoTutorial';

export function Tutorial({
  plano,
  passo,
  onPasso,
  onFechar,
}: {
  plano: Plano | null;
  passo: number;
  onPasso: (p: number) => void;
  /** concluiu = chegou ao fim; o próximo "Tutorial" recomeça. */
  onFechar: (concluiu: boolean) => void;
}) {
  // null = segue o aparelho que está em uso; o botão Celular/Computador muda para todos os passos.
  const [escolhido, setAparelho] = useState<Aparelho | null>(null);
  const atualDaTela = useAparelhoAtual();
  const aparelho = escolhido ?? atualDaTela;
  const passos = passosParaPlano(plano);
  const i = Math.min(passo, passos.length - 1);
  const atual = passos[i];
  const ultimo = i === passos.length - 1;

  return (
    <Modal onFechar={() => onFechar(false)} rotulo="Tutorial" className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-slate-900/50 sm:p-4">
      <div className="w-full sm:max-w-md md:max-w-2xl max-h-[92vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl bg-white p-5 shadow-2xl">
        <div className="flex items-center justify-between">
          <p className="text-xs font-semibold text-slate-400">
            Passo {i + 1} de {passos.length}
          </p>
          <button type="button" onClick={() => onFechar(false)} title="Fechar tutorial" className="p-1 text-slate-400 hover:text-slate-700">
            <X size={20} />
          </button>
        </div>
        <div className="mt-1 h-1.5 rounded-full bg-slate-100">
          <div className="h-full rounded-full bg-marca-600 transition-[width]" style={{ width: `${((i + 1) / passos.length) * 100}%` }} />
        </div>
        <h2 className="mt-4 text-lg font-bold text-slate-900">{atual.titulo}</h2>
        {/* key: cada passo recomeça a sua demonstração */}
        <DemoTutorial key={atual.cena} cena={atual.cena} plano={plano} aparelho={aparelho} onAparelho={setAparelho} />
        <ul className="mt-3 space-y-1.5 text-sm text-slate-600 list-disc pl-5">
          {atual.itens.map((t) => (
            <li key={t}>{textoDoAparelho(t, aparelho)}</li>
          ))}
        </ul>
        {atual.href && (
          <Link href={atual.href} onClick={() => onFechar(false)} className="mt-3 inline-block text-sm font-semibold text-marca-600 hover:underline">
            Abrir esta tela →
          </Link>
        )}
        <div className="sticky -bottom-5 -mx-5 -mb-5 mt-3 flex items-center gap-2 bg-white px-5 py-3">
          {!ultimo && (
            <button type="button" onClick={() => onFechar(false)} className="text-xs text-slate-500 hover:text-slate-800">
              Pular
            </button>
          )}
          <span className="flex-1" />
          {i > 0 && (
            <button type="button" onClick={() => onPasso(i - 1)} className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50">
              Voltar
            </button>
          )}
          <button type="button" data-autofocus onClick={() => (ultimo ? onFechar(true) : onPasso(i + 1))} className="rounded-lg bg-marca-600 px-4 py-2 text-sm font-semibold text-white hover:bg-marca-700">
            {ultimo ? 'Concluir' : 'Próximo'}
          </button>
        </div>
      </div>
    </Modal>
  );
}
