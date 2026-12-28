'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { CheckSquare, ClipboardList, Eye, FileText, Pencil, Square, Trash2 } from 'lucide-react';
import type { OdontogramaRegistro } from '@/types/database';
import { extrairDadosProcedimento } from '@/lib/prontuario';
import { etapasDoRegistro, tipoDetalhe } from '@/lib/detalhesClinicos';

export type StatusProcedimento = 'OBSERVADO' | 'PLANEJADO' | 'REALIZADO';

export interface MenuProcedimentoAberto {
  reg: OdontogramaRegistro;
  x: number;
  y: number;
}

interface MenuAcoesProcedimentoProps {
  menu: MenuProcedimentoAberto | null;
  onFechar: () => void;
  onEditar?: (reg: OdontogramaRegistro) => void;
  onDetalhes?: (reg: OdontogramaRegistro) => void;
  onEtapas?: (reg: OdontogramaRegistro) => void;
  onStatus: (reg: OdontogramaRegistro, status: StatusProcedimento) => void;
  /** Quem usa o menu é responsável por pedir a confirmação. */
  onExcluir: (reg: OdontogramaRegistro) => void;
}

/** Abre o menu na posição do clique (usar no onClick da linha do procedimento). */
export function posicaoDoClique(e: React.MouseEvent, reg: OdontogramaRegistro): MenuProcedimentoAberto {
  return { reg, x: e.clientX, y: e.clientY };
}

/**
 * Menu de ações do tratamento, aberto com o clique (esquerdo ou direito) na linha do procedimento:
 * alterar, detalhes técnicos, mudar status e excluir.
 */
export function MenuAcoesProcedimento({
  menu,
  onFechar,
  onEditar,
  onDetalhes,
  onEtapas,
  onStatus,
  onExcluir,
}: MenuAcoesProcedimentoProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);

  // Mantém o menu dentro da tela.
  useLayoutEffect(() => {
    if (!menu || !ref.current) {
      setPos(null);
      return;
    }
    const { width, height } = ref.current.getBoundingClientRect();
    const margem = 8;
    setPos({
      left: Math.max(margem, Math.min(menu.x, window.innerWidth - width - margem)),
      top: Math.max(margem, menu.y + height + margem > window.innerHeight ? menu.y - height : menu.y),
    });
  }, [menu]);

  useEffect(() => {
    if (!menu) return;
    const fora = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onFechar();
    };
    const tecla = (e: KeyboardEvent) => e.key === 'Escape' && onFechar();
    const fechar = () => onFechar();
    // Espera o clique que abriu o menu terminar antes de ouvir cliques fora.
    const t = window.setTimeout(() => document.addEventListener('mousedown', fora), 0);
    document.addEventListener('keydown', tecla);
    window.addEventListener('resize', fechar);
    window.addEventListener('scroll', fechar, true);
    return () => {
      window.clearTimeout(t);
      document.removeEventListener('mousedown', fora);
      document.removeEventListener('keydown', tecla);
      window.removeEventListener('resize', fechar);
      window.removeEventListener('scroll', fechar, true);
    };
  }, [menu, onFechar]);

  if (!menu) return null;
  const { reg } = menu;
  const status = String(reg.status || 'PLANEJADO').toUpperCase();
  const tipo = tipoDetalhe(reg.procedimento);
  const titulo = extrairDadosProcedimento(reg).titulo;

  const executar = (acao: () => void) => {
    onFechar();
    acao();
  };

  const item =
    'w-full flex items-center gap-2 px-3 py-1.5 text-left text-[15px] text-slate-700 hover:bg-slate-100 disabled:opacity-40 disabled:hover:bg-transparent';

  return (
    <div
      ref={ref}
      role="menu"
      style={{ left: pos?.left ?? menu.x, top: pos?.top ?? menu.y, visibility: pos ? 'visible' : 'hidden' }}
      className="fixed z-[100] w-60 bg-white border border-slate-300 rounded-md shadow-lg py-1"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="px-3 py-1.5 text-[13px] font-semibold text-slate-500 border-b border-slate-100 truncate" title={titulo}>
        {titulo}
      </div>
      {onEditar && (
        <button type="button" role="menuitem" className={item} onClick={() => executar(() => onEditar(reg))}>
          <Pencil className="w-[18px] h-[18px] text-slate-500" /> Alterar procedimento
        </button>
      )}
      {tipo && onDetalhes && (
        <button type="button" role="menuitem" className={item} onClick={() => executar(() => onDetalhes(reg))}>
          <FileText className="w-[18px] h-[18px] text-marca-600" />
          {tipo === 'ENDODONTIA' ? 'Endodontia (canais e medidas)' : 'Implantodontia (dados do implante)'}
        </button>
      )}
      {onEtapas && (
        <button type="button" role="menuitem" className={item} onClick={() => executar(() => onEtapas(reg))}>
          <ClipboardList className="w-[18px] h-[18px] text-marca-600" />
          Etapas realizadas{etapasDoRegistro(reg).length ? ` (${etapasDoRegistro(reg).length})` : ''}
        </button>
      )}
      <div className="my-1 border-t border-slate-100" />
      <button type="button" role="menuitem" className={item} disabled={status === 'REALIZADO'}
        onClick={() => executar(() => onStatus(reg, 'REALIZADO'))}>
        <CheckSquare className="w-[18px] h-[18px] text-blue-700" /> Marcar como Realizado
      </button>
      <button type="button" role="menuitem" className={item} disabled={status === 'PLANEJADO'}
        onClick={() => executar(() => onStatus(reg, 'PLANEJADO'))}>
        <Square className="w-[18px] h-[18px] text-red-600" /> Marcar como A realizar
      </button>
      <button type="button" role="menuitem" className={item} disabled={status === 'OBSERVADO'}
        onClick={() => executar(() => onStatus(reg, 'OBSERVADO'))}>
        <Eye className="w-[18px] h-[18px] text-green-700" /> Marcar como Observado
      </button>
      <div className="my-1 border-t border-slate-100" />
      <button type="button" role="menuitem" className={`${item} !text-red-600 hover:!bg-red-50`}
        onClick={() => executar(() => onExcluir(reg))}>
        <Trash2 className="w-[18px] h-[18px]" /> Excluir procedimento
      </button>
    </div>
  );
}
