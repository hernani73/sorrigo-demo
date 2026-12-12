'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';

type Situacao = { status: string; trial_ends_at: string | null };

/** Dias inteiros que faltam até `fim` (0 se já passou). */
export function diasRestantes(fim: string | null, agora: Date = new Date()): number | null {
  if (!fim) return null;
  const ms = new Date(fim).getTime() - agora.getTime();
  return Math.max(0, Math.ceil(ms / 86_400_000));
}

/**
 * Faixa no topo durante o teste grátis ou com pagamento pendente, com o atalho
 * para a tela de assinatura. Clínica ativa não vê nada.
 */
export function FaixaAssinatura() {
  const [situacao, setSituacao] = useState<Situacao | null>(null);

  useEffect(() => {
    let ativo = true;
    supabase
      .from('clinicas')
      .select('status, trial_ends_at')
      .order('criado_em')
      .limit(1)
      .maybeSingle()
      .then(({ data }) => {
        if (ativo && data) setSituacao(data as Situacao);
      });
    return () => {
      ativo = false;
    };
  }, []);

  if (!situacao) return null;

  let texto: string | null = null;
  if (situacao.status === 'trial') {
    const dias = diasRestantes(situacao.trial_ends_at);
    texto =
      dias === null
        ? 'Você está no teste grátis do SorriGo.'
        : dias === 0
          ? 'Seu teste grátis termina hoje.'
          : `Faltam ${dias} ${dias === 1 ? 'dia' : 'dias'} do seu teste grátis.`;
  } else if (situacao.status === 'atrasada') {
    texto = 'Há um pagamento pendente na sua assinatura.';
  }
  if (!texto) return null;

  return (
    <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 bg-marca-50 border-b border-marca-100 px-3 py-2 text-sm text-marca-900">
      <span>{texto}</span>
      <Link
        href="/assinatura"
        className="rounded-md bg-marca-600 px-3 py-1 text-xs font-semibold text-white hover:bg-marca-700"
      >
        Assinar agora
      </Link>
    </div>
  );
}
