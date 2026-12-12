'use client';

import { useState } from 'react';
import Link from 'next/link';
import { supabase, buscarTodos } from '@/lib/supabase';
import {
  ArrowLeft,
  Upload,
  FileSpreadsheet,
  CheckCircle2,
  AlertTriangle,
  Users,
} from 'lucide-react';
import { avisar } from '@/lib/avisos';

interface PacienteExtraido {
  nome: string;
  telefone: string;
  codigoEasy?: string;
  selecionado: boolean;
  jaExiste: boolean;
}

export default function ImportarPacientesEasyDentalPage() {
  const [listaExtraida, setListaExtraida] = useState<PacienteExtraido[]>([]);
  const [nomeArquivo, setNomeArquivo] = useState('');
  const [processandoArquivo, setProcessandoArquivo] = useState(false);
  const [importando, setImportando] = useState(false);
  const [resultadoImportacao, setResultadoImportacao] = useState<string | null>(null);

  async function handleArquivoSelecionado(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    setNomeArquivo(file.name);
    setProcessandoArquivo(true);
    setResultadoImportacao(null);

    try {
      const buffer = await file.arrayBuffer();
      // Biblioteca de planilhas carregada só agora, ao abrir o arquivo (~150 KB a menos na tela).
      const XLSX = await import('xlsx');
      const workbook = XLSX.read(buffer, { type: 'array' });
      const primeiraAba = workbook.SheetNames[0];
      const sheet = workbook.Sheets[primeiraAba];
      const linhas = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '' });

      // Busca nomes já cadastrados no Supabase para evitar duplicidade
      const { data: existentes } = await buscarTodos<{ nome: string }>((de, ate) =>
        supabase.from('pacientes').select('nome').order('id').range(de, ate)
      );
      const nomesExistentesSet = new Set(
        (existentes || []).map((p: { nome: string }) => p.nome.trim().toLowerCase())
      );

      let colNome = 0;
      let colCodigo = 1;
      let colTelefone = 6;
      let encontrouCabecalho = false;

      const pacientesEncontrados: PacienteExtraido[] = [];
      const nomesNoArquivo = new Set<string>();

      for (const linha of linhas) {
        if (!Array.isArray(linha) || linha.every((cel) => !String(cel || '').trim())) {
          continue;
        }

        const celulasTexto = linha.map((c) => String(c || '').trim());

        // Localiza automaticamente as colunas do relatório do Easy Dental Cloud
        const idxNome = celulasTexto.findIndex((t) =>
          t.toLowerCase().includes('nome do paciente')
        );
        if (idxNome !== -1) {
          colNome = idxNome;
          const idxCod = celulasTexto.findIndex((t) => t.toLowerCase().includes('código'));
          const idxTel = celulasTexto.findIndex((t) => t.toLowerCase().includes('telefone'));
          if (idxCod !== -1) colCodigo = idxCod;
          if (idxTel !== -1) colTelefone = idxTel;
          encontrouCabecalho = true;
          continue;
        }

        if (!encontrouCabecalho) continue;

        const nomeBruto = celulasTexto[colNome] || '';
        const codigoBruto = celulasTexto[colCodigo] || '';
        const telefoneBruto = celulasTexto[colTelefone] || '';

        // Ignora rodapés de página, títulos repetidos e registros fictícios (ex: "aaa aaa")
        const nomeLower = nomeBruto.toLowerCase();
        if (
          !nomeBruto ||
          nomeLower.includes('pesquisa geral') ||
          nomeLower.includes('emissão:') ||
          nomeLower.includes('dr. hernani') ||
          nomeLower === 'aaa aaa' ||
          /^[a-z]\s+[a-z]+$/i.test(nomeBruto) === false && nomeBruto.length < 4
        ) {
          continue;
        }

        if (nomesNoArquivo.has(nomeLower)) continue;
        nomesNoArquivo.add(nomeLower);

        const jaExiste = nomesExistentesSet.has(nomeLower);

        pacientesEncontrados.push({
          nome: nomeBruto,
          telefone: telefoneBruto,
          codigoEasy: codigoBruto,
          selecionado: !jaExiste,
          jaExiste,
        });
      }

      setListaExtraida(pacientesEncontrados);
    } catch (err) {
      avisar.erro('Erro ao ler a planilha: ' + ((err instanceof Error && err.message) || 'Formato inválido'));
    } finally {
      setProcessandoArquivo(false);
    }
  }

  function toggleItem(index: number) {
    setListaExtraida((prev) =>
      prev.map((item, idx) =>
        idx === index ? { ...item, selecionado: !item.selecionado } : item
      )
    );
  }

  async function handleConfirmarImportacao() {
    const paraImportar = listaExtraida.filter((p) => p.selecionado);
    if (paraImportar.length === 0) return;

    setImportando(true);

    const payload = paraImportar.map((p) => ({
      nome: p.nome,
      telefone: p.telefone || null,
    }));

    // Insere em lotes de 100 registros para máxima estabilidade
    const tamanhoLote = 100;
    for (let i = 0; i < payload.length; i += tamanhoLote) {
      const lote = payload.slice(i, i + tamanhoLote);
      const { error } = await supabase.from('pacientes').insert(lote);
      if (error) {
        avisar.erro('Erro durante a importação: ' + error.message);
        setImportando(false);
        return;
      }
    }

    setImportando(false);
    setResultadoImportacao(
      `${paraImportar.length} paciente(s) importado(s) com sucesso para o SorriGo!`
    );
    setListaExtraida([]);
  }
  const totalSelecionados = listaExtraida.filter((p) => p.selecionado).length;
  const totalDuplicados = listaExtraida.filter((p) => p.jaExiste).length;

  return (
    <div className="max-w-5xl mx-auto p-6 space-y-6">
      <div>
        <Link
          href="/pacientes"
          className="inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-marca-600 mb-3"
        >
          <ArrowLeft size={20} /> Voltar para Pacientes
        </Link>

        <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-xs">
          <h1 className="text-xl font-extrabold text-slate-800 flex items-center gap-2">
            <FileSpreadsheet className="text-marca-600" size={28} />
            Importar Pacientes do Easy Dental Cloud
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Selecione o arquivo <strong>.xlsx</strong>, <strong>.xls</strong> ou{' '}
            <strong>.csv</strong> exportado da Pesquisa Geral de Pacientes. O sistema limpa os
            cabeçalhos e evita cadastros duplicados automaticamente.
          </p>

          <label className="mt-5 flex flex-col items-center justify-center border-2 border-dashed border-marca-300 bg-marca-50/40 hover:bg-marca-50 rounded-xl p-8 cursor-pointer transition">
            <Upload size={32} className="text-marca-600 mb-2" />
            <span className="text-sm font-bold text-slate-700">
              {nomeArquivo
                ? `Arquivo carregado: ${nomeArquivo}`
                : 'Clique para selecionar a planilha exportada do Easy Dental'}
            </span>
            <span className="text-xs text-slate-400 mt-1">
              Formatos aceitos: .xlsx, .xls, .csv
            </span>
            <input
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={handleArquivoSelecionado}
              className="hidden"
            />
          </label>
        </div>
      </div>

      {processandoArquivo && (
        <div className="bg-white p-8 rounded-xl border border-slate-200 text-center text-sm text-slate-500">
          Lendo planilha e verificando cadastros existentes...
        </div>
      )}

      {resultadoImportacao && (
        <div className="bg-emerald-50 border border-emerald-200 p-5 rounded-xl flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 text-emerald-800 font-bold text-sm">
            <CheckCircle2 size={26} className="text-emerald-600 shrink-0" />
            <span>{resultadoImportacao}</span>
          </div>
          <Link
            href="/pacientes"
            className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold px-4 py-2 rounded-lg transition"
          >
            Ver Lista de Pacientes
          </Link>
        </div>
      )}

      {listaExtraida.length > 0 && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-5 py-4 bg-slate-50 border-b flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-0.5">
              <div className="font-bold text-sm text-slate-800 flex items-center gap-2">
                <Users size={20} className="text-marca-600" />
                Pré-visualização ({listaExtraida.length} encontrados no arquivo)
              </div>
              {totalDuplicados > 0 && (
                <div className="text-xs text-amber-700 flex items-center gap-1">
                  <AlertTriangle size={16} />
                  {totalDuplicados} paciente(s) já cadastrado(s) foram desmarcados
                  automaticamente.
                </div>
              )}
            </div>

            <button
              type="button"
              disabled={importando || totalSelecionados === 0}
              onClick={handleConfirmarImportacao}
              className="bg-marca-600 hover:bg-marca-700 text-white text-xs font-bold px-5 py-2.5 rounded-lg shadow-xs transition disabled:opacity-50"
            >
              {importando
                ? 'Importando pacientes...'
                : `Importar ${totalSelecionados} Paciente(s) Selecionado(s)`}
            </button>
          </div>

          <div className="max-h-[460px] overflow-y-auto divide-y divide-slate-200">
            {listaExtraida.map((pac, idx) => (
              <label
                key={idx}
                className={`px-5 py-3 flex items-center justify-between gap-4 cursor-pointer hover:bg-slate-50 ${
                  pac.jaExiste ? 'bg-amber-50/40' : ''
                }`}
              >
                <div className="flex items-center gap-3">
                  <input
                    type="checkbox"
                    checked={pac.selecionado}
                    onChange={() => toggleItem(idx)}
                    className="rounded border-slate-300 text-marca-600 focus:ring-marca-500"
                  />
                  <div>
                    <div className="text-sm font-bold text-slate-800">{pac.nome}</div>
                    <div className="text-xs text-slate-500">
                      Tel: {pac.telefone || 'Não informado'}
                      {pac.codigoEasy ? ` • Cód. EasyDental: ${pac.codigoEasy}` : ''}
                    </div>
                  </div>
                </div>

                {pac.jaExiste && (
                  <span className="text-[13px] font-bold bg-amber-100 text-amber-800 px-2.5 py-0.5 rounded-full">
                    Já cadastrado
                  </span>
                )}
              </label>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
