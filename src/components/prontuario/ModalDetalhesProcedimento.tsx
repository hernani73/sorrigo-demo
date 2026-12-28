'use client';

import { useState, type ReactNode } from 'react';
import { AlertTriangle, Trash2, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import type { OdontogramaRegistro } from '@/types/database';
import { extrairDadosProcedimento } from '@/lib/prontuario';
import {
  COMPRIMENTOS_IMPLANTE,
  CONEXOES_IMPLANTE,
  DIAMETROS_IMPLANTE,
  FABRICANTES_IMPLANTE,
  MIGRATION_DETALHES,
  NOMES_CANAIS,
  OPCOES_CIMENTO,
  OPCOES_INSTRUMENTACAO,
  OPCOES_IRRIGADORA,
  OPCOES_LIMA_MEMORIA,
  OPCOES_MEDICACAO,
  type CanalEndodontia,
  type DetalhesEndodontia,
  type DetalhesImplante,
  type DetalhesProcedimento,
  type TipoDetalhe,
  canaisPadraoDoDente,
  canalVazio,
  endodontiaInicial,
  erroDeColunaAusente,
  implanteInicial,
  semColunaDetalhes,
} from '@/lib/detalhesClinicos';
import { confirmar } from '@/lib/avisos';
import { Modal } from '@/components/ui/Modal';

const AVISO_MIGRATION = `Os dados técnicos ainda não podem ser gravados: rode a migration ${MIGRATION_DETALHES} no SQL Editor do Supabase e recarregue a página.`;

const campo =
  'w-full border border-slate-300 rounded-sm px-1.5 py-1 text-xs text-slate-700 bg-white focus:outline-none focus:border-marca-600 placeholder:text-slate-400';

/** Seleção com botão de limpar (X), como no Easy Dental. Mantém valores antigos fora da lista. */
function Selecao({
  valor,
  opcoes,
  onChange,
  placeholder,
}: {
  valor: string;
  opcoes: string[];
  onChange: (v: string) => void;
  placeholder: string;
}) {
  const lista = valor && !opcoes.includes(valor) ? [valor, ...opcoes] : opcoes;
  return (
    <div className="relative flex-1 min-w-0">
      <select
        value={valor}
        onChange={(e) => onChange(e.target.value)}
        className={`${campo} pr-12 appearance-none ${valor ? '' : 'text-slate-400'}`}
      >
        <option value="">{placeholder}</option>
        {lista.map((o) => (
          <option key={o} value={o} className="text-slate-700">
            {o}
          </option>
        ))}
      </select>
      {valor && (
        <button
          type="button"
          onClick={() => onChange('')}
          title="Limpar"
          className="absolute right-6 top-1/2 -translate-y-1/2 text-slate-500 hover:text-red-600"
        >
          <X size={16} />
        </button>
      )}
      <span className="pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2 text-slate-500 text-[12px]">
        ▼
      </span>
    </div>
  );
}

/** Número com uma casa decimal (CAD, CRT, L-INI, L-FIN). */
function CampoDecimal({ valor, onChange }: { valor: string; onChange: (v: string) => void }) {
  return (
    <input
      type="number"
      inputMode="decimal"
      step="0.1"
      min="0"
      placeholder="0,0"
      value={valor}
      onChange={(e) => onChange(e.target.value)}
      onBlur={() => {
        if (valor === '') return;
        const n = Number(valor.replace(',', '.'));
        onChange(Number.isFinite(n) ? n.toFixed(1) : '');
      }}
      className={`${campo} text-right`}
    />
  );
}

function Moldura({
  titulo,
  dente,
  onFechar,
  rodape,
  children,
}: {
  titulo: string;
  dente: number | null;
  onFechar: () => void;
  rodape: ReactNode;
  children: ReactNode;
}) {
  return (
    <Modal onFechar={onFechar} rotulo="Detalhes do procedimento"
      onClick={onFechar}
      className="fixed inset-0 bg-black/40 flex items-center justify-center p-2 sm:p-4 z-50"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white shadow-xl w-full max-w-4xl max-h-[95vh] flex flex-col text-xs"
      >
        <div className="relative px-24 py-2.5 border-b border-slate-200 text-center">
          <span className="text-[15px] font-semibold text-marca-600">{titulo}</span>
          {dente ? (
            <span className="hidden sm:block absolute right-10 top-1/2 -translate-y-1/2 font-bold text-slate-700 text-[15px]">
              Dente {dente}
            </span>
          ) : null}
          <button
            type="button"
            onClick={onFechar}
            title="Fechar"
            className="absolute right-2 top-1/2 -translate-y-1/2 bg-marca-600 hover:bg-marca-700 text-white rounded-sm p-0.5"
          >
            <X size={18} />
          </button>
        </div>
        <div className="flex-1 overflow-auto p-3 sm:p-5">
          {dente ? (
            <div className="sm:hidden font-bold text-slate-700 text-[15px] mb-2">Dente {dente}</div>
          ) : null}
          {children}
        </div>
        <div className="border-t border-slate-200 bg-slate-50 px-3 py-2 flex justify-end gap-2">
          {rodape}
        </div>
      </div>
    </Modal>
  );
}

function Botoes({
  salvando,
  bloqueado,
  rotulo,
  onGravar,
  onCancelar,
}: {
  salvando: boolean;
  bloqueado: boolean;
  rotulo: string;
  onGravar: () => void;
  onCancelar: () => void;
}) {
  return (
    <>
      <button
        type="button"
        onClick={onGravar}
        disabled={salvando || bloqueado}
        title={bloqueado ? AVISO_MIGRATION : undefined}
        className="border border-slate-300 bg-white hover:bg-slate-100 px-3 py-1.5 font-semibold text-slate-700 rounded-sm disabled:opacity-50"
      >
        {salvando ? 'Gravando...' : rotulo}
      </button>
      <button
        type="button"
        onClick={onCancelar}
        className="border border-slate-300 bg-white hover:bg-slate-100 px-3 py-1.5 font-semibold text-slate-700 rounded-sm"
      >
        Cancelar
      </button>
    </>
  );
}

function Avisos({ semColuna, erro }: { semColuna: boolean; erro: string | null }) {
  return (
    <>
      {semColuna && (
        <p className="mb-3 flex items-start gap-2 bg-amber-50 border border-amber-300 text-amber-900 rounded px-3 py-2">
          <AlertTriangle size={18} className="shrink-0 mt-0.5" /> {AVISO_MIGRATION}
        </p>
      )}
      {erro && (
        <p className="mt-3 text-red-600 bg-red-50 border border-red-200 rounded px-3 py-2">{erro}</p>
      )}
    </>
  );
}

/** Grava `detalhes` mantendo as outras seções já salvas. */
async function gravarDetalhes(
  registro: OdontogramaRegistro,
  parcial: DetalhesProcedimento
): Promise<string | null> {
  const detalhes: DetalhesProcedimento = { ...(registro.detalhes ?? {}), ...parcial };
  const { error } = await supabase
    .from('odontograma_registros')
    .update({ detalhes })
    .eq('id', registro.id);
  if (!error) return null;
  return erroDeColunaAusente(error.message) ? AVISO_MIGRATION : 'Não foi possível gravar: ' + error.message;
}

interface ModalProps {
  registro: OdontogramaRegistro;
  onFechar: () => void;
  onSalvo: () => void;
}

// ---------------------------------------------------------------------------

/** ISO -> valor de <input type="datetime-local"> no horário local. */
function paraCampoData(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** Valor de <input type="datetime-local"> -> ISO (vazio ou inválido devolve null). */
function deCampoData(valor: string): string | null {
  const d = new Date(valor);
  return valor && !Number.isNaN(d.getTime()) ? d.toISOString() : null;
}

function ModalEndodontia({ registro, onFechar, onSalvo }: ModalProps) {
  const titulo = extrairDadosProcedimento(registro).titulo;
  const semColuna = semColunaDetalhes(registro);
  const [dados, setDados] = useState<DetalhesEndodontia>(() => endodontiaInicial(registro));
  const [novaNota, setNovaNota] = useState('');
  const [novaData, setNovaData] = useState(() => paraCampoData(new Date().toISOString()));
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const alterar = <K extends keyof DetalhesEndodontia>(chave: K, valor: DetalhesEndodontia[K]) =>
    setDados((d) => ({ ...d, [chave]: valor }));

  function alterarCanal(indice: number, chave: keyof CanalEndodontia, valor: string) {
    setDados((d) => ({
      ...d,
      canais: d.canais.map((c, i) => (i === indice ? { ...c, [chave]: valor } : c)),
    }));
  }

  async function inserirNota() {
    const texto = novaNota.trim();
    if (!texto) return;
    const { data } = await supabase.auth.getSession();
    const autor = data.session?.user.email ?? null;
    setDados((d) => ({
      ...d,
      historico: [...d.historico, { em: deCampoData(novaData) ?? new Date().toISOString(), texto, autor }],
    }));
    setNovaNota('');
    setNovaData(paraCampoData(new Date().toISOString()));
  }

  function alterarNota(indice: number, parcial: Partial<{ em: string; texto: string }>) {
    setDados((d) => ({
      ...d,
      historico: d.historico.map((n, i) => (i === indice ? { ...n, ...parcial } : n)),
    }));
  }

  async function gravar() {
    setErro(null);
    setSalvando(true);
    // Nota digitada e não inserida também vai para o histórico.
    let final = dados;
    if (novaNota.trim()) {
      const { data } = await supabase.auth.getSession();
      final = {
        ...dados,
        historico: [
          ...dados.historico,
          { em: deCampoData(novaData) ?? new Date().toISOString(), texto: novaNota.trim(), autor: data.session?.user.email ?? null },
        ],
      };
    }
    const falha = await gravarDetalhes(registro, { endodontia: final });
    setSalvando(false);
    if (falha) return setErro(falha);
    onSalvo();
  }

  const th = 'px-1 pb-1 text-left font-bold text-slate-800 text-[15px] whitespace-nowrap';

  // Canais esperados para o dente (incisivos e caninos 1, pré-molares superiores 2...).
  const padraoDoDente = canaisPadraoDoDente(registro.numero_dente);
  const mesmoQuePadrao =
    dados.canais.length === padraoDoDente.length &&
    dados.canais.every((c, i) => c.nome === padraoDoDente[i]);

  async function usarPadraoDoDente() {
    const preenchidos = dados.canais.some((c) => c.ref || c.cad || c.crt || c.l_ini || c.l_fin || c.pat || c.obs);
    if (preenchidos && !await confirmar('Trocar os canais da tabela pelos do padrão do dente? As medidas digitadas serão perdidas.', { perigo: true })) {
      return;
    }
    alterar('canais', padraoDoDente.map((nome) => canalVazio(nome)));
  }

  return (
    <Moldura
      titulo={`Endodontia | ${titulo}`}
      dente={registro.numero_dente}
      onFechar={onFechar}
      rodape={
        <Botoes
          salvando={salvando}
          bloqueado={semColuna}
          rotulo="Gravar dados do canal"
          onGravar={gravar}
          onCancelar={onFechar}
        />
      }
    >
      <Avisos semColuna={semColuna} erro={null} />

      <div className="overflow-x-auto">
        <table className="w-full min-w-[720px] border-separate border-spacing-x-1 border-spacing-y-1">
          <thead>
            <tr>
              <th className="w-6" />
              <th className={`${th} w-44`}>Canal</th>
              <th className={`${th} w-20`} title="Referência (ponto de referência coronário)">REF</th>
              <th className={`${th} w-16`} title="Comprimento aparente do dente (mm)">CAD</th>
              <th className={`${th} w-16`} title="Comprimento real de trabalho (mm)">CRT</th>
              <th className={`${th} w-16`} title="Lima inicial">L-INI</th>
              <th className={`${th} w-16`} title="Lima final">L-FIN</th>
              <th className={`${th} w-16`} title="Instrumento de patência">PAT</th>
              <th className={th}>OBS</th>
            </tr>
          </thead>
          <tbody>
            {dados.canais.map((canal, i) => (
              <tr key={i}>
                <td>
                  <button
                    type="button"
                    onClick={() => alterar('canais', dados.canais.filter((_, j) => j !== i))}
                    title="Excluir canal"
                    className="text-slate-600 hover:text-red-600 p-0.5"
                  >
                    <Trash2 size={19} />
                  </button>
                </td>
                <td>
                  <Selecao
                    valor={canal.nome}
                    opcoes={NOMES_CANAIS}
                    placeholder="Selecione o canal"
                    onChange={(v) => alterarCanal(i, 'nome', v)}
                  />
                </td>
                <td>
                  <input
                    value={canal.ref}
                    onChange={(e) => alterarCanal(i, 'ref', e.target.value)}
                    placeholder="Referência"
                    className={campo}
                  />
                </td>
                {(['cad', 'crt', 'l_ini', 'l_fin'] as const).map((k) => (
                  <td key={k}>
                    <CampoDecimal valor={canal[k]} onChange={(v) => alterarCanal(i, k, v)} />
                  </td>
                ))}
                <td>
                  <input
                    value={canal.pat}
                    onChange={(e) => alterarCanal(i, 'pat', e.target.value)}
                    placeholder="#10"
                    className={campo}
                  />
                </td>
                <td>
                  <input
                    value={canal.obs}
                    onChange={(e) => alterarCanal(i, 'obs', e.target.value)}
                    placeholder="Observações"
                    className={campo}
                  />
                </td>
              </tr>
            ))}
            {dados.canais.length === 0 && (
              <tr>
                <td colSpan={9} className="py-3 text-center text-slate-400">
                  Nenhum canal. Use “+ Criar novo canal”.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 mt-1 mb-6">
        <span className="text-xs text-slate-500">
          {registro.numero_dente
            ? `Padrão do dente ${registro.numero_dente}: ${padraoDoDente.length} ${
                padraoDoDente.length === 1 ? 'canal' : 'canais'
              } (${padraoDoDente.join(', ')})`
            : ''}
        </span>
        <span className="flex items-center gap-4">
          {!mesmoQuePadrao && (
            <button
              type="button"
              onClick={usarPadraoDoDente}
              className="text-marca-700 hover:underline"
              title="Troca os canais da tabela pelos canais padrão deste dente"
            >
              Usar canais padrão do dente
            </button>
          )}
          <button
            type="button"
            onClick={() => alterar('canais', [...dados.canais, canalVazio()])}
            className="text-marca-700 hover:underline"
          >
            + Criar novo canal
          </button>
        </span>
      </div>

      {/* HISTÓRICO: o registro principal do procedimento (data e texto editáveis) */}
      <section className="rounded-md border-2 border-marca-600/40 bg-marca-50/40 p-3 mb-4">
        <h3 className="text-base font-bold text-slate-900 mb-2">Histórico do procedimento</h3>
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="datetime-local"
            value={novaData}
            onChange={(e) => setNovaData(e.target.value)}
            title="Data e hora da anotação"
            className={`${campo} sm:w-52 shrink-0 text-sm py-1.5`}
          />
          <input
            value={novaNota}
            onChange={(e) => setNovaNota(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                inserirNota();
              }
            }}
            placeholder="Inserir nova anotação no histórico (ex.: Obturação dos canais)"
            className={`${campo} text-sm py-1.5`}
          />
          <button
            type="button"
            onClick={inserirNota}
            disabled={!novaNota.trim()}
            className="rounded-md bg-marca-600 hover:bg-marca-700 text-white text-sm font-bold px-4 py-1.5 disabled:bg-slate-300"
          >
            Inserir
          </button>
        </div>
        {dados.historico.length === 0 ? (
          <p className="mt-2 text-sm text-slate-500">Nenhuma anotação ainda.</p>
        ) : (
          <ul className="mt-2 space-y-1.5">
            {dados.historico
              .map((nota, i) => ({ nota, i }))
              .sort((a, b) => new Date(b.nota.em).getTime() - new Date(a.nota.em).getTime())
              .map(({ nota, i }) => (
                <li key={i} className="flex flex-col sm:flex-row sm:items-start gap-1.5 bg-white border border-slate-200 rounded-md p-2">
                  <input
                    type="datetime-local"
                    value={paraCampoData(nota.em)}
                    onChange={(e) => {
                      const iso = deCampoData(e.target.value);
                      if (iso) alterarNota(i, { em: iso });
                    }}
                    title="Editar data e hora"
                    className={`${campo} sm:w-52 shrink-0 text-sm py-1`}
                  />
                  <div className="flex-1 min-w-0">
                    <textarea
                      value={nota.texto}
                      onChange={(e) => alterarNota(i, { texto: e.target.value })}
                      rows={Math.min(5, Math.max(1, nota.texto.split('\n').length))}
                      className={`${campo} text-sm py-1 resize-y`}
                    />
                    {nota.autor && <div className="text-xs text-slate-400 mt-0.5">{nota.autor}</div>}
                  </div>
                  <button
                    type="button"
                    onClick={() => alterar('historico', dados.historico.filter((_, j) => j !== i))}
                    title="Remover anotação"
                    className="text-slate-400 hover:text-red-600 p-1 self-start"
                  >
                    <Trash2 size={16} />
                  </button>
                </li>
              ))}
          </ul>
        )}
      </section>

      <div className="grid grid-cols-1 md:grid-cols-[minmax(0,30rem)_minmax(0,1fr)] gap-3 md:gap-5 items-start">
      <div className="space-y-2">
        {(
          [
            ['Lima memória', 'lima_memoria', OPCOES_LIMA_MEMORIA, 'Selecione o tipo de lima memória'],
            ['Sistema de instrumentação', 'instrumentacao', OPCOES_INSTRUMENTACAO, 'Selecione o tipo de instrumentação'],
            ['Solução irrigadora', 'irrigadora', OPCOES_IRRIGADORA, 'Selecione o tipo de solução irrigadora'],
            ['Medicação intra-canal', 'medicacao', OPCOES_MEDICACAO, 'Selecione o tipo de medicação intra-canal'],
            ['Cimento obturador', 'cimento', OPCOES_CIMENTO, 'Selecione o tipo de cimento obturador'],
          ] as const
        ).map(([rotulo, chave, opcoes, placeholder]) => (
          <div key={chave} className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-2">
            <label className="sm:w-36 sm:text-right font-bold text-slate-800 text-[14px] leading-tight shrink-0">
              {rotulo}:
            </label>
            <Selecao
              valor={dados[chave]}
              opcoes={[...opcoes]}
              placeholder={placeholder}
              onChange={(v) => alterar(chave, v)}
            />
          </div>
        ))}
      </div>
      <textarea
        value={dados.observacoes}
        onChange={(e) => alterar('observacoes', e.target.value)}
        placeholder="Observações sobre o procedimento"
        rows={4}
        aria-label="Observações sobre o procedimento"
        className={`${campo} resize-y text-slate-600 bg-slate-50`}
      />
      </div>

      <Avisos semColuna={false} erro={erro} />
    </Moldura>
  );
}

// ---------------------------------------------------------------------------

function ModalImplante({ registro, onFechar, onSalvo }: ModalProps) {
  const titulo = extrairDadosProcedimento(registro).titulo;
  const semColuna = semColunaDetalhes(registro);
  const [dados, setDados] = useState<DetalhesImplante>(() => implanteInicial(registro));
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const alterar = (chave: keyof DetalhesImplante, valor: string) =>
    setDados((d) => ({ ...d, [chave]: valor }));

  async function gravar() {
    setErro(null);
    for (const k of ['diametro', 'comprimento'] as const) {
      const v = dados[k].replace(',', '.');
      if (v && (!Number.isFinite(Number(v)) || Number(v) <= 0)) {
        return setErro(`${k === 'diametro' ? 'Diâmetro' : 'Comprimento'} inválido.`);
      }
    }
    setSalvando(true);
    const falha = await gravarDetalhes(registro, {
      implante: {
        ...dados,
        fabricante: dados.fabricante.trim(),
        diametro: dados.diametro.replace(',', '.'),
        comprimento: dados.comprimento.replace(',', '.'),
      },
    });
    setSalvando(false);
    if (falha) return setErro(falha);
    onSalvo();
  }

  const rotulo = 'sm:w-44 sm:text-right font-bold text-slate-800 text-[15px] shrink-0';
  const linha = 'flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-2';

  return (
    <Moldura
      titulo={`Implantodontia | ${titulo}`}
      dente={registro.numero_dente}
      onFechar={onFechar}
      rodape={
        <Botoes
          salvando={salvando}
          bloqueado={semColuna}
          rotulo="Gravar dados do implante"
          onGravar={gravar}
          onCancelar={onFechar}
        />
      }
    >
      <Avisos semColuna={semColuna} erro={null} />
      <div className="space-y-3 max-w-2xl pt-6">
        <div className={linha}>
          <label htmlFor="modaldetalhesprocedimento-fabricante" className={rotulo}>Fabricante:</label>
          <input id="modaldetalhesprocedimento-fabricante"
            list="fabricantes-implante"
            value={dados.fabricante}
            onChange={(e) => alterar('fabricante', e.target.value)}
            placeholder="Selecione ou digite o fabricante"
            className={campo}
          />
          <datalist id="fabricantes-implante">
            {FABRICANTES_IMPLANTE.map((f) => (
              <option key={f} value={f} />
            ))}
          </datalist>
        </div>

        <div className={linha}>
          <label className={rotulo}>Modelo / conexão:</label>
          <div className="flex flex-wrap gap-1.5">
            {CONEXOES_IMPLANTE.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => alterar('conexao', dados.conexao === c ? '' : c)}
                className={`px-3 py-1 rounded-sm border font-semibold transition ${
                  dados.conexao === c
                    ? 'bg-marca-600 border-marca-600 text-white'
                    : 'border-slate-300 text-slate-600 hover:bg-slate-50'
                }`}
              >
                {c}
              </button>
            ))}
          </div>
        </div>

        <div className={linha}>
          <label className={rotulo}>Tamanho (mm):</label>
          <div className="flex items-center gap-2">
            <input
              list="diametros-implante"
              inputMode="decimal"
              value={dados.diametro}
              onChange={(e) => alterar('diametro', e.target.value)}
              placeholder="Ø diâmetro"
              className={`${campo} w-28`}
            />
            <span className="text-slate-500 font-bold">×</span>
            <input
              list="comprimentos-implante"
              inputMode="decimal"
              value={dados.comprimento}
              onChange={(e) => alterar('comprimento', e.target.value)}
              placeholder="comprimento"
              className={`${campo} w-28`}
            />
            <span className="text-slate-500">mm</span>
            <datalist id="diametros-implante">
              {DIAMETROS_IMPLANTE.map((d) => (
                <option key={d} value={d} />
              ))}
            </datalist>
            <datalist id="comprimentos-implante">
              {COMPRIMENTOS_IMPLANTE.map((d) => (
                <option key={d} value={d} />
              ))}
            </datalist>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-1 sm:gap-2">
          <label htmlFor="modaldetalhesprocedimento-especificacoes" className={`${rotulo} sm:pt-1`}>Especificações:</label>
          <textarea id="modaldetalhesprocedimento-especificacoes"
            value={dados.especificacoes}
            onChange={(e) => alterar('especificacoes', e.target.value)}
            placeholder="Lote, torque de inserção, ISQ, plataforma, cicatrizador/pilar, enxerto..."
            className={`${campo} min-h-[110px] resize-y`}
          />
        </div>
      </div>
      <Avisos semColuna={false} erro={erro} />
    </Moldura>
  );
}

// ---------------------------------------------------------------------------

/** Abre o submenu técnico (Endodontia ou Implantodontia) de um procedimento. */
export function ModalDetalhesProcedimento({
  tipo,
  ...props
}: ModalProps & { tipo: TipoDetalhe }) {
  return tipo === 'ENDODONTIA' ? <ModalEndodontia {...props} /> : <ModalImplante {...props} />;
}
