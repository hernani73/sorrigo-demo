'use client';

import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { AssinaturaIcp, CHAVE_RASCUNHO } from '@/components/AssinaturaIcp';

function lerRascunho() {
  if (typeof window === 'undefined') return null;
  try {
    return JSON.parse(sessionStorage.getItem(CHAVE_RASCUNHO) ?? 'null') as
      | { titulo: string; cabecalho?: string; texto: string }
      | null;
  } catch {
    return null;
  }
}

function Conteudo() {
  const nuvem = useSearchParams().get('nuvem');
  const [rascunho] = useState(lerRascunho);
  const [titulo, setTitulo] = useState(rascunho?.titulo ?? '');
  const [cabecalho, setCabecalho] = useState(rascunho?.cabecalho ?? '');
  const [texto, setTexto] = useState(rascunho?.texto ?? '');

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div>
        <h1 className="text-lg font-bold text-slate-800">Assinatura digital (ICP-Brasil)</h1>
        <p className="text-xs text-slate-500">
          Escreva o documento e assine com e-CPF ou e-CNPJ. O PDF assinado pode ser conferido no Verificador de Conformidade
          do ITI (verificador.iti.gov.br) ou no Adobe Reader.
        </p>
      </div>
      {nuvem === 'ok' && <p className="rounded bg-emerald-50 p-2 text-sm text-emerald-800">Certificado em nuvem autorizado. Escolha &ldquo;Nuvem&rdquo; e clique em Assinar.</p>}
      {nuvem === 'erro' && <p className="rounded bg-red-50 p-2 text-sm text-red-700">Não foi possível autorizar o certificado em nuvem. Tente de novo.</p>}

      <div className="space-y-2 rounded-lg border border-slate-200 bg-white p-4">
        <input value={titulo} onChange={(e) => setTitulo(e.target.value)} maxLength={120} placeholder="Título (ex.: Termo de consentimento)" className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm" />
        <input value={cabecalho} onChange={(e) => setCabecalho(e.target.value)} maxLength={200} placeholder="Cabeçalho (clínica, dentista, CRO)" className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm" />
        <textarea value={texto} onChange={(e) => setTexto(e.target.value)} rows={12} maxLength={20000} placeholder="Texto do documento" className="w-full rounded-md border border-slate-300 p-3 text-sm" />
      </div>

      <AssinaturaIcp titulo={titulo} cabecalho={cabecalho || undefined} texto={texto} />
    </div>
  );
}

export default function AssinaturaDigitalPage() {
  return (
    <Suspense fallback={null}>
      <Conteudo />
    </Suspense>
  );
}
