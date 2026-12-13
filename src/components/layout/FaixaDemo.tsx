import { MODO_DEMO } from '@/lib/demo';

/** Selo fixo avisando que é uma demonstração com dados fictícios. */
export function FaixaDemo() {
  if (!MODO_DEMO) return null;
  return (
    <div
      role="note"
      className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] md:bottom-auto md:top-1.5 left-1/2 -translate-x-1/2 z-[100] pointer-events-none rounded-full bg-amber-400/95 px-3 py-0.5 text-[13px] font-semibold text-amber-950 shadow-md whitespace-nowrap"
    >
      Demonstração · dados fictícios
    </div>
  );
}
