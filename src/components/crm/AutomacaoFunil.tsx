import { CalendarCheck, CalendarX, FileCheck, FileText, Stethoscope, XCircle, Zap } from 'lucide-react';

// Espelha os gatilhos de supabase/migrations/20261230_crm_automacao.sql.
const REGRAS = [
  { Icone: FileText, quando: 'Orçamento enviado', entao: 'Orçamento apresentado', cor: 'text-orange-600 bg-orange-50' },
  { Icone: FileCheck, quando: 'Orçamento aprovado', entao: 'Fechado (ganho)', cor: 'text-emerald-600 bg-emerald-50' },
  { Icone: XCircle, quando: 'Orçamento recusado', entao: 'Perdido', cor: 'text-slate-600 bg-slate-100' },
  { Icone: CalendarCheck, quando: 'Consulta marcada', entao: 'Avaliação agendada', cor: 'text-amber-600 bg-amber-50' },
  { Icone: Stethoscope, quando: 'Paciente atendido', entao: 'Avaliado, falta orçamento', cor: 'text-teal-600 bg-teal-50' },
  { Icone: CalendarX, quando: 'Faltou ou desmarcou', entao: 'Contato feito, remarcar hoje', cor: 'text-rose-600 bg-rose-50' },
];

/** Mostra o que o funil faz sozinho. */
export function AutomacaoFunil() {
  return (
    <section aria-label="Automação do funil" className="rounded-xl border border-marca-200 bg-gradient-to-r from-marca-50 to-white p-3">
      <h2 className="flex items-center gap-1.5 font-bold text-marca-700">
        <Zap size={16} /> O funil anda sozinho
      </h2>
      <p className="text-slate-500">Orçamento e agenda movem os cartões, sem digitar de novo.</p>
      <ul className="mt-2 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
        {REGRAS.map(({ Icone, quando, entao, cor }) => (
          <li key={quando} className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white p-2">
            <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${cor}`}>
              <Icone size={16} />
            </span>
            <span>
              <span className="block font-semibold text-slate-700">{quando}</span>
              <span className="block text-slate-500">→ {entao}</span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
