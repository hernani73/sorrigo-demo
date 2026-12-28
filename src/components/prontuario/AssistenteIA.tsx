'use client';

import { useState } from 'react';
import { Sparkles } from 'lucide-react';
import { chamarIA } from '@/lib/ia/cliente';
import type { AlertasMedicamentosos, ResumoAnamnese } from '@/lib/ia/esquemas';

const botao =
  'inline-flex items-center gap-1.5 border border-slate-300 text-slate-700 text-xs font-bold px-3 py-2 rounded-lg hover:bg-slate-50 disabled:opacity-50';

function Lista({ titulo, itens }: { titulo: string; itens: string[] }) {
  if (!itens?.length) return null;
  return (
    <div>
      <p className="text-xs font-bold text-slate-600">{titulo}</p>
      <ul className="list-disc pl-5 text-sm text-slate-700">
        {itens.map((i, k) => <li key={k}>{i}</li>)}
      </ul>
    </div>
  );
}

/** Resumo da anamnese e conferência de medicamentos por IA. Só sugere: quem decide é o dentista. */
export function AssistenteIA({ pacienteId }: { pacienteId: string }) {
  const [carregando, setCarregando] = useState<'resumo' | 'alertas' | null>(null);
  const [erro, setErro] = useState('');
  const [resumo, setResumo] = useState<ResumoAnamnese | null>(null);
  const [alertas, setAlertas] = useState<AlertasMedicamentosos | null>(null);
  const [aviso, setAviso] = useState('');
  const [remedios, setRemedios] = useState('');
  const [aberto, setAberto] = useState(false);

  async function resumir() {
    setCarregando('resumo');
    setErro('');
    try {
      const r = await chamarIA<ResumoAnamnese>('/api/ia/clinico/resumo-anamnese', { pacienteId });
      setResumo(r.dados);
      setAviso(r.aviso);
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setCarregando(null);
    }
  }

  async function conferir() {
    const medicamentos = remedios.split(/[,;\n]/).map((m) => m.trim()).filter(Boolean);
    if (medicamentos.length === 0) return;
    setCarregando('alertas');
    setErro('');
    try {
      const r = await chamarIA<AlertasMedicamentosos>('/api/ia/clinico/alertas', { pacienteId, medicamentos });
      setAlertas(r.dados);
      setAviso(r.aviso);
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setCarregando(null);
    }
  }

  // Fechado por padrão: só um botão discreto, para não poluir a anamnese.
  if (!aberto) {
    return (
      <button type="button" onClick={() => setAberto(true)} className="sem-impressao inline-flex items-center gap-1.5 text-xs font-semibold text-marca-700 hover:underline">
        <Sparkles size={14} /> Assistente de IA
      </button>
    );
  }

  return (
    <section className="sem-impressao rounded-xl border border-marca-200 bg-marca-50/40 p-3 space-y-3">
      <h3 className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
        <Sparkles size={16} className="text-marca-600" /> Assistente de IA
      </h3>

      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={resumir} disabled={carregando !== null} className={botao}>
          {carregando === 'resumo' ? 'Resumindo...' : 'Resumir anamnese'}
        </button>
        <input
          value={remedios}
          onChange={(e) => setRemedios(e.target.value)}
          placeholder="Medicamentos a conferir (separe por vírgula)"
          aria-label="Medicamentos a conferir"
          className="flex-1 min-w-48 rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
        />
        <button type="button" onClick={conferir} disabled={carregando !== null || !remedios.trim()} className={botao}>
          {carregando === 'alertas' ? 'Conferindo...' : 'Conferir medicamentos'}
        </button>
      </div>

      {erro && <p role="alert" className="text-xs text-red-600">{erro}</p>}

      {resumo && (
        <div className="rounded-lg bg-white border border-slate-200 p-3 space-y-2">
          <p className="text-sm text-slate-800">{resumo.resumo}</p>
          <Lista titulo="Condições relevantes" itens={resumo.condicoes_relevantes} />
          <Lista titulo="Alergias" itens={resumo.alergias} />
          <Lista titulo="Medicamentos em uso" itens={resumo.medicamentos_em_uso} />
          <Lista titulo="Pontos de atenção" itens={resumo.pontos_de_atencao} />
          <Lista titulo="Perguntas pendentes" itens={resumo.perguntas_pendentes} />
        </div>
      )}

      {alertas && (
        <div className="rounded-lg bg-white border border-slate-200 p-3 space-y-2">
          {alertas.sem_alertas || alertas.alertas.length === 0 ? (
            <p className="text-sm text-slate-700">Nenhum alerta encontrado nos dados informados.</p>
          ) : (
            alertas.alertas.map((a, k) => (
              <div key={k} className="text-sm text-slate-800">
                <p>
                  <span className={`text-xs font-bold px-1.5 py-0.5 rounded ${a.gravidade === 'ALTA' ? 'bg-red-100 text-red-700' : a.gravidade === 'MEDIA' ? 'bg-amber-100 text-amber-700' : 'bg-slate-100 text-slate-600'}`}>
                    {a.gravidade}
                  </span>{' '}
                  <strong>{a.medicamento}</strong>: {a.motivo}
                </p>
                <p className="text-xs text-slate-500">Sugestão: {a.sugestao}</p>
              </div>
            ))
          )}
        </div>
      )}

      {(resumo || alertas) && aviso && <p className="text-[11px] text-slate-500">{aviso}</p>}
    </section>
  );
}
