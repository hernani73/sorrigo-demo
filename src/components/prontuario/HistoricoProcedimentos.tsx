'use client';

import { CheckSquare, ClipboardList, DollarSign, FileText, Lock, Pencil, Plus, Square, Trash2 } from 'lucide-react';
import type { OdontogramaRegistro } from '@/types/database';
import { COR_STATUS } from '@/lib/odontograma/formas';
import { agruparBocaToda, ehBocaToda, extrairDadosProcedimento, formatarMoeda, rotuloRegiaoRegistro } from '@/lib/prontuario';
import { etapasDoRegistro, resumoEndodontia, resumoImplante, tipoDetalhe } from '@/lib/detalhesClinicos';
import { useCallback, useEffect, useState } from 'react';
import { IconeProcedimento } from '@/components/prontuario/IconeProcedimento';
import { useCatalogoProcedimentos } from '@/lib/useCatalogoProcedimentos';
import { especialidadeDoProcedimento, tipoDaEspecialidade, tipoIconeProcedimento } from '@/lib/iconesProcedimento';
import {
  MenuAcoesProcedimento,
  posicaoDoClique,
  type MenuProcedimentoAberto,
  type StatusProcedimento,
} from '@/components/prontuario/MenuAcoesProcedimento';

type ColunaAjustavel = 'regiao' | 'pac' | 'acoes';
const LARGURAS_PADRAO: Record<ColunaAjustavel, number> = { regiao: 104, pac: 92, acoes: 108 };
const LARGURAS_MIN: Record<ColunaAjustavel, number> = { regiao: 60, pac: 64, acoes: 84 };
const CHAVE_LARGURAS = 'sorrigo.colunas_procedimentos';

/** Larguras das colunas da tabela de procedimentos: arrastar a borda muda e a escolha fica salva neste navegador. */
function useLarguraColunas() {
  const [larguras, setLarguras] = useState(LARGURAS_PADRAO);
  useEffect(() => {
    try {
      const salvo = JSON.parse(localStorage.getItem(CHAVE_LARGURAS) ?? 'null');
      if (salvo && typeof salvo === 'object') {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setLarguras((atual) => {
          const novo = { ...atual };
          for (const c of Object.keys(LARGURAS_PADRAO) as ColunaAjustavel[]) {
            const v = Number(salvo[c]);
            if (Number.isFinite(v)) novo[c] = Math.min(400, Math.max(LARGURAS_MIN[c], v));
          }
          return novo;
        });
      }
    } catch {}
  }, []);
  const iniciarArraste = useCallback((coluna: ColunaAjustavel, larguraInicial: number, e: React.PointerEvent) => {
    e.preventDefault();
    const x0 = e.clientX;
    const mover = (ev: PointerEvent) => {
      // A alça fica na borda esquerda da coluna: arrastar para a esquerda alarga.
      const nova = Math.min(400, Math.max(LARGURAS_MIN[coluna], Math.round(larguraInicial - (ev.clientX - x0))));
      setLarguras((atual) => ({ ...atual, [coluna]: nova }));
    };
    const soltar = () => {
      window.removeEventListener('pointermove', mover);
      window.removeEventListener('pointerup', soltar);
      setLarguras((atual) => {
        try {
          localStorage.setItem(CHAVE_LARGURAS, JSON.stringify(atual));
        } catch {}
        return atual;
      });
    };
    window.addEventListener('pointermove', mover);
    window.addEventListener('pointerup', soltar);
  }, []);
  return { larguras, iniciarArraste };
}

/** Alça de arraste na borda esquerda do cabeçalho de uma coluna. */
function AlcaColuna({ onPointerDown, rotulo }: { onPointerDown: (e: React.PointerEvent) => void; rotulo: string }) {
  return (
    <span
      role="separator"
      aria-orientation="vertical"
      aria-label={`Arraste para mudar a largura de ${rotulo}`}
      title="Arraste para mudar a largura"
      onPointerDown={onPointerDown}
      className="absolute inset-y-0 left-0 z-20 w-2 -translate-x-1/2 cursor-col-resize touch-none hover:bg-marca-400/50"
    />
  );
}

