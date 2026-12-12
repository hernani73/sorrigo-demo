'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { CheckCircle2, Printer } from 'lucide-react';
import { AssinaturaPad } from '@/components/AssinaturaPad';
import { moeda } from '@/lib/formatar';
import { avisar } from '@/lib/avisos';

interface OrcamentoVisivel {
  clinica: string;
  numero: number;
  status: string;
  tipo: string;
  itens: { procedimento: string; dente: number | null; face: string | null; valor: number }[];
  subtotal: number;
  desconto: number;
  total: number;
  entrada: number;
  parcelas: number;
  forma_pagamento: string | null;
  validade: string | null;
  observacoes: string | null;
  criado_em: string;
  aprovado_em: string | null;
  aprovado_pelo_paciente: boolean;
  assinatura: string | null;
  assinado_em: string | null;
  paciente: string;
  cpfFinal: string | null;
  profissional: { nome: string; cro: string | null } | null;
  convenio: string | null;
  podeAprovar: boolean;
}

const dataBR = (iso: string) =>
  new Date(iso.length === 10 ? `${iso}T12:00:00` : iso).toLocaleDateString('pt-BR');

/** Orçamento formal aberto ao paciente: ver, imprimir (ou salvar em PDF) e aprovar. */
export default function OrcamentoPublicoPage() {
  const { token } = useParams<{ token: string }>();
  const [o, setO] = useState<OrcamentoVisivel | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [aceite, setAceite] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [assinatura, setAssinatura] = useState<string | null>(null);

  useEffect(() => {
    let ativo = true;
    fetch(`/api/publico/orcamento/${token}`)
      .then(async (r) => {
        const corpo = await r.json().catch(() => ({}));
        if (!ativo) return;
        if (r.ok) setO(corpo);
        else setErro(corpo.erro || 'Link inválido.');
      })
      .catch(() => ativo && setErro('Não foi possível carregar. Tente novamente.'));
    return () => {
      ativo = false;
    };
  }, [token]);

  async function aprovar() {
    setEnviando(true);
    const r = await fetch(`/api/publico/orcamento/${token}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ acao: 'aprovar', assinatura }),
    });
    const corpo = await r.json().catch(() => ({}));
    setEnviando(false);
    if (r.ok) setO(corpo);
    else avisar.erro(corpo.erro || 'Não foi possível registrar.');
  }

  if (erro || !o) {
    return (
      <main className="min-h-screen bg-slate-100 flex items-center justify-center p-4">
        <p className={`text-sm ${erro ? 'text-rose-700' : 'text-slate-500'}`}>{erro || 'Carregando...'}</p>
      </main>
    );
  }

  const restante = Math.max(0, o.total - o.entrada);

  return (
    <main className="min-h-screen bg-slate-100 print:bg-white py-6 px-3 print:p-0">
      <style>{`@media print { @page { margin: 14mm; } }`}</style>
      <div className="max-w-3xl mx-auto bg-white rounded-2xl shadow-lg border border-slate-200 print:shadow-none print:border-0 print:rounded-none">
        <header className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-marca-600 px-6 py-5">
          <div>
            <p className="text-xl font-bold text-marca-600">{o.clinica}</p>
            {o.profissional && (
              <p className="text-xs text-slate-600">
                {o.profissional.nome}
                {o.profissional.cro ? ` — CRO ${o.profissional.cro}` : ''}
              </p>
            )}
          </div>
          <div className="text-right">
            <p className="text-lg font-bold text-slate-800">Orçamento nº {o.numero}</p>
            <p className="text-xs text-slate-500">Emitido em {dataBR(o.criado_em)}</p>
            {o.validade && <p className="text-xs text-slate-500">Válido até {dataBR(o.validade)}</p>}
          </div>
        </header>

        <section className="px-6 py-4 text-sm text-slate-700 grid grid-cols-1 sm:grid-cols-2 gap-1">
          <p>
            <span className="text-slate-500">Paciente:</span> <strong>{o.paciente}</strong>
            {o.cpfFinal ? <span className="text-slate-500"> (CPF final {o.cpfFinal})</span> : null}
          </p>
          <p className="sm:text-right">
            <span className="text-slate-500">Modalidade:</span>{' '}
            {o.tipo === 'CONVENIO' ? `Convênio${o.convenio ? ` — ${o.convenio}` : ''}` : 'Particular'}
          </p>
        </section>

        <section className="px-6">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-300 text-left text-xs uppercase text-slate-500">
                <th className="py-2 pr-2">#</th>
                <th className="py-2 pr-2">Procedimento</th>
                <th className="py-2 pr-2">Dente / Face</th>
                <th className="py-2 text-right">Valor</th>
              </tr>
            </thead>
            <tbody>
              {o.itens.map((i, idx) => (
                <tr key={idx} className="border-b border-slate-100 align-top">
                  <td className="py-2 pr-2 text-slate-400">{idx + 1}</td>
                  <td className="py-2 pr-2">{i.procedimento}</td>
                  <td className="py-2 pr-2 text-slate-600">
                    {[i.dente, i.face && i.face !== 'Dente Inteiro' ? i.face : null].filter(Boolean).join(' • ') || '—'}
                  </td>
                  <td className="py-2 text-right whitespace-nowrap">{moeda(i.valor)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="px-6 py-4 flex justify-end">
          <div className="w-full sm:w-72 text-sm space-y-1">
            <div className="flex justify-between"><span>Subtotal</span><span>{moeda(o.subtotal)}</span></div>
            {o.desconto > 0 && (
              <div className="flex justify-between text-emerald-700"><span>Desconto</span><span>− {moeda(o.desconto)}</span></div>
            )}
            <div className="flex justify-between text-lg font-extrabold border-t border-slate-300 pt-1">
              <span>Total</span><span>{moeda(o.total)}</span>
            </div>
            <div className="text-xs text-slate-600 pt-1">
              {o.forma_pagamento && <p>Forma de pagamento: {o.forma_pagamento}</p>}
              {o.entrada > 0 && <p>Entrada: {moeda(o.entrada)}</p>}
              {o.parcelas > 1 ? (
                <p>{o.parcelas}x de {moeda(restante / o.parcelas)}{o.entrada > 0 ? ' (após a entrada)' : ''}</p>
              ) : (
                <p>Pagamento à vista</p>
              )}
            </div>
          </div>
        </section>

        {o.observacoes && (
          <section className="px-6 pb-4 text-sm text-slate-700">
            <p className="text-xs font-bold text-slate-500 uppercase mb-1">Observações</p>
            <p className="whitespace-pre-line">{o.observacoes}</p>
          </section>
        )}

        <section className="px-6 pb-6 pt-2 space-y-3">
          {o.status === 'APROVADO' ? (
            <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-lg p-3 text-sm flex items-center gap-2">
              <CheckCircle2 size={22} />
              Orçamento aprovado{o.aprovado_em ? ` em ${dataBR(o.aprovado_em)}` : ''}
              {o.aprovado_pelo_paciente ? ' pelo paciente, pelo link.' : '.'}
            </div>
          ) : o.status === 'RECUSADO' ? (
            <div className="bg-slate-100 text-slate-600 rounded-lg p-3 text-sm">Este orçamento foi encerrado.</div>
          ) : o.podeAprovar ? (
            <div className="border border-slate-200 rounded-lg p-4 space-y-3 print:hidden">
              <label className="flex items-start gap-2 text-sm text-slate-700">
                <input type="checkbox" className="mt-1" checked={aceite} onChange={(e) => setAceite(e.target.checked)} />
                Li o orçamento acima e estou de acordo com os procedimentos, valores e condições de pagamento.
              </label>
              <div>
                <p className="text-sm font-medium text-slate-700 mb-1">Assinatura digital (opcional)</p>
                <AssinaturaPad onChange={setAssinatura} />
              </div>
              <button type="button" disabled={!aceite || enviando} onClick={aprovar}
                className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-3 rounded-lg disabled:opacity-40">
                {enviando ? 'Registrando...' : 'Aprovar orçamento'}
              </button>
            </div>
          ) : (
            <div className="bg-amber-50 border border-amber-200 text-amber-800 rounded-lg p-3 text-sm">
              A validade deste orçamento terminou. Fale com a clínica para atualizá-lo.
            </div>
          )}

          <div className="hidden print:grid grid-cols-2 gap-10 pt-14 text-xs text-center">
            <div>
              {o.assinatura && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={o.assinatura} alt="Assinatura do paciente" className="h-16 mx-auto object-contain" />
              )}
              <p className="border-t border-black pt-1">
                Assinatura do paciente / responsável
                {o.assinado_em ? ` — assinado digitalmente em ${new Date(o.assinado_em).toLocaleString('pt-BR')}` : ''}
              </p>
            </div>
            <p className="border-t border-black pt-1">{o.profissional?.nome ?? o.clinica}</p>
          </div>

          <button type="button" onClick={() => window.print()}
            className="print:hidden w-full border border-slate-300 text-slate-700 font-bold py-2.5 rounded-lg inline-flex items-center justify-center gap-2 hover:bg-slate-50">
            <Printer size={20} /> Imprimir ou salvar em PDF
          </button>
        </section>
      </div>
    </main>
  );
}
