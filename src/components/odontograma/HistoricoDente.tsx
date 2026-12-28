'use client';

import type { Dispatch, SetStateAction } from 'react';
import type { OdontogramaRegistro } from '@/types/database';
import type { MenuProcedimentoAberto } from '@/components/prontuario/MenuAcoesProcedimento';
import { agruparBocaToda, formatarMoeda, rotuloRegiaoRegistro } from '@/lib/prontuario';
import { Trash2, CheckSquare, Square, EyeOff } from 'lucide-react';
import { BotaoDetalhes, BotaoEtapas, LinhaStatus, ResumoDetalhes, regiaoDoRegistro } from '@/components/prontuario/HistoricoProcedimentos';
import { posicaoDoClique } from '@/components/prontuario/MenuAcoesProcedimento';
import { type StatusClinico, dentesDaRegiao, extrairResumoProcedimento } from '@/lib/odontograma/regras';
import { confirmar } from '@/lib/avisos';

interface HistoricoDenteProps {
  /** Registros do paciente, sem os de "dente ausente". */
  registros: OdontogramaRegistro[];
  dentesSelecionados: number[];
  denteFocado?: number | null;
  setDentesSelecionados: Dispatch<SetStateAction<number[]>>;
  setFacesSelecionadas: Dispatch<SetStateAction<string[]>>;
  onSelecionarDenteFocado?: (dente: number | null) => void;
  onAbrirDetalhes?: (reg: OdontogramaRegistro) => void;
  onAbrirEtapas?: (reg: OdontogramaRegistro) => void;
  onEditar?: (reg: OdontogramaRegistro) => void;
  /** Marca os dentes selecionados como ausentes (só quando há algum presente). */
  onMarcarAusente?: () => void;
  setMenuProcedimento: (menu: MenuProcedimentoAberto | null) => void;
  alterarStatusItem: (item: OdontogramaRegistro, novoStatus: StatusClinico) => void;
  excluirRegistro: (id: string) => void;
}

