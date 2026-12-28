'use client';

import { useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { AssinaturaIcp } from '@/components/AssinaturaIcp';

interface Props {
  titulo: string;
  cabecalho?: string;
  /** Texto do documento, em texto puro: é o que vai para o PDF assinado. */
  texto: string;
}

/**
 * Oferece a assinatura digital (ICP-Brasil) dentro de qualquer documento do sistema.
 * Fica recolhida num botão para não pesar a tela; ao abrir mostra o mesmo painel da
 * aba Assinatura Digital (certificado A1 ou em nuvem) já com o texto do documento.
 */
export function AssinarDocumento({ titulo, cabecalho, texto }: Props) {
  const [aberto, setAberto] = useState(false);
  return (
    <div className="space-y-2 sem-impressao print:hidden">
      <button
        type="button"
        onClick={() => setAberto((v) => !v)}
        aria-expanded={aberto}
        className="w-full flex items-center justify-center gap-2 rounded-lg border border-marca-300 bg-white py-2.5 text-sm font-semibold text-marca-700 hover:bg-marca-50"
      >
        <ShieldCheck size={20} />
        {aberto ? 'Fechar assinatura digital' : 'Assinar digitalmente (ICP-Brasil)'}
      </button>
      {aberto && <AssinaturaIcp titulo={titulo} cabecalho={cabecalho} texto={texto} />}
    </div>
  );
}
