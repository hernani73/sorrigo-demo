'use client';

import { useState } from 'react';
import Link from 'next/link';
import { supabase, buscarTodos } from '@/lib/supabase';
import { formatarDataISO } from '@/lib/agenda';
import {
  ArrowLeft,
  Upload,
  DollarSign,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import { avisar } from '@/lib/avisos';
import { moeda } from '@/lib/formatar';

interface PagamentoImportado {
  paciente_id: string | null;
  paciente_nome: string;
  data_pagamento: string;
  valor: number;
  forma_pagamento: string;
  observacao: string;
  selecionado: boolean;
}

function normalizarDataBRparaISO(dataRaw: unknown, SSF: typeof import('xlsx').SSF): string {
  if (!dataRaw) return formatarDataISO(new Date());

  if (typeof dataRaw === 'number') {
    const dataExcel = SSF.parse_date_code(dataRaw);
    if (dataExcel) {
      const ano = dataExcel.y;
      const mes = String(dataExcel.m).padStart(2, '0');
      const dia = String(dataExcel.d).padStart(2, '0');
      return `${ano}-${mes}-${dia}`;
    }
  }

  const texto = String(dataRaw).trim();
  const matchBR = texto.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (matchBR) {
    return `${matchBR[3]}-${matchBR[2]}-${matchBR[1]}`;
  }

  const matchISO = texto.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (matchISO) {
    return `${matchISO[1]}-${matchISO[2]}-${matchISO[3]}`;
  }

  return formatarDataISO(new Date());
}

function normalizarValorMonetario(valorRaw: unknown): number {
  if (typeof valorRaw === 'number') return Math.abs(valorRaw);
  const texto = String(valorRaw || '')
    .replace(/R\$/gi, '')
    .replace(/\s+/g, '')
    .trim();

  if (!texto) return 0;

  if (texto.includes(',') && texto.includes('.')) {
    return Math.abs(parseFloat(texto.replace(/\./g, '').replace(',', '.'))) || 0;
  }
  if (texto.includes(',')) {
    return Math.abs(parseFloat(texto.replace(',', '.'))) || 0;
  }
  return Math.abs(parseFloat(texto)) || 0;
}

export default function ImportarFinanceiroPage() {
  const [itens, setItens] = useState<PagamentoImportado[]>([]);
  const [nomeArquivo, setNomeArquivo] = useState('');
  const [processando, setProcessando] = useState(false);
  const [importando, setImportando] = useState(false);
  const [sucessoMsg, setSucessoMsg] = useState<string | null>(null);
  async function handleLerArquivo(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    setNomeArquivo(file.name);
    setProcessando(true);
    setSucessoMsg(null);

    try {
      const buffer = await file.arrayBuffer();
      // Biblioteca de planilhas carregada só agora, ao abrir o arquivo (~150 KB a menos na tela).
      const XLSX = await import('xlsx');
      const workbook = XLSX.read(buffer, { type: 'array' });
      const sheet = workbook.Sheets[workbook.SheetNames[0]];
      const linhas = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '' });

      const { data: pacientesDB } = await buscarTodos<{ id: string; nome: string }>((de, ate) =>
        supabase.from('pacientes').select('id, nome').order('id').range(de, ate)
      );
      const mapaPacientes = new Map<string, string>();
      (pacientesDB || []).forEach((p: { id: string; nome: string }) => {
        mapaPacientes.set(p.nome.trim().toLowerCase(), p.id);
      });

      let colData = -1;
      let colPaciente = -1;
      let colValor = -1;
      let colForma = -1;
      let colObs = -1;
      let encontrouCabecalho = false;

      const extraidos: PagamentoImportado[] = [];

      for (const linha of linhas) {
        if (!Array.isArray(linha) || linha.every((c) => !String(c || '').trim())) {
          continue;
        }

        const textos = linha.map((c) => String(c || '').trim());
        const textosLower = textos.map((t) => t.toLowerCase());

        const idxPac = textosLower.findIndex(
          (t) => t.includes('paciente') || t.includes('cliente') || t.includes('sacado')
        );
        const idxVal = textosLower.findIndex(
          (t) =>
            t.includes('valor') ||
            t.includes('recebido') ||
            t.includes('pago') ||
            t.includes('líquido')
        );

        if (idxPac !== -1 && idxVal !== -1) {
          colPaciente = idxPac;
          colValor = idxVal;

          colData = textosLower.findIndex(
            (t) =>
              t.includes('data') ||
              t.includes('pagamento') ||
              t.includes('recebimento') ||
              t.includes('baixa') ||
              t.includes('vencimento')
          );
          colForma = textosLower.findIndex(
            (t) =>
              t.includes('forma') ||
              t.includes('espécie') ||
              t.includes('meio') ||
              t.includes('tipo')
          );
          colObs = textosLower.findIndex(
            (t) =>
              t.includes('descrição') ||
              t.includes('histórico') ||
              t.includes('observa') ||
              t.includes('procedimento')
          );

          encontrouCabecalho = true;
          continue;
        }

        if (!encontrouCabecalho) continue;

        const nomePac = textos[colPaciente] || '';
        const valorNum = normalizarValorMonetario(linha[colValor]);

        if (
          !nomePac ||
          valorNum <= 0 ||
          nomePac.toLowerCase() === 'aaa aaa' ||
          nomePac.toLowerCase().includes('total')
        ) {
          continue;
        }

        const pacienteId = mapaPacientes.get(nomePac.toLowerCase()) || null;
        const dataISO =
          colData !== -1 ? normalizarDataBRparaISO(linha[colData], XLSX.SSF) : normalizarDataBRparaISO('', XLSX.SSF);
        const forma =
          colForma !== -1 && textos[colForma] ? textos[colForma] : 'Importado EasyDental';
        const obs =
          colObs !== -1 && textos[colObs] ? textos[colObs] : 'Importado do Easy Dental Cloud';

        extraidos.push({
          paciente_id: pacienteId,
          paciente_nome: nomePac,
          data_pagamento: dataISO,
          valor: valorNum,
          forma_pagamento: forma,
          observacao: obs,
          selecionado: pacienteId !== null,
        });
      }

      setItens(extraidos);
    } catch (err) {
      avisar.erro('Erro ao ler planilha financeira: ' + ((err instanceof Error && err.message) || 'Formato inválido'));
    } finally {
      setProcessando(false);
    }
  }

  async function handleConfirmarImportacao() {
    const validos = itens.filter((i) => i.selecionado && i.paciente_id);
    if (validos.length === 0) return;

    setImportando(true);

    const payload = validos.map((i) => ({
      paciente_id: i.paciente_id,
      data_pagamento: i.data_pagamento,
      valor: i.valor,
      forma_pagamento: i.forma_pagamento,
      parcelas: 1,
      observacao: i.observacao,
    }));

    const tamanhoLote = 100;
    for (let i = 0; i < payload.length; i += tamanhoLote) {
      const lote = payload.slice(i, i + tamanhoLote);
      const { error } = await supabase.from('paciente_pagamentos').insert(lote);
      if (error) {
        avisar.erro('Erro ao importar pagamentos: ' + error.message);
        setImportando(false);
        return;
      }
    }

    setImportando(false);
    setSucessoMsg(
      `${validos.length} recebimento(s) importado(s) com sucesso para o financeiro dos pacientes!`
    );
    setItens([]);
  }
  const totalValidos = itens.filter((i) => i.selecionado && i.paciente_id).length;
  const totalSemPaciente = itens.filter((i) => !i.paciente_id).length;
  const somaTotal = itens
    .filter((i) => i.selecionado && i.paciente_id)
    .reduce((acc, cur) => acc + cur.valor, 0);

  return (
    <div className="max-w-6xl mx-auto p-6 space-y-6">
      <div>
        <Link
          href="/financeiro"
          className="inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-marca-600 mb-3"
        >
          <ArrowLeft size={20} /> Voltar para Financeiro
        </Link>

        <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-xs">
          <h1 className="text-xl font-extrabold text-slate-800 flex items-center gap-2">
            <DollarSign className="text-marca-600" size={28} />
            Importar Financeiro & Recebimentos (Easy Dental Cloud)
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Suba o relatório financeiro exportado do Easy Dental (<strong>.xlsx</strong>,{' '}
            <strong>.xls</strong> ou <strong>.csv</strong>). Cada pagamento será vinculado
            automaticamente à ficha do paciente correspondente.
          </p>

          <label className="mt-5 flex flex-col items-center justify-center border-2 border-dashed border-marca-300 bg-marca-50/40 hover:bg-marca-50 rounded-xl p-8 cursor-pointer transition">
            <Upload size={32} className="text-marca-600 mb-2" />
            <span className="text-sm font-bold text-slate-700">
              {nomeArquivo
                ? `Arquivo selecionado: ${nomeArquivo}`
                : 'Clique para selecionar a planilha financeira do Easy Dental'}
            </span>
            <span className="text-xs text-slate-400 mt-1">
              Formatos aceitos: .xlsx, .xls, .csv
            </span>
            <input
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={handleLerArquivo}
              className="hidden"
            />
          </label>
        </div>
      </div>

      {processando && (
        <div className="bg-white p-8 rounded-xl border border-slate-200 text-center text-sm text-slate-500">
          Lendo lançamentos financeiros e vinculando aos pacientes...
        </div>
      )}

      {sucessoMsg && (
        <div className="bg-emerald-50 border border-emerald-200 p-5 rounded-xl flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 text-emerald-800 font-bold text-sm">
            <CheckCircle2 size={26} className="text-emerald-600 shrink-0" />
            <span>{sucessoMsg}</span>
          </div>
          <Link
            href="/financeiro"
            className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold px-4 py-2 rounded-lg transition"
          >
            Ir para Financeiro
          </Link>
        </div>
      )}

      {itens.length > 0 && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-5 py-4 bg-slate-50 border-b flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="font-bold text-sm text-slate-800">
                {totalValidos} lançamento(s) pronto(s) — Soma: {moeda(somaTotal)}
              </div>
              {totalSemPaciente > 0 && (
                <div className="text-xs text-amber-700 flex items-center gap-1.5">
                  <AlertTriangle size={18} />
                  {totalSemPaciente} lançamento(s) ignorado(s) por não encontrar o paciente
                  cadastrado no SorriGo.
                </div>
              )}
            </div>

            <button
              type="button"
              disabled={importando || totalValidos === 0}
              onClick={handleConfirmarImportacao}
              className="bg-marca-600 hover:bg-marca-700 text-white text-xs font-bold px-5 py-2.5 rounded-lg shadow-xs transition disabled:opacity-50"
            >
              {importando
                ? 'Importando pagamentos...'
                : `Importar ${totalValidos} Pagamento(s)`}
            </button>
          </div>

          <div className="max-h-[480px] overflow-y-auto divide-y divide-slate-200">
            {itens.map((item, idx) => (
              <div
                key={idx}
                className={`px-5 py-3 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 text-xs ${
                  !item.paciente_id ? 'bg-amber-50/50 opacity-70' : 'hover:bg-slate-50'
                }`}
              >
                <div>
                  <div className="font-bold text-slate-800 text-sm">{item.paciente_nome}</div>
                  <div className="text-slate-600 mt-0.5">
                    Data:{' '}
                    {new Date(item.data_pagamento + 'T12:00:00').toLocaleDateString('pt-BR')} •{' '}
                    <span className="font-semibold text-marca-700">{item.forma_pagamento}</span>
                    {item.observacao ? ` — ${item.observacao}` : ''}
                  </div>
                </div>

                <div className="flex items-center gap-3 ml-auto">
                  <span className="font-extrabold text-emerald-700 text-sm">
                    {moeda(item.valor)}
                  </span>
                  {!item.paciente_id && (
                    <span className="px-2.5 py-0.5 rounded-full font-bold bg-amber-100 text-amber-800">
                      Paciente não encontrado
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
