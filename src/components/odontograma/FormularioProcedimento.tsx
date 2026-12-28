'use client';

import type { FormEvent } from 'react';
import type { Profissional } from '@/lib/gestao';
import type { useCatalogoProcedimentos } from '@/lib/useCatalogoProcedimentos';
import type { useFormularioProcedimento, useSelecaoDentes } from '@/components/odontograma/useEstadoOdontograma';
import { ehBocaToda } from '@/lib/prontuario';
import { Plus, CheckCircle2, Clock, Eye, DollarSign, X } from 'lucide-react';
import { SeletorVisualProcedimentos } from '@/components/odontograma/SeletorVisualProcedimentos';

interface FormularioProcedimentoProps {
  form: ReturnType<typeof useFormularioProcedimento>;
  selecao: ReturnType<typeof useSelecaoDentes>;
  /** O procedimento escolhido é de boca toda (não precisa de dente). */
  bocaToda: boolean;
  mostrarFormulario: boolean;
  catalogoProcedimentos: ReturnType<typeof useCatalogoProcedimentos>['catalogo'];
  profissionaisAtivos: Profissional[];
  filtrarProcedimentos: (termo: string) => void;
  escolherProcedimento: (novo: string) => void;
  onSubmit: (e: FormEvent) => void;
  onSelecionarDenteFocado?: (dente: number | null) => void;
}

