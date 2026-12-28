'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { EyeOff, Repeat, RotateCcw } from 'lucide-react';
import { ALTERACOES_DENTAIS, GRUPOS_ALTERACAO, type AlteracaoDental } from '@/lib/odontograma/alteracoes';

export interface MenuDenteAberto {
  /** Número do dente permanente da posição (chave do override). */
  permNumero: number;
  /** Número do dente decíduo correspondente, ou null quando a posição não tem par (molares/siso). */
  decNumero: number | null;
  /** Número realmente mostrado na posição no momento do clique. */
  ativoAtual: number;
  ausente: boolean;
  x: number;
  y: number;
}

interface MenuContextoDenteProps {
  menu: MenuDenteAberto | null;
  onFechar: () => void;
  onMarcarAusente: (numero: number) => void;
  onRestaurar: (numero: number) => void;
  /** Registra uma alteração de posição ou erupção (migração, extrusão, giroversão...). */
  onAlteracao?: (numero: number, alteracao: AlteracaoDental) => void;
  onTrocarDenticao: (permNumero: number, tipo: 'PERMANENTE' | 'DECIDUA') => void;
  /** Há posições trocadas à mão (decíduo/permanente) neste paciente. */
  temTrocasDeDenticao?: boolean;
  /** Desfaz todas as trocas feitas à mão e volta à dentição pela idade. */
  onRestaurarDenticaoPadrao?: () => void;
}

/**
 * Menu de ações do dente, aberto com o clique direito: marcar ausente / restaurar,
 * e trocar qual dentição (decídua ou permanente) está ativa naquela posição.
 */
export function MenuContextoDente({
  menu,
  onFechar,
  onMarcarAusente,
  onRestaurar,
  onAlteracao,
  onTrocarDenticao,
  temTrocasDeDenticao = false,
  onRestaurarDenticaoPadrao,
}: MenuContextoDenteProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const [listaAlteracoes, setListaAlteracoes] = useState(false);

  // Mantém o menu dentro da tela.
  useLayoutEffect(() => {
    if (!menu || !ref.current) {
      setPos(null);
      setListaAlteracoes(false);
      return;
    }
    const { width, height } = ref.current.getBoundingClientRect();
    const margem = 8;
    setPos({
      left: Math.max(margem, Math.min(menu.x, window.innerWidth - width - margem)),
      top: Math.max(margem, menu.y + height + margem > window.innerHeight ? menu.y - height : menu.y),
    });
  }, [menu, listaAlteracoes]);

  useEffect(() => {
    if (!menu) return;
    const fora = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onFechar();
    };
    const tecla = (e: KeyboardEvent) => e.key === 'Escape' && onFechar();
    const fechar = () => onFechar();
    // Rolar a lista do próprio menu não fecha o menu; só a rolagem da página fecha.
    const fecharAoRolar = (e: Event) => {
      if (ref.current && e.target instanceof Node && ref.current.contains(e.target)) return;
      onFechar();
    };
    // Espera o clique que abriu o menu terminar antes de ouvir cliques fora.
    const t = window.setTimeout(() => document.addEventListener('mousedown', fora), 0);
    document.addEventListener('keydown', tecla);
    window.addEventListener('resize', fechar);
    window.addEventListener('scroll', fecharAoRolar, true);
    return () => {
      window.clearTimeout(t);
      document.removeEventListener('mousedown', fora);
      document.removeEventListener('keydown', tecla);
      window.removeEventListener('resize', fechar);
      window.removeEventListener('scroll', fecharAoRolar, true);
    };
  }, [menu, onFechar]);

  if (!menu) return null;

  const executar = (acao: () => void) => {
    onFechar();
    acao();
  };

  const item =
    'w-full flex items-center gap-2 px-3 py-1.5 text-left text-[15px] text-slate-700 hover:bg-slate-100 disabled:opacity-40 disabled:hover:bg-transparent';
  const ehDeciduo = menu.ativoAtual >= 51;

  return (
    <div
      ref={ref}
      role="menu"
      style={{ left: pos?.left ?? menu.x, top: pos?.top ?? menu.y, visibility: pos ? 'visible' : 'hidden' }}
      className="fixed z-[100] w-64 max-h-[calc(100vh-16px)] overflow-y-auto bg-white border border-slate-300 rounded-md shadow-lg py-1"
      onClick={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div className="px-3 py-1.5 text-[13px] font-semibold text-slate-500 border-b border-slate-100">
        Dente {menu.ativoAtual}
      </div>

      {menu.ausente ? (
        <button
          type="button"
          role="menuitem"
          className={item}
          onClick={() => executar(() => onRestaurar(menu.ativoAtual))}
        >
          <RotateCcw className="w-[18px] h-[18px] text-slate-500" /> Restaurar dente
        </button>
      ) : (
        <button
          type="button"
          role="menuitem"
          className={item}
          onClick={() => executar(() => onMarcarAusente(menu.ativoAtual))}
        >
          <EyeOff className="w-[18px] h-[18px] text-rose-700" /> Marcar ausente
        </button>
      )}

      {onAlteracao && !menu.ausente && (
        <>
          <div className="my-1 border-t border-slate-100" />
          {/* Recolhido por padrão: a lista é longa e só abre quando pedida. */}
          <button type="button" role="menuitem" aria-expanded={listaAlteracoes} className={item} onClick={() => setListaAlteracoes((v) => !v)}>
            <span className="w-[18px] text-center text-amber-700 font-bold">±</span> Alteração dental
            <span className="ml-auto text-slate-400">{listaAlteracoes ? '▴' : '▾'}</span>
          </button>
          {listaAlteracoes && (
            <div className="border-t border-slate-100">
              {GRUPOS_ALTERACAO.map((g) => (
                <div key={g}>
                  <div className="px-3 pt-1.5 pb-0.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400">{g}</div>
                  {ALTERACOES_DENTAIS.filter((a) => a.grupo === g).map((a) => (
                    <button
                      key={a.nome}
                      type="button"
                      role="menuitem"
                      className={item}
                      onClick={() => executar(() => onAlteracao(menu.ativoAtual, a))}
                    >
                      <span className="w-7 text-[11px] font-bold text-amber-800">{a.sigla}</span> {a.nome}
                    </button>
                  ))}
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {menu.decNumero !== null && (
        <>
          <div className="my-1 border-t border-slate-100" />
          <button
            type="button"
            role="menuitem"
            className={item}
            onClick={() =>
              executar(() => onTrocarDenticao(menu.permNumero, ehDeciduo ? 'PERMANENTE' : 'DECIDUA'))
            }
          >
            <Repeat className="w-[18px] h-[18px] text-marca-600" />
            {ehDeciduo ? 'Trocar para permanente nesta posição' : 'Trocar para decíduo nesta posição'}
          </button>
        </>
      )}

      {temTrocasDeDenticao && onRestaurarDenticaoPadrao && (
        <button type="button" role="menuitem" className={item} onClick={() => executar(onRestaurarDenticaoPadrao)}>
          <RotateCcw className="w-[18px] h-[18px] text-slate-500" /> Restaurar dentição padrão (todas as posições)
        </button>
      )}
    </div>
  );
}