/** Botão do submenu técnico (Endodontia/Implantodontia); só aparece nos procedimentos que têm um. */
export function BotaoDetalhes({
  reg,
  onAbrir,
}: {
  reg: OdontogramaRegistro;
  onAbrir?: (reg: OdontogramaRegistro) => void;
}) {
  const tipo = tipoDetalhe(reg.procedimento);
  if (!tipo || !onAbrir) return null;
  const rotulo = tipo === 'ENDODONTIA' ? 'Endodontia' : 'Implantodontia';
  const preenchido = tipo === 'ENDODONTIA' ? reg.detalhes?.endodontia : reg.detalhes?.implante;
  return (
    <button
      type="button"
      onClick={() => onAbrir(reg)}
      title={`${rotulo}${preenchido ? '' : ' (dados não preenchidos)'}`}
      className={`p-0.5 rounded transition ${
        preenchido ? 'text-marca-600 hover:text-marca-700' : 'text-red-600 hover:text-red-700'
      }`}
    >
      <FileText className="w-[18px] h-[18px]" />
    </button>
  );
}

/** Ícone das anotações das etapas; fica azul com o número de anotações quando já há alguma. */
export function BotaoEtapas({
  reg,
  onAbrir,
}: {
  reg: OdontogramaRegistro;
  onAbrir?: (reg: OdontogramaRegistro) => void;
}) {
  if (!onAbrir) return null;
  const qtd = etapasDoRegistro(reg).length;
  return (
    <button
      type="button"
      onClick={() => onAbrir(reg)}
      title={qtd ? `Etapas realizadas (${qtd} anotação${qtd > 1 ? 'ões' : ''})` : 'Anotar etapas realizadas'}
      className={`relative p-0.5 rounded transition ${qtd ? 'text-marca-600 hover:text-marca-700' : 'text-slate-400 hover:text-marca-600'}`}
    >
      <ClipboardList className="w-[18px] h-[18px]" />
      {qtd > 0 && (
        <span className="absolute -top-1 -right-1 min-w-[14px] h-[14px] rounded-full bg-marca-600 text-white text-[9px] leading-[14px] text-center font-bold">
          {qtd}
        </span>
      )}
    </button>
  );
}

/** Linha curta com os dados técnicos gravados ("3 canais · CRT 21,0 / 20,5 / 21,5"). */
export function ResumoDetalhes({ reg }: { reg: OdontogramaRegistro }) {
  const tipo = tipoDetalhe(reg.procedimento);
  const texto =
    tipo === 'ENDODONTIA'
      ? resumoEndodontia(reg.detalhes?.endodontia)
      : tipo === 'IMPLANTE'
        ? resumoImplante(reg.detalhes?.implante)
        : '';
  if (!texto) return null;
  return <div className="text-[12px] leading-tight text-marca-700 truncate" title={texto}>{texto}</div>;
}

// Status em etiqueta de cor sólida (texto branco): antes só a palavra era colorida, em
// letra pequena, e A realizar / Realizado / Observado ficavam difíceis de separar.
// Mesmas cores do odontograma (COR_STATUS); o verde é um tom mais escuro para o texto
// branco ficar legível.
const ETIQUETA_STATUS = {
  OBSERVADO: 'bg-green-700 text-white',
  PLANEJADO: 'bg-red-600 text-white',
  REALIZADO: 'bg-blue-600 text-white',
} as const;

type ChaveStatus = keyof typeof ETIQUETA_STATUS;

function chaveStatus(status: unknown): ChaveStatus {
  const s = String(status || '').toUpperCase();
  return s === 'REALIZADO' || s === 'OBSERVADO' ? s : 'PLANEJADO';
}

/** Região como no EasyDental: "48", "48/O", "Arcada inferior". */
export function regiaoDoRegistro(reg: OdontogramaRegistro): string {
  const dente = reg.numero_dente ? String(reg.numero_dente) : '';
  const faces =
    reg.face && reg.face !== 'Dente Inteiro'
      ? reg.face
          .split(',')
          .map((f) => f.trim().charAt(0).toUpperCase())
          .join('')
      : '';
  return (
    rotuloRegiaoRegistro(reg.procedimento || '') ?? ([dente, faces].filter(Boolean).join('/') || '-')
  );
}

