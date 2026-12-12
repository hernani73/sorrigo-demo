'use client';

import { useState } from 'react';
import { supabase } from '@/lib/supabase';
import { baixarDadosDoPaciente } from '@/lib/baixarDadosDoPaciente';
import { VERSAO_TERMOS } from '@/lib/legal';

type Props = {
  pacienteId: string;
  avisoEm: string | null | undefined;
  onRegistrado: (quando: string, versao: string) => void;
};

// LGPD na ficha: registra que o paciente foi informado sobre o tratamento dos seus dados
// (Aviso de Privacidade) e entrega a cópia dos dados quando ele pede (art. 18, II e V).
export default function PrivacidadePaciente({ pacienteId, avisoEm, onRegistrado }: Props) {
  const [salvando, setSalvando] = useState(false);
  const [exportando, setExportando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function registrar() {
    setSalvando(true);
    setErro(null);
    const quando = new Date().toISOString();
    const { error } = await supabase
      .from('pacientes')
      .update({ aviso_privacidade_em: quando, aviso_privacidade_versao: VERSAO_TERMOS })
      .eq('id', pacienteId);
    setSalvando(false);
    if (error) {
      setErro('Não foi possível registrar a ciência.');
      return;
    }
    onRegistrado(quando, VERSAO_TERMOS);
  }

  async function exportar() {
    setExportando(true);
    setErro(null);
    try {
      await baixarDadosDoPaciente(pacienteId);
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Erro inesperado.');
    }
    setExportando(false);
  }

  return (
    <div className="border-t border-slate-100 pt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div>
        <h3 className="text-xs font-bold text-slate-700">Privacidade (LGPD)</h3>
        <p className="text-xs text-slate-500">
          {avisoEm
            ? `Paciente informado sobre o tratamento dos seus dados em ${new Date(avisoEm).toLocaleDateString('pt-BR')}.`
            : 'Registre quando o paciente foi informado sobre o tratamento dos seus dados (aviso de privacidade). O atendimento não depende de consentimento.'}{' '}
          A cópia dos dados atende o pedido de acesso/portabilidade do paciente.
        </p>
        {erro && <p className="text-xs text-red-600 mt-1">{erro}</p>}
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2">
        {!avisoEm && (
          <button
            type="button"
            onClick={registrar}
            disabled={salvando}
            className="rounded-md border border-marca-300 px-3 py-1.5 text-sm font-medium text-marca-700 hover:bg-marca-50 disabled:opacity-50"
          >
            {salvando ? 'Registrando...' : 'Registrar ciência'}
          </button>
        )}
        <button
          type="button"
          onClick={exportar}
          disabled={exportando}
          className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          {exportando ? 'Gerando...' : 'Exportar dados do paciente'}
        </button>
      </div>
    </div>
  );
}
