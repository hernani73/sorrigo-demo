'use client';

// Faixas cinzas listradas na grade da agenda nos horários de pausa (almoço, férias...).
// Ficam atrás dos agendamentos e não pegam o clique: tocar no horário ainda abre a marcação,
// que avisa da pausa antes de salvar.
import { Coffee } from 'lucide-react';
import { HORARIOS_GRADE, horaParaMinutos } from '@/lib/agenda';

export interface FaixaPausa {
  chave: string;
  inicio: string; // HH:MM
  fim: string; // HH:MM
  rotulo: string;
}

const LISTRAS = 'repeating-linear-gradient(135deg, rgba(100,116,139,0.10) 0 8px, rgba(100,116,139,0.20) 8px 16px)';

export function FaixasPausa({ faixas, alturaLinha, compacto }: { faixas: FaixaPausa[]; alturaLinha: number; compacto?: boolean }) {
  const primeira = horaParaMinutos(HORARIOS_GRADE[0]);
  const fimGrade = horaParaMinutos(HORARIOS_GRADE[HORARIOS_GRADE.length - 1]) + 30;
  return (
    <>
      {faixas.map((f) => {
        const ini = Math.max(horaParaMinutos(f.inicio), primeira);
        const fim = Math.min(f.fim === '23:59' ? 24 * 60 : horaParaMinutos(f.fim), fimGrade);
        if (fim <= ini) return null;
        return (
          <div
            key={f.chave}
            aria-hidden
            className="absolute inset-x-0 pointer-events-none border-y border-slate-300/70"
            style={{ top: ((ini - primeira) / 30) * alturaLinha, height: ((fim - ini) / 30) * alturaLinha, background: LISTRAS }}
          >
            <span
              className={`inline-flex items-center gap-1 m-1 rounded bg-white/85 font-bold text-slate-600 ${
                compacto ? 'text-[11px] px-1' : 'text-xs px-1.5 py-0.5'
              }`}
            >
              <Coffee size={compacto ? 11 : 13} /> {f.rotulo}
            </span>
          </div>
        );
      })}
    </>
  );
}