/**
 * Nome curto do profissional, como no EasyDental: "Hernani Godinho de Souza",
 * "Dr. Hernani" e "Dr Hernani" viram todos "Dr Hernani". "Dra." é mantido.
 */
export function nomeCurtoProfissional(nome: string): string {
  const partes = nome.trim().split(/\s+/).filter(Boolean);
  if (partes.length === 0) return nome;
  const titulo = partes[0].replace(/\.$/, '').toLowerCase();
  if (titulo === 'dr' || titulo === 'dra') {
    const prefixo = titulo === 'dra' ? 'Dra' : 'Dr';
    return partes[1] ? `${prefixo} ${partes[1]}` : prefixo;
  }
  return `Dr ${partes[0]}`;
}

/** Linha de status: "Realizado em 10/10/2026 por Dr Hernani" / "A realizar por Dr Hernani". */
export function LinhaStatus({ reg }: { reg: OdontogramaRegistro }) {
  const dados = extrairDadosProcedimento(reg);
  const chave = chaveStatus(reg.status);
  const rotulo = chave === 'REALIZADO' ? 'Realizado' : chave === 'OBSERVADO' ? 'Observado' : 'A realizar';
  // Igual ao EasyDental: procedimento a realizar não mostra data.
  const data = chave !== 'PLANEJADO' && dados.dataFormatada ? ` em ${dados.dataFormatada}` : '';
  return (
    <div className="text-[12px] leading-tight text-slate-600 truncate">
      <strong className={`inline-block font-bold px-1.5 rounded ${ETIQUETA_STATUS[chave]}`}>{rotulo}</strong>
      {data} por {nomeCurtoProfissional(dados.profissional)}
    </div>
  );
}

/** Legenda das cores de status (vale para o odontograma e para a tabela). */
function LegendaStatus() {
  return (
    <div className="hidden sm:flex items-center gap-1.5 ml-2 text-[12px] whitespace-nowrap">
      <span className={`px-1.5 rounded font-bold ${ETIQUETA_STATUS.PLANEJADO}`}>A realizar</span>
      <span className={`px-1.5 rounded font-bold ${ETIQUETA_STATUS.REALIZADO}`}>Realizado</span>
      <span className={`px-1.5 rounded font-bold ${ETIQUETA_STATUS.OBSERVADO}`}>Observado</span>
    </div>
  );
}

interface HistoricoProcedimentosProps {
  registros: OdontogramaRegistro[];
  denteFocado: number | null;
  onSelecionarDente: (dente: number | null) => void;
  onAlternarStatus: (reg: OdontogramaRegistro) => void;
  onDefinirStatus: (reg: OdontogramaRegistro, status: StatusProcedimento) => void;
  onExcluir: (id: string) => void;
  onEditar: (reg: OdontogramaRegistro) => void;
  onDetalhes?: (reg: OdontogramaRegistro) => void;
  onEtapas?: (reg: OdontogramaRegistro) => void;
  onAbrirFinanceiro: () => void;
}

