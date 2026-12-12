'use client';

import { useState, type FormEvent } from 'react';
import { supabase } from '@/lib/supabase';
import { ESPECIALIDADE_OUTROS, ehProcedimentoFixo } from '@/lib/procedimentos';
import { useCatalogoProcedimentos } from '@/lib/useCatalogoProcedimentos';
import { renomearProcedimento } from '@/lib/renomearProcedimento';
import { Search, Save, CheckCircle2, DollarSign, Plus, Trash2, X, Pencil, Check } from 'lucide-react';
import { avisar, confirmar } from '@/lib/avisos';
import { Carregando } from '@/components/ui/Carregando';

const NOVA_ESPECIALIDADE = '__nova__';

export default function TabelaPrecosPage() {
  const { catalogo, precos, carregando, recarregar } = useCatalogoProcedimentos();

  // Valores digitados e ainda não salvos (sobrepõem o preço do banco).
  const [edicoes, setEdicoes] = useState<Record<string, string>>({});
  const [busca, setBusca] = useState('');
  const [salvandoItem, setSalvandoItem] = useState<string | null>(null);
  const [salvoSucesso, setSalvoSucesso] = useState<string | null>(null);

  const [formAberto, setFormAberto] = useState(false);
  const [novoNome, setNovoNome] = useState('');
  const [novaEspecialidade, setNovaEspecialidade] = useState(ESPECIALIDADE_OUTROS);
  const [especialidadeDigitada, setEspecialidadeDigitada] = useState('');
  const [novoValor, setNovoValor] = useState('');
  const [salvandoNovo, setSalvandoNovo] = useState(false);
  const [erroNovo, setErroNovo] = useState<string | null>(null);

  // Renomear procedimento cadastrado pela clínica
  const [renomeando, setRenomeando] = useState<{ antigo: string; novo: string } | null>(null);
  const [salvandoNome, setSalvandoNome] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);

  const especialidades = Array.from(
    new Set([...catalogo.map((g) => g.especialidade), ESPECIALIDADE_OUTROS])
  );

  function valorExibido(proc: string) {
    if (edicoes[proc] !== undefined) return edicoes[proc];
    return precos[proc] !== undefined ? precos[proc].toFixed(2) : '';
  }

  async function salvarPreco(procedimento: string, especialidade: string) {
    const valorNumerico = parseFloat((valorExibido(procedimento) || '0').replace(',', '.')) || 0;

    setSalvandoItem(procedimento);
    const { error } = await supabase.from('procedimentos_valores').upsert({
      procedimento,
      especialidade,
      valor: valorNumerico,
      atualizado_em: new Date().toISOString(),
    });

    if (error) {
      setSalvandoItem(null);
      avisar.erro('Erro ao salvar preço: ' + error.message);
      return;
    }

    await recarregar();
    setSalvandoItem(null);
    setEdicoes((prev) => {
      const resto = { ...prev };
      delete resto[procedimento];
      return resto;
    });
    setSalvoSucesso(procedimento);
    setTimeout(() => setSalvoSucesso(null), 2000);
  }

  function fecharFormulario() {
    setFormAberto(false);
    setNovoNome('');
    setNovaEspecialidade(ESPECIALIDADE_OUTROS);
    setEspecialidadeDigitada('');
    setNovoValor('');
    setErroNovo(null);
  }

  async function adicionarProcedimento(e: FormEvent) {
    e.preventDefault();
    setErroNovo(null);

    const nome = novoNome.trim().replace(/\s+/g, ' ');
    const especialidade =
      novaEspecialidade === NOVA_ESPECIALIDADE
        ? especialidadeDigitada.trim().replace(/\s+/g, ' ')
        : novaEspecialidade;
    const valorNumerico = novoValor ? parseFloat(novoValor.replace(',', '.')) : 0;

    if (!nome) return setErroNovo('Informe o nome do procedimento.');
    if (!especialidade) return setErroNovo('Informe a especialidade.');
    if (Number.isNaN(valorNumerico) || valorNumerico < 0) return setErroNovo('Valor inválido.');

    const existente = catalogo
      .flatMap((g) => g.itens)
      .find((item) => item.toLowerCase() === nome.toLowerCase());
    if (existente) return setErroNovo(`"${existente}" já está na tabela.`);

    setSalvandoNovo(true);
    const { error } = await supabase.from('procedimentos_valores').insert({
      procedimento: nome,
      especialidade,
      valor: valorNumerico,
      atualizado_em: new Date().toISOString(),
    });
    if (error) {
      setSalvandoNovo(false);
      setErroNovo('Não foi possível cadastrar: ' + error.message);
      return;
    }

    await recarregar();
    setSalvandoNovo(false);
    fecharFormulario();
    setBusca('');
    setSalvoSucesso(nome);
    setTimeout(() => setSalvoSucesso(null), 2500);
  }

  async function salvarNovoNome() {
    if (!renomeando) return;
    const { antigo } = renomeando;
    const novo = renomeando.novo.trim().replace(/\s+/g, ' ');

    if (!novo) return avisar.info('Informe o novo nome.');
    if (novo === antigo) return setRenomeando(null);
    const existente = catalogo
      .flatMap((g) => g.itens)
      .find((item) => item !== antigo && item.toLowerCase() === novo.toLowerCase());
    if (existente) return avisar.info(`"${existente}" já está na tabela.`);

    setSalvandoNome(true);
    try {
      const atualizados = await renomearProcedimento(antigo, novo);
      await recarregar();
      setEdicoes((prev) => {
        const resto = { ...prev };
        if (resto[antigo] !== undefined) {
          resto[novo] = resto[antigo];
          delete resto[antigo];
        }
        return resto;
      });
      setRenomeando(null);
      setAviso(
        `"${antigo}" renomeado para "${novo}". ` +
          (atualizados > 0
            ? `${atualizados} procedimento(s) atualizado(s) nos prontuários.`
            : 'Nenhum prontuário usava esse procedimento.')
      );
      setTimeout(() => setAviso(null), 6000);
    } catch (e) {
      await recarregar();
      avisar.erro('Não foi possível renomear. ' + (e instanceof Error ? e.message : ''));
    } finally {
      setSalvandoNome(false);
    }
  }

  async function removerProcedimento(procedimento: string) {
    const confirmou = await confirmar(
      `Remover "${procedimento}" da tabela?\n\nOs procedimentos já lançados nos prontuários não são alterados.`,
      { perigo: true }
    );
    if (!confirmou) return;

    const { error } = await supabase
      .from('procedimentos_valores')
      .delete()
      .eq('procedimento', procedimento);
    if (error) {
      avisar.erro('Erro ao remover: ' + error.message);
      return;
    }
    await recarregar();
  }

  const campo =
    'w-full border border-slate-300 rounded-lg px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-marca-500';

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      {/* Cabeçalho */}
      <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-lg font-extrabold text-slate-800 flex items-center gap-2">
            <DollarSign className="text-marca-600" size={26} />
            Tabela de Preços de Procedimentos
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Defina o valor padrão de cada procedimento. O orçamento do paciente será preenchido automaticamente.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <div className="relative flex-1 sm:w-72">
            <Search size={19} className="absolute left-3 top-2.5 text-slate-400" />
            <input
              type="text"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Filtrar procedimento ou especialidade..."
              className="w-full border border-slate-300 rounded-lg pl-9 pr-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-marca-500"
            />
          </div>
          <button
            type="button"
            onClick={() => setFormAberto(true)}
            className="inline-flex items-center gap-1.5 bg-marca-600 hover:bg-marca-700 text-white text-xs font-bold px-3.5 py-2 rounded-lg shadow-xs transition"
          >
            <Plus size={18} /> Novo procedimento
          </button>
        </div>
      </div>

      {aviso && (
        <div className="bg-green-50 border border-green-200 text-green-800 text-xs font-medium rounded-xl px-4 py-3 flex items-center gap-2">
          <CheckCircle2 size={19} className="shrink-0" /> {aviso}
        </div>
      )}

      {/* Cadastro de procedimento novo */}
      {formAberto && (
        <form
          onSubmit={adicionarProcedimento}
          className="bg-white p-5 rounded-xl border-2 border-marca-500 shadow-xs space-y-3"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-800">Cadastrar procedimento</h2>
            <button
              type="button"
              onClick={fecharFormulario}
              className="p-1 text-slate-400 hover:text-slate-600 rounded"
              title="Fechar"
            >
              <X size={20} />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <div className="sm:col-span-6">
              <label htmlFor="tabelaprecos-nome-do-procedimento" className="block text-xs font-bold text-slate-700 mb-1">Nome do procedimento</label>
              <input id="tabelaprecos-nome-do-procedimento"
                type="text"
                autoFocus
                value={novoNome}
                onChange={(e) => setNovoNome(e.target.value)}
                placeholder="Ex.: Clareamento a laser"
                className={campo}
              />
            </div>
            <div className="sm:col-span-4">
              <label htmlFor="tabelaprecos-especialidade" className="block text-xs font-bold text-slate-700 mb-1">Especialidade</label>
              <select id="tabelaprecos-especialidade"
                value={novaEspecialidade}
                onChange={(e) => setNovaEspecialidade(e.target.value)}
                className={`${campo} bg-white`}
              >
                {especialidades.map((esp) => (
                  <option key={esp} value={esp}>
                    {esp}
                  </option>
                ))}
                <option value={NOVA_ESPECIALIDADE}>+ Nova especialidade...</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="tabelaprecos-valor-r" className="block text-xs font-bold text-slate-700 mb-1">Valor (R$)</label>
              <input id="tabelaprecos-valor-r"
                type="text"
                inputMode="decimal"
                value={novoValor}
                onChange={(e) => setNovoValor(e.target.value)}
                placeholder="0,00"
                className={`${campo} text-right`}
              />
            </div>
            {novaEspecialidade === NOVA_ESPECIALIDADE && (
              <div className="sm:col-span-6 sm:col-start-7">
                <label htmlFor="tabelaprecos-nome-da-nova-especialidade" className="block text-xs font-bold text-slate-700 mb-1">Nome da nova especialidade</label>
                <input id="tabelaprecos-nome-da-nova-especialidade"
                  type="text"
                  value={especialidadeDigitada}
                  onChange={(e) => setEspecialidadeDigitada(e.target.value)}
                  placeholder="Ex.: Odontologia do Sono"
                  className={campo}
                />
              </div>
            )}
          </div>

          {erroNovo && (
            <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded px-3 py-2">{erroNovo}</p>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={fecharFormulario}
              className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-lg"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={salvandoNovo}
              className="inline-flex items-center gap-1.5 bg-marca-600 hover:bg-marca-700 text-white px-4 py-2 rounded-lg text-xs font-bold transition disabled:opacity-50"
            >
              <Plus size={18} /> {salvandoNovo ? 'Cadastrando...' : 'Cadastrar'}
            </button>
          </div>
        </form>
      )}

      {carregando ? (
        <Carregando texto="Carregando tabela de preços..." className="bg-white p-10 rounded-xl border border-slate-200 text-center text-sm text-slate-400" />
      ) : (
        <div className="space-y-6">
          {catalogo.map((grupo) => {
            const itensFiltrados = grupo.itens.filter(
              (item) =>
                item.toLowerCase().includes(busca.toLowerCase()) ||
                grupo.especialidade.toLowerCase().includes(busca.toLowerCase())
            );

            if (itensFiltrados.length === 0) return null;

            return (
              <div
                key={grupo.especialidade}
                className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden"
              >
                <div className="bg-marca-700 text-white px-5 py-2.5 font-bold text-xs uppercase tracking-wider">
                  {grupo.especialidade}
                </div>

                <div className="divide-y divide-slate-200">
                  {itensFiltrados.map((proc) => {
                    const isSalvando = salvandoItem === proc;
                    const isSalvo = salvoSucesso === proc;
                    const personalizado = !ehProcedimentoFixo(proc);

                    return (
                      <div
                        key={proc}
                        className="px-5 py-3 flex flex-wrap sm:flex-nowrap items-center justify-between gap-4 hover:bg-slate-50"
                      >
                        {renomeando?.antigo === proc ? (
                          <div className="flex flex-1 items-center gap-2 min-w-0">
                            <input
                              type="text"
                              autoFocus
                              value={renomeando.novo}
                              onChange={(e) => setRenomeando({ antigo: proc, novo: e.target.value })}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') salvarNovoNome();
                                if (e.key === 'Escape') setRenomeando(null);
                              }}
                              className="flex-1 min-w-0 border border-marca-500 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-marca-500"
                            />
                            <button
                              type="button"
                              disabled={salvandoNome}
                              onClick={salvarNovoNome}
                              className="inline-flex items-center gap-1 bg-marca-600 hover:bg-marca-700 text-white px-3 py-1.5 rounded-lg text-xs font-bold disabled:opacity-50"
                            >
                              <Check size={18} /> {salvandoNome ? 'Renomeando...' : 'Salvar nome'}
                            </button>
                            <button
                              type="button"
                              disabled={salvandoNome}
                              onClick={() => setRenomeando(null)}
                              className="px-2.5 py-1.5 rounded-lg text-xs font-bold text-slate-600 hover:bg-slate-100"
                            >
                              Cancelar
                            </button>
                          </div>
                        ) : (
                          <span className="text-sm font-medium text-slate-800 flex items-center gap-2">
                            {proc}
                            {personalizado && (
                              <span className="text-[12px] font-bold uppercase tracking-wide bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded">
                                Cadastrado pela clínica
                              </span>
                            )}
                          </span>
                        )}

                        <div className="flex items-center gap-2 ml-auto">
                          <div className="relative w-32">
                            <span className="absolute left-2.5 top-2 text-xs font-bold text-slate-400">
                              R$
                            </span>
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              placeholder="0,00"
                              value={valorExibido(proc)}
                              onChange={(e) =>
                                setEdicoes((prev) => ({ ...prev, [proc]: e.target.value }))
                              }
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  salvarPreco(proc, grupo.especialidade);
                                }
                              }}
                              className="w-full border border-slate-300 rounded-lg pl-8 pr-2.5 py-1.5 text-sm font-semibold text-right text-slate-800 focus:outline-none focus:ring-2 focus:ring-marca-500"
                            />
                          </div>

                          <button
                            type="button"
                            disabled={isSalvando}
                            onClick={() => salvarPreco(proc, grupo.especialidade)}
                            className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                              isSalvo
                                ? 'bg-green-600 text-white'
                                : 'bg-marca-600 hover:bg-marca-700 text-white'
                            }`}
                          >
                            {isSalvo ? (
                              <>
                                <CheckCircle2 size={18} /> Salvo
                              </>
                            ) : (
                              <>
                                <Save size={18} /> {isSalvando ? '...' : 'Salvar'}
                              </>
                            )}
                          </button>

                          {personalizado ? (
                            <>
                            <button
                              type="button"
                              onClick={() => setRenomeando({ antigo: proc, novo: proc })}
                              title="Renomear procedimento (atualiza os prontuários)"
                              className="p-1.5 rounded-lg text-slate-400 hover:text-marca-700 hover:bg-marca-50 transition"
                            >
                              <Pencil size={19} />
                            </button>
                            <button
                              type="button"
                              onClick={() => removerProcedimento(proc)}
                              title="Remover procedimento da tabela"
                              className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition"
                            >
                              <Trash2 size={19} />
                            </button>
                            </>
                          ) : (
                            <span className="w-[62px]" aria-hidden />
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
