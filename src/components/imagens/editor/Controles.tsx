/** Peças da barra lateral do editor de imagem. */
import type { ReactNode } from 'react';

export function Secao({ titulo: t, dica, children }: { titulo: string; dica?: string; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <div>
        <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">{t}</h3>
        {dica && <p className="text-[11px] text-slate-500 leading-snug mt-0.5">{dica}</p>}
      </div>
      {children}
    </section>
  );
}

export function Desliza({
  rotulo,
  valor,
  min,
  max,
  sufixo = '%',
  aoMudar,
}: {
  rotulo: string;
  valor: number;
  min: number;
  max: number;
  sufixo?: string;
  aoMudar: (v: number) => void;
}) {
  return (
    <label className="block">
      <span className="flex justify-between text-[11px] font-semibold text-slate-300">
        {rotulo}
        <span className="text-slate-400">
          {valor}
          {sufixo}
        </span>
      </span>
      <input type="range" min={min} max={max} value={valor} onChange={(e) => aoMudar(Number(e.target.value))} className="w-full accent-marca-500" />
    </label>
  );
}