/** Coluna direita do prontuário: lista de procedimentos e totalizadores. */
export function HistoricoProcedimentos({
  registros,
  denteFocado,
  onSelecionarDente,
  onAlternarStatus,
  onDefinirStatus,
  onExcluir,
  onEditar,
  onDetalhes,
  onEtapas,
  onAbrirFinanceiro,
}: HistoricoProcedimentosProps) {
  const [menu, setMenu] = useState<MenuProcedimentoAberto | null>(null);
  const { larguras, iniciarArraste } = useLarguraColunas();
  const fecharMenu = useCallback(() => setMenu(null), []);
  const { catalogo } = useCatalogoProcedimentos();
  // Ícone da CATEGORIA do procedimento (Dentística, Cirurgia...); sem categoria no catálogo, deduz pelo nome.
  const iconeDaCategoria = (nome: string) => {
    const esp = especialidadeDoProcedimento(nome, catalogo);
    return esp ? tipoDaEspecialidade(esp) : tipoIconeProcedimento(nome);
  };

  const registrosTabelaDireita = registros
    .filter((r) => !r.procedimento?.toLowerCase().includes('dente ausente / removido'))
    .sort((a, b) => extrairDadosProcedimento(b).timestamp - extrairDadosProcedimento(a).timestamp);

  const somar = (lista: OdontogramaRegistro[]) =>
    lista.reduce((acc, item) => acc + Number(item.valor || 0), 0);
  const comStatus = (status: string) =>
    registrosTabelaDireita.filter((item) => String(item.status || '').toUpperCase() === status);

  const linhas = agruparBocaToda(registrosTabelaDireita);

  const totalProcedimentos = registrosTabelaDireita.length;
  const valorTotal = somar(registrosTabelaDireita);
  const valorFinalizado = somar(comStatus('REALIZADO'));
  const valorARealizar = somar(comStatus('PLANEJADO'));

  return (
    <div className="lg:col-span-6 flex flex-col justify-between bg-white min-h-[420px] baixa:min-h-0 lg:h-full lg:overflow-hidden">
      <div className="flex flex-col flex-1 lg:overflow-hidden">
        <div className="flex items-center gap-2.5 px-3 py-1 border-b border-slate-200 bg-white text-slate-600 shrink-0">
          <span className="w-7 h-7 rounded-full bg-emerald-500 text-white flex items-center justify-center shadow-sm">
            <Plus className="w-5 h-5" strokeWidth={2.6} />
          </span>
          <span className="w-px h-5 bg-slate-300" />
          <button
            type="button"
            onClick={onAbrirFinanceiro}
            title="Ver financeiro"
            className="p-1 hover:text-marca-600"
          >
            <DollarSign className="w-5 h-5" />
          </button>
          <span className="p-1 text-slate-500">
            <Lock className="w-5 h-5" />
          </span>

          <LegendaStatus />

          {denteFocado && (
            <span className="ml-auto inline-flex items-center gap-1.5 bg-slate-100 text-slate-700 px-2 py-0.5 rounded text-[13px] font-semibold">
              Dente {denteFocado} selecionado
              <button
                type="button"
                onClick={() => onSelecionarDente(null)}
                className="underline hover:text-marca-700"
              >
                Desmarcar
              </button>
            </span>
          )}
        </div>

        <div className="flex-1 overflow-auto">
          <table style={{ minWidth: 36 + 180 + larguras.regiao + larguras.pac + larguras.acoes }} className="w-full table-fixed text-left border-collapse text-[14px] baixa:text-[13px] text-slate-700">
            <colgroup>
              <col style={{ width: 36 }} />
              <col />
              <col style={{ width: larguras.regiao }} />
              <col style={{ width: larguras.pac }} />
              <col style={{ width: larguras.acoes }} />
            </colgroup>
            <thead className="sticky top-0 z-10 bg-slate-100">
              <tr className="border-b border-slate-300 text-[13px] font-normal text-slate-700">
                <th className="py-1 px-2 w-9 font-normal" />
                <th className="py-1 px-2 font-normal truncate">Procedimento</th>
                <th className="relative py-1 px-2 font-normal border-l border-slate-300 truncate">
                  <AlcaColuna rotulo="Região" onPointerDown={(e) => iniciarArraste('regiao', larguras.regiao, e)} />
                  Região
                </th>
                <th className="relative py-1 px-2 font-normal text-right border-l border-slate-300 truncate">
                  <AlcaColuna rotulo="Valor" onPointerDown={(e) => iniciarArraste('pac', larguras.pac, e)} />
                  Valor
                </th>
                <th className="relative py-1 px-1 font-normal text-center border-l border-slate-300 truncate">
                  <AlcaColuna rotulo="Ações" onPointerDown={(e) => iniciarArraste('acoes', larguras.acoes, e)} />
                  Ações
                </th>
              </tr>
            </thead>
            <tbody>
              {registrosTabelaDireita.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-slate-400 text-[14px]">
                    Nenhum procedimento registrado no odontograma ainda.
                  </td>
                </tr>
              ) : (
                linhas.map(({ reg, quantidade }, index) => {
                  const nomeProc = extrairDadosProcedimento(reg).titulo;
                  const statusStr = String(reg.status || '').toUpperCase();
                  const concluido = statusStr === 'REALIZADO';
                  const observado = statusStr === 'OBSERVADO';

                  return (
                    <tr
                      key={reg.id}
                      onClick={(e) => {
                        if (!ehBocaToda(reg.procedimento || '')) onSelecionarDente(reg.numero_dente);
                        setMenu(posicaoDoClique(e, reg));
                      }}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        if (!ehBocaToda(reg.procedimento || '')) onSelecionarDente(reg.numero_dente);
                        setMenu(posicaoDoClique(e, reg));
                      }}
                      title="Clique ou use o botão direito para ver as opções do procedimento"
                      className={`cursor-pointer border-b border-slate-200 transition-colors ${
                        denteFocado === reg.numero_dente && !ehBocaToda(reg.procedimento || '') ? 'bg-slate-100' : 'hover:bg-slate-50'
                      }`}
                    >
                      <td
                        className="py-1 px-2 text-slate-700 align-middle"
                        // Faixa da cor do status na borda esquerda: dá para separar as linhas de relance.
                        style={{ boxShadow: `inset 4px 0 0 ${COR_STATUS[chaveStatus(reg.status)]}` }}
                      >
                        {String(index + 1).padStart(2, '0')}
                      </td>
                      <td className="py-1 px-2 align-middle">
                        <div className="flex items-center gap-2 min-w-0">
                          <IconeProcedimento tipo={iconeDaCategoria(reg.procedimento)} tamanho={26} />
                          <div className="min-w-0">
                            <div className="text-[14px] baixa:text-[13px] text-slate-800 leading-snug truncate" title={nomeProc}>
                              {nomeProc}
                              {quantidade > 1 && (
                                <span
                                  className="ml-1.5 text-[13px] text-slate-500"
                                  title={`${quantidade} registros iguais; editar ou excluir altera um deles`}
                                >
                                  ({quantidade}x)
                                </span>
                              )}
                            </div>
                            <LinhaStatus reg={reg} />
                            <ResumoDetalhes reg={reg} />
                          </div>
                        </div>
                      </td>
                      <td className="py-1 px-2 align-middle whitespace-nowrap truncate" title={regiaoDoRegistro(reg)}>
                        {regiaoDoRegistro(reg)}
                      </td>
                      <td className="py-1 px-2 text-right align-middle whitespace-nowrap">
                        {observado ? '—' : formatarMoeda(Number(reg.valor || 0))}
                      </td>
                      <td
                        className="py-1 px-1 text-center align-middle whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-1">
                          <BotaoEtapas reg={reg} onAbrir={onEtapas} />
                          <BotaoDetalhes reg={reg} onAbrir={onDetalhes} />
                          <button
                            type="button"
                            onClick={() => onEditar(reg)}
                            title="Editar procedimento"
                            className="p-0.5 rounded text-slate-400 hover:text-marca-600 transition"
                          >
                            <Pencil className="w-[18px] h-[18px]" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onExcluir(reg.id)}
                            title="Excluir procedimento"
                            className="p-0.5 rounded text-slate-400 hover:text-red-600 transition"
                          >
                            <Trash2 className="w-[18px] h-[18px]" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onAlternarStatus(reg)}
                            title={concluido ? 'Marcar como A realizar' : 'Marcar como Realizado'}
                            className="p-0.5 rounded transition"
                          >
                            {concluido ? (
                              <CheckSquare className="w-5 h-5 text-blue-700" />
                            ) : (
                              <Square className="w-5 h-5 text-slate-400 hover:text-blue-600" />
                            )}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <MenuAcoesProcedimento
        menu={menu}
        onFechar={fecharMenu}
        onEditar={onEditar}
        onDetalhes={onDetalhes}
        onEtapas={onEtapas}
        onStatus={onDefinirStatus}
        onExcluir={(reg) => onExcluir(reg.id)}
      />

      {/* RODAPÉ FIXO DE TOTALIZADORES */}
      <div className="border-t border-slate-300 bg-slate-100 px-3 py-1 baixa:py-0.5 text-[13px] baixa:text-[12px] text-slate-700 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div>
          Procedimentos: {totalProcedimentos} | Valor total: R$ {formatarMoeda(valorTotal)} |
          Finalizado: R$ {formatarMoeda(valorFinalizado)} | A realizar: R${' '}
          {formatarMoeda(valorARealizar)}
        </div>
      </div>
    </div>
  );
}
