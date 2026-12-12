'use client';

import { useState } from 'react';
import Link from 'next/link';
import { supabase, buscarTodos } from '@/lib/supabase';
import {
  ArrowLeft,
  Upload,
  Stethoscope,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import { avisar } from '@/lib/avisos';

interface RegistroImportado {
  paciente_id: string | null;
  paciente_nome: string;
  numero_dente: number;
  face: string;
  procedimento: string;
  status: 'PLANEJADO' | 'REALIZADO';
  data_marcacao: string;
  selecionado: boolean;
}

function traduzirFacesEasyDental(siglaFace: string): string {
  const limpo = siglaFace.trim().toUpperCase();
  if (!limpo) return 'Dente Inteiro';

  const mapa: Record<string, string> = {
    O: 'Oclusal',
    I: 'Oclusal',
    V: 'Vestibular',
    L: 'Lingual',
    P: 'Lingual',
    M: 'Mesial',
    D: 'Distal',
  };

  const facesTraduzidas: string[] = [];
  for (const letra of limpo) {
    const nomeFace = mapa[letra];
    if (nomeFace && !facesTraduzidas.includes(nomeFace)) {
      facesTraduzidas.push(nomeFace);
    }
  }

  return facesTraduzidas.length > 0 ? facesTraduzidas.join(', ') : 'Dente Inteiro';
}

function interpretarRegiao(regiaoRaw: string): { dente: number; complemento: string } {
  const limpo = regiaoRaw.trim().toLowerCase();

  if (!limpo) {
    return { dente: 11, complemento: '' };
  }

  if (limpo === 'as') {
    return { dente: 11, complemento: ' [Arcada Superior]' };
  }

  if (limpo === 'ai') {
    return { dente: 41, complemento: ' [Arcada Inferior]' };
  }

  if (limpo.includes('-')) {
    const primeiro = parseInt(limpo.split('-')[0], 10);
    return {
      dente: !isNaN(primeiro) && primeiro >= 11 && primeiro <= 85 ? primeiro : 11,
      complemento: ` [Região ${regiaoRaw.trim()}]`,
    };
  }

  const num = parseInt(limpo, 10);
  if (!isNaN(num) && num >= 11 && num <= 85) {
    return { dente: num, complemento: '' };
  }

  return { dente: 11, complemento: ` [Região ${regiaoRaw.trim()}]` };
}

export default function ImportarProntuariosPage() {
  const [registros, setRegistros] = useState<RegistroImportado[]>([]);
  const [nomeArquivo, setNomeArquivo] = useState('');
  const [processando, setProcessando] = useState(false);
  const [importando, setImportando] = useState(false);
  const [mensagemSucesso, setMensagemSucesso] = useState<string | null>(null);
  async function handleLerPlanilha(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    setNomeArquivo(file.name);
    setProcessando(true);
    setMensagemSucesso(null);

    try {
      const buffer = await file.arrayBuffer();
      // Biblioteca de planilhas carregada só agora, ao abrir o arquivo (~150 KB a menos na tela).
      const XLSX = await import('xlsx');
      const workbook = XLSX.read(buffer, { type: 'array' });
      const sheet = workbook.Sheets[workbook.SheetNames[0]];
      const linhas = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '' });

      // Carrega todos os pacientes já cadastrados no SorriGo para vincular pelo nome
      const { data: pacientesDB } = await buscarTodos<{ id: string; nome: string }>((de, ate) =>
        supabase.from('pacientes').select('id, nome').order('id').range(de, ate)
      );
      const mapaPacientes = new Map<string, string>();
      (pacientesDB || []).forEach((p: { id: string; nome: string }) => {
        mapaPacientes.set(p.nome.trim().toLowerCase(), p.id);
      });

      let colFinalizacao = 0;
      let colMarcacao = 1;
      let colProcedimento = 4;
      let colRegiao = 5;
      let colFaces = 6;
      let colPaciente = 7;
      let cabecalhoEncontrado = false;

      const extraidos: RegistroImportado[] = [];

      for (const linha of linhas) {
        if (!Array.isArray(linha) || linha.every((c) => !String(c || '').trim())) {
          continue;
        }

        const textos = linha.map((c) => String(c || '').trim());

        const idxProc = textos.findIndex((t) =>
          t.toLowerCase().includes('nome do procedimento')
        );
        const idxPac = textos.findIndex((t) =>
          t.toLowerCase().includes('nome do paciente')
        );

        if (idxProc !== -1 && idxPac !== -1) {
          colProcedimento = idxProc;
          colPaciente = idxPac;

          const idxFin = textos.findIndex((t) => t.toLowerCase().includes('finalização'));
          const idxMarc = textos.findIndex((t) => t.toLowerCase().includes('marcação'));
          const idxReg = textos.findIndex((t) => t.toLowerCase().includes('região'));
          const idxFace = textos.findIndex((t) => t.toLowerCase().includes('face'));

          if (idxFin !== -1) colFinalizacao = idxFin;
          if (idxMarc !== -1) colMarcacao = idxMarc;
          if (idxReg !== -1) colRegiao = idxReg;
          if (idxFace !== -1) colFaces = idxFace;

          cabecalhoEncontrado = true;
          continue;
        }

        if (!cabecalhoEncontrado) continue;

        const procBruto = textos[colProcedimento] || '';
        const pacBruto = textos[colPaciente] || '';

        if (
          !procBruto ||
          !pacBruto ||
          pacBruto.toLowerCase() === 'aaa aaa' ||
          procBruto.toLowerCase().includes('pesquisar procedimentos')
        ) {
          continue;
        }

        const finalizacao = textos[colFinalizacao] || '';
        const marcacao = textos[colMarcacao] || '';
        const regiao = textos[colRegiao] || '';
        const faceSigla = textos[colFaces] || '';

        const pacienteId = mapaPacientes.get(pacBruto.toLowerCase()) || null;
        const { dente, complemento } = interpretarRegiao(regiao);
        const faceTraduzida = traduzirFacesEasyDental(faceSigla);
        const dataNota = marcacao ? ` (${marcacao})` : '';

        extraidos.push({
          paciente_id: pacienteId,
          paciente_nome: pacBruto,
          numero_dente: dente,
          face: faceTraduzida,
          procedimento: `${procBruto}${complemento}${dataNota}`,
          status: finalizacao ? 'REALIZADO' : 'PLANEJADO',
          data_marcacao: marcacao,
          selecionado: pacienteId !== null,
        });
      }

      setRegistros(extraidos);
    } catch (err) {
      avisar.erro('Erro ao ler arquivo: ' + ((err instanceof Error && err.message) || 'Formato inválido'));
    } finally {
      setProcessando(false);
    }
  }

  async function handleConfirmarImportacao() {
    const validos = registros.filter((r) => r.selecionado && r.paciente_id);
    if (validos.length === 0) return;

    setImportando(true);

    const payload = validos.map((r) => ({
      paciente_id: r.paciente_id,
      numero_dente: r.numero_dente,
      face: r.face,
      procedimento: r.procedimento,
      status: r.status,
      valor: 0,
    }));

    const tamanhoLote = 100;
    for (let i = 0; i < payload.length; i += tamanhoLote) {
      const lote = payload.slice(i, i + tamanhoLote);
      const { error } = await supabase.from('odontograma_registros').insert(lote);
      if (error) {
        avisar.erro('Erro ao salvar prontuários: ' + error.message);
        setImportando(false);
        return;
      }
    }

    setImportando(false);
    setMensagemSucesso(
      `${validos.length} registro(s) clínico(s) importado(s) para os odontogramas dos pacientes!`
    );
    setRegistros([]);
  }
  const totalProntos = registros.filter((r) => r.selecionado && r.paciente_id).length;
  const totalSemCadastro = registros.filter((r) => !r.paciente_id).length;

  return (
    <div className="max-w-6xl mx-auto p-6 space-y-6">
      <div>
        <Link
          href="/pacientes"
          className="inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-marca-600 mb-3"
        >
          <ArrowLeft size={20} /> Voltar para Pacientes
        </Link>

        <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-xs">
          <h1 className="text-xl font-extrabold text-slate-800 flex items-center gap-2">
            <Stethoscope className="text-marca-600" size={28} />
            Importar Prontuários & Procedimentos (Easy Dental Cloud)
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Suba a planilha exportada do relatório <strong>Pesquisar procedimentos</strong>. O
            sistema vincula cada item ao paciente cadastrado e preenche automaticamente os dentes e
            faces no Odontograma.
          </p>

          <label className="mt-5 flex flex-col items-center justify-center border-2 border-dashed border-marca-300 bg-marca-50/40 hover:bg-marca-50 rounded-xl p-8 cursor-pointer transition">
            <Upload size={32} className="text-marca-600 mb-2" />
            <span className="text-sm font-bold text-slate-700">
              {nomeArquivo
                ? `Arquivo selecionado: ${nomeArquivo}`
                : 'Clique para selecionar a planilha "Pesquisar procedimentos" (.xlsx / .xls / .csv)'}
            </span>
            <span className="text-xs text-slate-400 mt-1">
              Importante: importe primeiro a lista de pacientes em /pacientes/importar
            </span>
            <input
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={handleLerPlanilha}
              className="hidden"
            />
          </label>
        </div>
      </div>

      {processando && (
        <div className="bg-white p-8 rounded-xl border border-slate-200 text-center text-sm text-slate-500">
          Processando procedimentos e vinculando aos prontuários...
        </div>
      )}

      {mensagemSucesso && (
        <div className="bg-emerald-50 border border-emerald-200 p-5 rounded-xl flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 text-emerald-800 font-bold text-sm">
            <CheckCircle2 size={26} className="text-emerald-600 shrink-0" />
            <span>{mensagemSucesso}</span>
          </div>
          <Link
            href="/pacientes"
            className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold px-4 py-2 rounded-lg transition"
          >
            Abrir Pacientes
          </Link>
        </div>
      )}

      {registros.length > 0 && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-5 py-4 bg-slate-50 border-b flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="font-bold text-sm text-slate-800">
                {registros.length} procedimento(s) lido(s) da planilha
              </div>
              {totalSemCadastro > 0 && (
                <div className="text-xs text-amber-700 flex items-center gap-1.5">
                  <AlertTriangle size={18} />
                  {totalSemCadastro} item(ns) ignorado(s) pois o nome do paciente ainda não está
                  cadastrado no SorriGo.
                </div>
              )}
            </div>

            <button
              type="button"
              disabled={importando || totalProntos === 0}
              onClick={handleConfirmarImportacao}
              className="bg-marca-600 hover:bg-marca-700 text-white text-xs font-bold px-5 py-2.5 rounded-lg shadow-xs transition disabled:opacity-50"
            >
              {importando
                ? 'Gravando nos prontuários...'
                : `Importar ${totalProntos} Procedimento(s) para os Odontogramas`}
            </button>
          </div>

          <div className="max-h-[480px] overflow-y-auto divide-y divide-slate-200">
            {registros.map((item, idx) => (
              <div
                key={idx}
                className={`px-5 py-3 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 text-xs ${
                  !item.paciente_id ? 'bg-amber-50/50 opacity-70' : 'hover:bg-slate-50'
                }`}
              >
                <div>
                  <div className="font-bold text-slate-800 text-sm">{item.paciente_nome}</div>
                  <div className="text-slate-600 mt-0.5">
                    <span className="font-semibold text-slate-800">
                      Dente {item.numero_dente}
                    </span>{' '}
                    ({item.face}) — {item.procedimento}
                  </div>
                </div>

                <div className="flex items-center gap-2 ml-auto">
                  {item.paciente_id ? (
                    <span
                      className={`px-2.5 py-0.5 rounded-full font-bold ${
                        item.status === 'REALIZADO'
                          ? 'bg-red-100 text-red-700'
                          : 'bg-blue-100 text-blue-700'
                      }`}
                    >
                      {item.status === 'REALIZADO' ? 'Realizado' : 'A Realizar'}
                    </span>
                  ) : (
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
