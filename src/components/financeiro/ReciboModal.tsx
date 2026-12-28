'use client';

import { useEffect, useState } from 'react';
import { Printer, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { formatarCPF } from '@/lib/cpf';
import { valorPorExtenso } from '@/lib/extenso';
import { moeda, tratamentoDentista, useProfissionais } from '@/lib/gestao';
import { useClinicaAtual } from '@/lib/useClinicaAtual';
import { Modal } from '@/components/ui/Modal';
import { AssinarDocumento } from '@/components/AssinarDocumento';

export interface PagamentoDoRecibo {
  data_pagamento: string;
  valor: number;
  forma_pagamento: string;
  parcelas: number;
  observacao?: string | null;
}

export function ReciboModal({
  pacienteId,
  pagamento,
  aoFechar,
}: {
  pacienteId: string;
  pagamento: PagamentoDoRecibo;
  aoFechar: () => void;
}) {
  const [paciente, setPaciente] = useState<{ nome: string; cpf: string | null } | null>(null);
  const [referente, setReferente] = useState(pagamento.observacao || 'tratamento odontológico');
  const clinica = useClinicaAtual();
  const { profissionais } = useProfissionais();
  const ativos = profissionais.filter((p) => p.ativo);
  const dentista = ativos.find((p) => p.padrao) ?? ativos[0];

  useEffect(() => {
    let ativo = true;
    supabase
      .from('pacientes')
      .select('nome, cpf')
      .eq('id', pacienteId)
      .single()
      .then(({ data }) => {
        if (ativo && data) setPaciente(data);
      });
    return () => {
      ativo = false;
    };
  }, [pacienteId]);

  const valor = Number(pagamento.valor);
  const data = new Date(`${pagamento.data_pagamento}T12:00:00`).toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
  const forma =
    pagamento.parcelas > 1 ? `${pagamento.forma_pagamento} em ${pagamento.parcelas}x` : pagamento.forma_pagamento;
  const pronto = paciente !== null && clinica !== null;

  return (
    <Modal onFechar={aoFechar} rotulo="Recibo de pagamento" className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/50 p-4">
      <div
        className="mx-auto max-w-2xl rounded-xl bg-white p-4 shadow-xl space-y-3"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-800">Recibo de pagamento</h3>
          <button type="button" onClick={aoFechar} title="Fechar" className="p-1 text-slate-400 hover:text-slate-700">
            <X size={20} />
          </button>
        </div>

        <label className="block text-xs font-bold text-slate-700">
          Referente a
          <input
            type="text"
            value={referente}
            onChange={(e) => setReferente(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium"
          />
        </label>

        <div id="area-impressao-documento" className="rounded-lg border border-slate-300 p-8 text-slate-900">
          <div className="text-center border-b-2 border-slate-800 pb-3 mb-6">
            <h2 className="text-lg font-bold uppercase tracking-wide">{clinica?.nome}</h2>
          </div>
          <div className="flex items-baseline justify-between mb-6">
            <h3 className="text-base font-bold uppercase tracking-widest">Recibo</h3>
            <span className="text-lg font-extrabold">{moeda(valor)}</span>
          </div>
          <p className="text-sm leading-loose text-justify">
            Recebemos de <strong>{paciente?.nome}</strong>
            {paciente?.cpf ? `, CPF ${formatarCPF(paciente.cpf)},` : ''} a quantia de{' '}
            <strong>
              {moeda(valor)} ({valorPorExtenso(valor)})
            </strong>
            , paga por {forma}, referente a {referente.trim() || 'tratamento odontológico'}.
          </p>
          <p className="text-sm mt-8 text-right">{data}</p>
          <div className="mt-16 mx-auto w-72 border-t border-slate-800 pt-1 text-center text-xs">
            {dentista && (
              <>
                <div className="font-bold">
                  {tratamentoDentista(dentista.sexo)} {dentista.nome_completo || dentista.nome}
                </div>
                <div>
                  {[dentista.cro && `CRO ${dentista.cro}`, dentista.cpf && `CPF ${formatarCPF(dentista.cpf)}`]
                    .filter(Boolean)
                    .join(' • ')}
                </div>
              </>
            )}
          </div>
        </div>

        <p className="text-xs text-slate-500">
          Para o Imposto de Renda, dentista que atende como pessoa física também precisa emitir o Receita
          Saúde, no aplicativo da Receita Federal.
        </p>
        {pronto && (
          <AssinarDocumento
            titulo="Recibo de pagamento"
            cabecalho={[clinica?.nome, dentista && (dentista.nome_completo || dentista.nome), dentista?.cro && `CRO ${dentista.cro}`]
              .filter(Boolean)
              .join(' - ')}
            texto={[
              `RECIBO ${moeda(valor)}`,
              '',
              `Recebemos de ${paciente?.nome}${paciente?.cpf ? `, CPF ${formatarCPF(paciente.cpf)},` : ''} a quantia de ${moeda(valor)} (${valorPorExtenso(valor)}), paga por ${forma}, referente a ${referente.trim() || 'tratamento odontológico'}.`,
              '',
              data,
            ].join('\n')}
          />
        )}
        <button
          type="button"
          disabled={!pronto}
          onClick={() => window.print()}
          className="w-full flex items-center justify-center gap-2 rounded-lg bg-slate-900 hover:bg-slate-800 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
        >
          <Printer size={18} /> Imprimir / Salvar PDF
        </button>
      </div>
    </Modal>
  );
}