/** Cartão de lançamento de procedimento (faces, procedimento, status, valor, profissional). */
export function FormularioProcedimento({
  form,
  selecao,
  bocaToda,
  mostrarFormulario,
  catalogoProcedimentos,
  profissionaisAtivos,
  filtrarProcedimentos,
  escolherProcedimento,
  onSubmit: handleAdicionarProcedimento,
  onSelecionarDenteFocado,
}: FormularioProcedimentoProps) {
  const {
    buscaProc, buscaTextoAberta, nomePersonalizado, procedimento, profissionalId, salvando, status, valor,
    setBuscaTextoAberta, setFormBocaToda, setNomePersonalizado, setProcedimento, setProfissionalId, setStatus, setValor,
  } = form;
  const { dentesSelecionados, setDentesSelecionados, setFacesSelecionadas } = selecao;

  return (
        <div className="shrink-0 bg-white px-1 py-0.5">
          {/* Com dente selecionado, o número do dente, marcar ausente e limpar ficam na aba do
              histórico (embaixo) e as faces se marcam no próprio odontograma: aqui fica só o lançamento. */}
          {(!mostrarFormulario || bocaToda) && (
            <div className="flex items-center justify-between gap-2 mb-1">
              {mostrarFormulario ? (
                <>
                  <span className="text-sm font-bold text-marca-900">Boca toda</span>
                  <button
                    type="button"
                    onClick={() => {
                      setFormBocaToda(false);
                      setDentesSelecionados([]);
                      setFacesSelecionadas([]);
                      onSelecionarDenteFocado?.(null);
                    }}
                    title="Limpar seleção"
                    className="text-slate-500 hover:text-slate-800"
                  >
                    <X size={18} />
                  </button>
                </>
              ) : (
                <>
                  <h3 className="text-[14px] font-semibold text-slate-800">Lançar procedimento / achado</h3>
                  <div className="flex flex-wrap items-center justify-end gap-x-2.5 gap-y-0.5 text-[14px]">
                    <span className="text-slate-500">Boca toda:</span>
                    {[
                      { rotulo: 'Profilaxia', chave: 'Profilaxia' },
                      { rotulo: 'Flúor', chave: 'Flúor' },
                      { rotulo: 'Clareamento caseiro', chave: 'Clareamento Dental Caseiro' },
                      { rotulo: 'Clareamento consultório', chave: 'Clareamento Dental de Consultório' },
                    ].map(({ rotulo, chave }) => (
                      <button
                        key={rotulo}
                        type="button"
                        onClick={() => {
                          const item = catalogoProcedimentos
                            .flatMap((g) => g.itens)
                            .find((i) => ehBocaToda(i) && i.includes(chave));
                          if (item) setProcedimento(item);
                          setFormBocaToda(true);
                        }}
                        className="font-semibold text-marca-600 hover:underline"
                      >
                        {rotulo}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}

          {mostrarFormulario ? (
            <form onSubmit={handleAdicionarProcedimento} className="space-y-1 text-[14px] baixa:text-[13px]">
              {procedimento !== 'CUSTOM' && (
                <SeletorVisualProcedimentos
                  catalogo={catalogoProcedimentos}
                  procedimentoSelecionado={procedimento}
                  onSelecionar={escolherProcedimento}
                />
              )}

              <div className="flex items-center justify-between gap-2">
                <span
                  className="text-[13px] font-semibold text-slate-700 truncate"
                  title={procedimento === 'CUSTOM' ? nomePersonalizado : procedimento}
                >
                  {procedimento === 'CUSTOM'
                    ? nomePersonalizado || 'Procedimento personalizado'
                    : procedimento}
                </span>
                <button
                  type="button"
                  onClick={() => setBuscaTextoAberta((v) => !v)}
                  className="shrink-0 text-[12px] font-semibold text-marca-600 hover:underline"
                >
                  {buscaTextoAberta ? 'Ocultar busca' : 'Buscar por nome...'}
                </button>
              </div>

              {buscaTextoAberta && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={buscaProc}
                    onChange={(e) => filtrarProcedimentos(e.target.value)}
                    placeholder="Filtrar procedimento..."
                    className="w-full border border-slate-400 rounded px-2.5 py-1.5 text-[15px] text-slate-900 placeholder:text-slate-500 bg-slate-50 focus:bg-white focus:outline-none focus:border-marca-600"
                  />

                  <select
                    value={procedimento}
                    onChange={(e) => escolherProcedimento(e.target.value)}
                    className="w-full border border-slate-400 rounded px-2 py-1.5 text-[15px] text-slate-900 focus:outline-none focus:border-marca-600"
                  >
                    {catalogoProcedimentos.map((grupo) => {
                      const itensFiltrados = grupo.itens.filter((item) =>
                        item.toLowerCase().includes(buscaProc.toLowerCase())
                      );
                      if (itensFiltrados.length === 0) return null;

                      return (
                        <optgroup key={grupo.especialidade} label={grupo.especialidade}>
                          {itensFiltrados.map((proc) => (
                            <option key={proc} value={proc}>
                              {proc}
                            </option>
                          ))}
                        </optgroup>
                      );
                    })}
                    <option value="CUSTOM">+ Outro procedimento personalizado...</option>
                  </select>
                </div>
              )}

              {procedimento === 'CUSTOM' && (
                <input
                  type="text"
                  required
                  placeholder="Digite o nome exato do procedimento..."
                  value={nomePersonalizado}
                  onChange={(e) => setNomePersonalizado(e.target.value)}
                  className="w-full border border-marca-600 bg-marca-50/30 rounded px-2.5 py-1.5 text-[15px] text-slate-900 placeholder:text-slate-500 focus:outline-none"
                />
              )}

              {/* Status, valor, profissional e botão numa linha só (quebra só em tela estreita). */}
              <div className="flex flex-wrap items-center gap-1">
                <div className="flex-[3_1_240px] grid grid-cols-3 gap-1 p-0.5 bg-slate-100 rounded border border-slate-300">
                  <button
                    type="button"
                    onClick={() => setStatus('OBSERVADO')}
                    className={`flex items-center justify-center gap-1 py-0.5 rounded text-xs font-bold transition ${
                      status === 'OBSERVADO'
                        ? 'bg-green-600 text-white'
                        : 'text-slate-700 hover:bg-green-50'
                    }`}
                  >
                    <Eye size={15} /> Observado
                  </button>
                  <button
                    type="button"
                    onClick={() => setStatus('PLANEJADO')}
                    className={`flex items-center justify-center gap-1 py-0.5 rounded text-xs font-bold transition ${
                      status === 'PLANEJADO'
                        ? 'bg-red-600 text-white'
                        : 'text-slate-700 hover:bg-red-50'
                    }`}
                  >
                    <Clock size={15} /> A Realizar
                  </button>
                  <button
                    type="button"
                    onClick={() => setStatus('REALIZADO')}
                    className={`flex items-center justify-center gap-1 py-0.5 rounded text-xs font-bold transition ${
                      status === 'REALIZADO'
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-700 hover:bg-blue-50'
                    }`}
                  >
                    <CheckCircle2 size={15} /> Realizado
                  </button>
                </div>

                <div className="flex-[1_1_96px] relative">
                  <DollarSign size={15} className="absolute left-1.5 top-1/2 -translate-y-1/2 text-slate-500" />
                  <input
                    type="number"
                    step="0.01"
                    disabled={status === 'OBSERVADO'}
                    placeholder={status === 'OBSERVADO' ? 'Sem valor' : 'Valor R$'}
                    value={status === 'OBSERVADO' ? '' : valor}
                    onChange={(e) => setValor(e.target.value)}
                    className="w-full border border-slate-400 rounded pl-6 pr-2 py-0.5 text-[14px] baixa:text-[13px] text-slate-900 placeholder:text-slate-500 focus:outline-none focus:border-marca-600 disabled:bg-slate-100"
                  />
                </div>

                {profissionaisAtivos.length > 1 && (
                  <select
                    value={profissionalId}
                    onChange={(e) => setProfissionalId(e.target.value)}
                    title="Profissional responsável (usado no cálculo de comissões)"
                    className="flex-[2_1_160px] min-w-0 border border-slate-400 rounded px-2 py-0.5 text-[13px] text-slate-900 focus:outline-none focus:border-marca-600"
                  >
                    <option value="">
                      Profissional: {profissionaisAtivos.find((p) => p.padrao)?.nome ?? 'padrão'} (padrão)
                    </option>
                    {profissionaisAtivos
                      .filter((p) => !p.padrao)
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          Profissional: {p.nome}
                        </option>
                      ))}
                  </select>
                )}

                <button
                  type="submit"
                  disabled={salvando}
                  className="flex-[2_1_170px] flex items-center justify-center gap-1.5 bg-marca-600 hover:bg-marca-700 text-white py-1 rounded text-[14px] baixa:text-[13px] font-bold transition disabled:opacity-50"
                >
                  <Plus size={17} />
                  {salvando
                    ? 'Salvando...'
                    : !bocaToda && dentesSelecionados.length > 1
                    ? `Lançar nas ${dentesSelecionados.length} regiões`
                    : 'Adicionar ao Tratamento'}
                </button>
              </div>
            </form>
          ) : (
            <div className="py-1.5 px-4 text-center border border-dashed border-slate-300 rounded text-[13px] text-slate-500">
              Selecione um dente ou face oclusal no mapa acima para lançar um procedimento.
            </div>
          )}
        </div>
  );
}
