'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import {
  LIMITE_MS,
  lerUltimaAtividade,
  limparAtividade,
  marcarAtividade,
  semSaidaPorTempo,
  situacaoInatividade,
} from '@/lib/inatividade';

const EVENTOS = ['pointerdown', 'pointermove', 'keydown', 'scroll', 'touchstart', 'wheel'] as const;
const INTERVALO_MS = 15_000;
const GRAVAR_A_CADA_MS = 15_000;

// Encerra a sessão depois de algumas horas sem uso (padrão 4h, ver horasInatividade):
// cobre o computador que ficou ligado depois do expediente. Avisa 5 minutos antes.
// Não vale para o aplicativo instalado no celular (ver semSaidaPorTempo).
export function SaidaPorInatividade() {
  const router = useRouter();
  const [segundos, setSegundos] = useState<number | null>(null);
  const gravadoEm = useRef(0);
  const saindo = useRef(false);

  useEffect(() => {
    if (LIMITE_MS <= 0 || semSaidaPorTempo()) return;
    async function sair() {
      if (saindo.current) return;
      saindo.current = true;
      limparAtividade();
      // Só este aparelho: a saída global derrubaria também o aplicativo do celular.
      await supabase.auth.signOut({ scope: 'local' });
      router.replace('/login?motivo=inatividade');
    }

    function conferir() {
      const s = situacaoInatividade(lerUltimaAtividade(), Date.now());
      if (s.tipo === 'sair') void sair();
      else setSegundos(s.tipo === 'aviso' ? s.segundos : null);
    }

    function atividade() {
      const agora = Date.now();
      if (agora - gravadoEm.current < GRAVAR_A_CADA_MS) return;
      gravadoEm.current = agora;
      marcarAtividade(agora);
      setSegundos(null);
    }

    // Reabriu o navegador depois do prazo: sai antes de mostrar qualquer dado.
    conferir();
    if (!saindo.current && lerUltimaAtividade() === null) marcarAtividade();

    const id = window.setInterval(conferir, INTERVALO_MS);
    EVENTOS.forEach((e) => window.addEventListener(e, atividade, { passive: true }));
    document.addEventListener('visibilitychange', conferir);
    return () => {
      window.clearInterval(id);
      EVENTOS.forEach((e) => window.removeEventListener(e, atividade));
      document.removeEventListener('visibilitychange', conferir);
    };
  }, [router]);

  if (segundos === null) return null;
  return (
    <div
      role="alertdialog"
      aria-live="assertive"
      className="fixed inset-x-0 bottom-4 z-[100] mx-auto flex w-[min(92vw,28rem)] items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 shadow-lg"
    >
      <span>
        O sistema está sem uso há horas. Para proteger os prontuários, você sai em {Math.ceil(segundos / 60)} min.
      </span>
      <button
        type="button"
        onClick={() => {
          gravadoEm.current = Date.now();
          marcarAtividade();
          setSegundos(null);
        }}
        className="shrink-0 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700"
      >
        Continuar
      </button>
    </div>
  );
}