/** Tabela com o histórico do(s) dente(s) selecionado(s). */
export function HistoricoDente({
  registros: registrosVisiveis,
  dentesSelecionados,
  denteFocado,
  setDentesSelecionados,
  setFacesSelecionadas,
  onSelecionarDenteFocado,
  onAbrirDetalhes,
  onAbrirEtapas,
  onMarcarAusente,
  setMenuProcedimento,
  alterarStatusItem,
  excluirRegistro,
}: HistoricoDenteProps) {
      const dentesAtivos =
        dentesSelecionados.length > 0
          ? dentesSelecionados
          : denteFocado
          ? [denteFocado]
          : [];

      if (dentesAtivos.length === 0) {
        return (
          <div className="shrink-0 bg-slate-50 rounded border border-dashed border-slate-300 px-3 py-1.5 text-center text-[13px] text-slate-500">
            Clique em um ou mais dentes acima (ou em um procedimento ao lado) para visualizar aqui apenas o histórico do dente selecionado.
          </div>
        );
      }

      const dentesOrdenados = dentesAtivos.slice().sort((a, b) => a - b);
      // Registros de arcada/região ficam guardados num dente só (ex.: 41), mas
      // aparecem no histórico de qualquer dente que cobrem.
      const listaHistoricoDente = registrosVisiveis.filter((r) =>
        (rotuloRegiaoRegistro(r.procedimento)
          ? dentesDaRegiao(r.procedimento, r.numero_dente)
          : r.numero_dente == null
            ? []
            : [r.numero_dente]
        ).some((d) => dentesOrdenados.includes(d))
      );

      return (
        <div className="flex-1 min-h-[72px] flex flex-col bg-white rounded border border-slate-300 overflow-hidden">
          {/* Cabeçalho em forma de aba, como "Boca | Dente 48" no EasyDental */}
          <div className="shrink-0 flex items-end justify-between border-b border-slate-300 bg-slate-100 px-2 pt-0.5">
            <span className="px-2.5 py-0.5 -mb-px bg-white border border-slate-300 border-b-white rounded-t text-[13px] font-bold text-marca-900">
              {dentesOrdenados.length === 1
                ? `Dente ${dentesOrdenados.at(0)}`
                : `Dentes ${dentesOrdenados.join(', ')}`}
              <span className="ml-1 font-normal text-slate-500">({listaHistoricoDente.length})</span>
            </span>
            <div className="mb-0.5 flex items-center gap-3">
              {onMarcarAusente && (
                <button
                  type="button"
                  onClick={onMarcarAusente}
                  title="Marcar ausente"
                  className="inline-flex items-center gap-1 text-[13px] text-rose-700 hover:text-rose-900 hover:underline"
                >
                  <EyeOff size={15} /> Ausente
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setDentesSelecionados([]);
                  setFacesSelecionadas([]);
                  onSelecionarDenteFocado?.(null);
                }}
                className="text-[13px] text-slate-500 hover:text-slate-800 hover:underline"
              >
                Limpar seleção
              </button>
            </div>
          </div>

          {listaHistoricoDente.length === 0 ? (
            <div className="py-1 px-3 text-center text-[13px] text-slate-500">
              Nenhum procedimento ainda.
            </div>
          ) : (
            <div className="flex-1 min-h-0 divide-y divide-slate-200 overflow-y-auto">
              {agruparBocaToda(listaHistoricoDente).map(({ reg: item, quantidade }) => {
                const statusAtual = (item.status || 'PLANEJADO') as StatusClinico;
                const resumo = extrairResumoProcedimento(item);
                return (
                  <div
                    key={item.id}
                    onClick={(e) => setMenuProcedimento(posicaoDoClique(e, item))}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      setMenuProcedimento(posicaoDoClique(e, item));
                    }}
                    title="Clique ou use o botão direito para ver as opções do procedimento"
                    className="px-3 py-1 flex items-center justify-between gap-3 hover:bg-slate-50 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="text-[14px] baixa:text-[13px] text-slate-800 leading-snug truncate" title={resumo.titulo}>
                        {resumo.titulo}
                        {quantidade > 1 && <span className="ml-1 text-[13px] text-slate-500">({quantidade}x)</span>}
                        <span className="ml-1.5 text-[13px] text-slate-500">{regiaoDoRegistro(item)}</span>
                      </div>
                      <LinhaStatus reg={item} />
                      <ResumoDetalhes reg={item} />
                    </div>

                    <div
                      className="flex items-center gap-2 shrink-0 text-[13px] text-slate-700"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <span>
                        {statusAtual === 'OBSERVADO' ? '—' : formatarMoeda(Number(item.valor || 0))}
                      </span>
                      <BotaoEtapas reg={item} onAbrir={onAbrirEtapas} />
                      <BotaoDetalhes reg={item} onAbrir={onAbrirDetalhes} />
                      <button
                        type="button"
                        onClick={async () => {
                          if (await confirmar('Deseja remover este procedimento do prontuário?', { perigo: true })) {
                            excluirRegistro(item.id);
                          }
                        }}
                        title="Excluir"
                        className="p-0.5 text-slate-400 hover:text-red-600"
                      >
                        <Trash2 className="w-[18px] h-[18px]" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          alterarStatusItem(
                            item,
                            statusAtual === 'REALIZADO' ? 'PLANEJADO' : 'REALIZADO'
                          )
                        }
                        title={statusAtual === 'REALIZADO' ? 'Marcar como A realizar' : 'Marcar como Realizado'}
                        className="p-0.5"
                      >
                        {statusAtual === 'REALIZADO' ? (
                          <CheckSquare className="w-5 h-5 text-blue-700" />
                        ) : (
                          <Square className="w-5 h-5 text-slate-400 hover:text-blue-600" />
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      );
}
