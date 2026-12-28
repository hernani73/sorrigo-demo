'use client';

import { useEffect, useMemo, useState, useRef } from 'react';
import { supabase } from '@/lib/supabase';
import { clinicaAtualId } from '@/lib/clinica';
import { ExameIdoc } from '@/types/database';
import { Box, Camera, Crop, ExternalLink, Plus, ScanLine, Trash2, Eye, Upload, FileText } from 'lucide-react';
import { ImgPrivada, LinkPrivado } from '@/components/ArquivoPrivado';
import { useRecorteFoto } from '@/components/RecorteFoto';
import { comprimirExameImagem } from '@/lib/exameImagem';
import { ehArquivoModelo3D } from '@/lib/modelo3d';
import { dataBR } from '@/lib/formatar';
import { avisar, confirmar } from '@/lib/avisos';
import dynamic from 'next/dynamic';

const EstudioImagem = dynamic(() => import('@/components/imagens/EstudioImagem').then((m) => m.EstudioImagem));
const AdquirirImagem = dynamic(() => import('@/components/exames/AdquirirImagem').then((m) => m.AdquirirImagem));
const Visualizador3D = dynamic(() => import('@/components/exames/Visualizador3D').then((m) => m.Visualizador3D));

interface VisualizadorIdocProps {
  pacienteId: string;
  pacienteNome: string;
  exames: ExameIdoc[];
  onAtualizar: () => void;
  /** Foto tirada fora da aba (atalho do cabeçalho do paciente), para já entrar no formulário. */
  fotoRecebida?: File | null;
  onFotoRecebidaUsada?: () => void;
  /** Pedido para abrir a janela "Adquirir imagem" (atalho do cabeçalho do paciente). */
  abrirAdquirir?: boolean;
  onAdquirirAberto?: () => void;
}

const URL_IDOC = 'https://idoc.radiomemory.com.br/';

// Abre sempre na MESMA aba ("idoc"), reaproveitando o login já feito.
// Obs.: não usar "noopener" aqui, pois ele força abrir uma aba nova a cada clique.
function abrirIdoc(url: string = URL_IDOC) {
  window.open(url, 'idoc');
}

function ehPdf(url?: string | null) {
  return !!url && /\.pdf(\?|$)/i.test(url);
}

export function VisualizadorIdoc({
  pacienteId,
  pacienteNome,
  exames,
  onAtualizar,
  fotoRecebida,
  onFotoRecebidaUsada,
  abrirAdquirir,
  onAdquirirAberto,
}: VisualizadorIdocProps) {
  const [titulo, setTitulo] = useState('');
  const [tipo, setTipo] = useState<'PANORAMICA' | 'PERIAPICAL' | 'TOMOGRAFIA' | 'DOCUMENTACAO'>(
    'PANORAMICA'
  );
  const [dente, setDente] = useState('');
  const [urlIdoc, setUrlIdoc] = useState('');
  const [imagemUrl, setImagemUrl] = useState('');
  const [arquivoSelecionado, setArquivoSelecionado] = useState<File | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [copiadoAviso, setCopiadoAviso] = useState(false);
  const inputArquivoRef = useRef<HTMLInputElement | null>(null);
  const inputCameraRef = useRef<HTMLInputElement | null>(null);
  const tituloRef = useRef<HTMLInputElement | null>(null);
  // Imagem como veio da câmera/galeria, para poder refazer o recorte.
  const [imagemOriginal, setImagemOriginal] = useState<File | null>(null);
  const { recortar, modalRecorte } = useRecorteFoto();
  const [avisoRecorte, setAvisoRecorte] = useState<string | null>(null);

  // Janela "Adquirir imagem" (scanner, radiografia digital, câmera intraoral)
  const [adquirirAberto, setAdquirirAberto] = useState(false);
  useEffect(() => {
    if (!abrirAdquirir) return;
    onAdquirirAberto?.();
    void Promise.resolve().then(() => setAdquirirAberto(true));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reage só ao pedido de abrir vindo do cabeçalho
  }, [abrirAdquirir]);

  // Exame aberto no Estúdio de Imagem (modal em tela cheia)
  const [exameAberto, setExameAberto] = useState<ExameIdoc | null>(null);
  // Escaneamento oral (modelo 3D) aberto no visualizador 3D
  const [modeloAberto, setModeloAberto] = useState<ExameIdoc | null>(null);

  async function abrirPortalComNome() {
    try {
      await navigator.clipboard.writeText(pacienteNome);
      setCopiadoAviso(true);
      setTimeout(() => setCopiadoAviso(false), 5000);
    } catch {
      // Ignora caso o navegador bloqueie a área de transferência
    }
    abrirIdoc();
  }

  // Último arquivo preparado (já recortado/comprimido), para gravar sem esperar o estado.
  const arquivoPreparadoRef = useRef<File | null>(null);

  async function prepararArquivo(recebido: File, daCamera: boolean): Promise<boolean> {
    // PDF segue direto, sem compressão
    if (recebido.type === 'application/pdf') {
      setImagemOriginal(null);
      setAvisoRecorte(null);
      arquivoPreparadoRef.current = recebido;
      setArquivoSelecionado(recebido);
      return true;
    }

    // Sem recorte automático: o recorte é feito à mão, no botão "Recortar" da prévia.
    const file = recebido;
    setAvisoRecorte(null);

    try {
      const otimizado = await comprimirExameImagem(file);
      setImagemOriginal(recebido);
      arquivoPreparadoRef.current = otimizado;
      setArquivoSelecionado(otimizado);
    } catch {
      avisar.erro(
        'Não foi possível ler este arquivo como imagem. Use JPG, PNG ou WEBP (ou PDF). ' +
          'Arquivos ZIP, DICOM (.dcm) e TIF precisam ser convertidos antes.'
      );
      setArquivoSelecionado(null);
      return false;
    }

    if (daCamera) {
      // Foto pelo celular: já sugere uma descrição e leva o foco para ela.
      setTitulo((atual) => atual || `Foto do exame ${new Date().toLocaleDateString('pt-BR')}`);
      setTimeout(() => {
        tituloRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        tituloRef.current?.focus();
      }, 100);
    }
    return true;
  }

  async function handleSelecionarArquivo(e: React.ChangeEvent<HTMLInputElement>, daCamera = false) {
    const file = e.target.files?.item(0);
    if (!file) return;
    const ok = await prepararArquivo(file, daCamera);
    if (!ok || daCamera) e.target.value = '';
  }

  async function handleAdicionarExame(e: React.FormEvent) {
    e.preventDefault();
    await gravarExame(titulo, arquivoSelecionado);
  }

  async function gravarExame(
    tituloFinal: string,
    arquivoSelecionado: File | null,
    tipoFinal: typeof tipo = tipo
  ) {
    if (!tituloFinal.trim()) return;
    const titulo = tituloFinal;

    setSalvando(true);
    let urlFinalImagem = imagemUrl.trim() || null;

    if (arquivoSelecionado) {
      const arquivoPdf = arquivoSelecionado.type === 'application/pdf';
      const extensao = arquivoPdf ? 'pdf' : 'jpg';
      const clinicaId = await clinicaAtualId();
      if (!clinicaId) {
        avisar.erro('Clínica não encontrada. Recarregue a página.');
        setSalvando(false);
        return;
      }
      const nomeUnico = `${clinicaId}/${pacienteId}/${Date.now()}_${Math.random()
        .toString(36)
        .substring(7)}.${extensao}`;

      const { error: uploadError } = await supabase.storage
        .from('exames')
        .upload(nomeUnico, arquivoSelecionado, {
          contentType: arquivoPdf ? 'application/pdf' : 'image/jpeg',
          upsert: false,
        });

      if (uploadError) {
        avisar.erro('Erro ao enviar arquivo para a nuvem: ' + uploadError.message);
        setSalvando(false);
        return;
      }

      const { data: publicUrlData } = supabase.storage.from('exames').getPublicUrl(nomeUnico);

      urlFinalImagem = publicUrlData.publicUrl;
    }

    const { error } = await supabase.from('exames_idoc').insert([
      {
        paciente_id: pacienteId,
        titulo,
        tipo: tipoFinal,
        dente_relacionado: dente ? parseInt(dente) : null,
        url_idoc: urlIdoc.trim() || null,
        imagem_url: urlFinalImagem,
      },
    ]);

    setSalvando(false);

    if (error) {
      avisar.erro('Erro ao cadastrar exame: ' + error.message);
      return;
    }

    setTitulo('');
    setDente('');
    setUrlIdoc('');
    setImagemUrl('');
    setArquivoSelecionado(null);
    setImagemOriginal(null);
    setAvisoRecorte(null);
    if (inputArquivoRef.current) inputArquivoRef.current.value = '';
    if (inputCameraRef.current) inputCameraRef.current.value = '';
    avisar.sucesso('Exame adicionado ao prontuário.');
    onAtualizar();
  }

  // Foto tirada pelo celular: prepara (recorte/compressão) e grava direto no prontuário.
  async function fotografarDireto(foto: File) {
    arquivoPreparadoRef.current = null;
    const ok = await prepararArquivo(foto, true);
    if (!ok || !arquivoPreparadoRef.current) return;
    await gravarExame(
      `Fotografia ${new Date().toLocaleDateString('pt-BR')}`,
      arquivoPreparadoRef.current,
      'DOCUMENTACAO'
    );
  }

  // Foto tirada pelo atalho do cabeçalho do paciente.
  useEffect(() => {
    if (!fotoRecebida) return;
    onFotoRecebidaUsada?.();
    const foto = fotoRecebida;
    void Promise.resolve().then(() => fotografarDireto(foto));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reage só à foto nova vinda do cabeçalho
  }, [fotoRecebida]);

  async function excluirExame(id: string) {
    const confirmou = await confirmar(
      'Deseja remover este exame do prontuário? Ele sai da lista, mas fica registrado na aba Histórico.',
      { perigo: true }
    );
    if (!confirmou) return;

    const { error } = await supabase.from('exames_idoc').delete().eq('id', id);
    if (error) return avisar.erro('Não foi possível remover o exame: ' + error.message);
    if (exameAberto?.id === id) setExameAberto(null);
    onAtualizar();
  }

  return (
    <div className="space-y-6">
      {modalRecorte}
      {adquirirAberto && (
        <AdquirirImagem
          pacienteId={pacienteId}
          pacienteNome={pacienteNome}
          onFechar={() => setAdquirirAberto(false)}
          onConcluir={onAtualizar}
        />
      )}
      <div className="flex flex-col sm:flex-row gap-3">
      <label className="w-full sm:w-auto inline-flex items-center justify-center gap-2.5 bg-marca-600 hover:bg-marca-700 text-white text-base font-bold px-5 py-3 rounded-xl shadow-sm transition cursor-pointer">
        <Camera size={24} />
        Fotografia
        <span className="hidden sm:inline text-[13px] font-medium text-white/80">
          tire a foto pelo celular e ela é salva aqui
        </span>
        <input
          type="file"
          accept="image/*"
          capture="environment"
          onChange={(e) => {
            const arquivo = e.target.files?.item(0);
            e.target.value = '';
            if (arquivo) void fotografarDireto(arquivo);
          }}
          className="hidden"
        />
      </label>
      <button
        type="button"
        onClick={() => setAdquirirAberto(true)}
        className="w-full sm:w-auto inline-flex items-center justify-center gap-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-base font-bold px-5 py-3 rounded-xl shadow-sm transition"
      >
        <ScanLine size={24} />
        Adquirir imagem
        <span className="hidden sm:inline text-[13px] font-medium text-emerald-100">
          Scanner · Radiografia digital · Câmera intraoral
        </span>
      </button>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="bg-white p-5 rounded-xl border border-slate-200 h-fit">
          <h3 className="font-bold text-slate-800 mb-1">Adicionar Exame / iDoc</h3>
          <p className="text-xs text-slate-600 mb-4">
            Baixe o exame na iDoc e envie o arquivo aqui, ou tire uma foto pelo celular. Exames
            enviados como arquivo abrem direto no sistema, sem precisar de login na iDoc.
          </p>

          <form onSubmit={handleAdicionarExame} className="space-y-3.5">
            <div>
              <label htmlFor="visualizadoridoc-descricao-do-exame" className="block text-xs font-semibold text-slate-700 mb-1">
                Descrição do Exame *
              </label>
              <input id="visualizadoridoc-descricao-do-exame"
                ref={tituloRef}
                type="text"
                required
                value={titulo}
                onChange={(e) => setTitulo(e.target.value)}
                placeholder="Ex: Panorâmica Digital Inicial"
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-marca-500"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="visualizadoridoc-tipo" className="block text-xs font-semibold text-slate-700 mb-1">Tipo</label>
                <select id="visualizadoridoc-tipo"
                  value={tipo}
                  onChange={(e) =>
                    setTipo(
                      e.target.value as 'PANORAMICA' | 'PERIAPICAL' | 'TOMOGRAFIA' | 'DOCUMENTACAO'
                    )
                  }
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-marca-500"
                >
                  <option value="PANORAMICA">Panorâmica</option>
                  <option value="PERIAPICAL">Periapical</option>
                  <option value="TOMOGRAFIA">Tomografia</option>
                  <option value="DOCUMENTACAO">Documentação</option>
                </select>
              </div>

              <div>
                <label htmlFor="visualizadoridoc-dente-opcional" className="block text-xs font-semibold text-slate-700 mb-1">
                  Dente (Opcional)
                </label>
                <input id="visualizadoridoc-dente-opcional"
                  type="number"
                  min={11}
                  max={85}
                  value={dente}
                  onChange={(e) => setDente(e.target.value)}
                  placeholder="Ex: 16"
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-marca-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Foto da Câmera ou Arquivo (JPG, PNG, WEBP ou PDF)
              </label>
              {/* Câmera traseira do celular: fotografar a radiografia, o laudo ou a tela. */}
              <label className="flex items-center justify-center gap-2 bg-marca-600 hover:bg-marca-700 text-white rounded-lg py-2.5 mb-2 text-sm font-semibold cursor-pointer transition">
                <Camera size={22} />
                Tirar foto do exame
                <input
                  ref={inputCameraRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={(e) => handleSelecionarArquivo(e, true)}
                  className="hidden"
                />
              </label>
              <label className="flex flex-col items-center justify-center border-2 border-dashed border-slate-300 hover:border-marca-500 bg-slate-50 hover:bg-marca-50/40 rounded-lg p-3 cursor-pointer transition">
                <Upload size={24} className="text-marca-600 mb-1" />
                <span className="text-xs font-medium text-slate-700 text-center truncate max-w-full px-2">
                  {arquivoSelecionado
                    ? arquivoSelecionado.name
                    : 'Ou escolha um arquivo / foto da galeria'}
                </span>
                <input
                  ref={inputArquivoRef}
                  type="file"
                  accept="image/*,application/pdf"
                  onChange={(e) => handleSelecionarArquivo(e)}
                  className="hidden"
                />
              </label>
              {arquivoSelecionado && arquivoSelecionado.type !== 'application/pdf' && (
                <PreviaArquivo
                  arquivo={arquivoSelecionado}
                  aviso={avisoRecorte}
                  onRemover={() => {
                    setArquivoSelecionado(null);
                    setImagemOriginal(null);
                    setAvisoRecorte(null);
                    if (inputArquivoRef.current) inputArquivoRef.current.value = '';
                  }}
                  onRecortar={
                    imagemOriginal
                      ? async () => {
                          const recortado = await recortar(imagemOriginal, 'DOCUMENTO');
                          if (!recortado) return;
                          setAvisoRecorte(null);
                          try {
                            setArquivoSelecionado(await comprimirExameImagem(recortado));
                          } catch {
                            setArquivoSelecionado(recortado);
                          }
                        }
                      : undefined
                  }
                />
              )}
            </div>

            <div>
              <label htmlFor="visualizadoridoc-link-do-exame-no-portal-idoc-opcional" className="block text-xs font-semibold text-slate-700 mb-1">
                Link do Exame no Portal iDoc (Opcional)
              </label>
              <input id="visualizadoridoc-link-do-exame-no-portal-idoc-opcional"
                type="url"
                value={urlIdoc}
                onChange={(e) => setUrlIdoc(e.target.value)}
                placeholder="https://idoc.radiomemory.com.br/..."
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-marca-500"
              />
            </div>

            {!arquivoSelecionado && (
              <div>
                <label htmlFor="visualizadoridoc-ou-url-externa-da-imagem" className="block text-xs font-semibold text-slate-700 mb-1">
                  Ou URL Externa da Imagem
                </label>
                <input id="visualizadoridoc-ou-url-externa-da-imagem"
                  type="url"
                  value={imagemUrl}
                  onChange={(e) => setImagemUrl(e.target.value)}
                  placeholder="https://.../radiografia.jpg"
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-marca-500"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={salvando}
              className="w-full flex items-center justify-center gap-2 bg-marca-600 hover:bg-marca-700 text-white py-2.5 rounded-lg text-sm font-medium transition disabled:opacity-50"
            >
              <Plus size={22} />
              {salvando ? 'Enviando arquivo...' : 'Adicionar ao Prontuário'}
            </button>
          </form>
        </div>

        <div className="lg:col-span-2 bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="px-5 py-3.5 border-b bg-slate-50 flex flex-wrap items-center justify-between gap-2">
            <span className="font-bold text-sm text-slate-800">
              Exames e Documentações Vinculadas ({exames.length})
            </span>

            <div className="flex items-center gap-2">
              {copiadoAviso && (
                <span className="text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-md">
                  Nome copiado! Cole (Ctrl+V) na busca do iDoc
                </span>
              )}
              <button
                type="button"
                onClick={abrirPortalComNome}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-marca-600 hover:bg-marca-700 text-white rounded-lg text-xs font-semibold transition shadow-sm"
              >
                Buscar &quot;{pacienteNome.split(' ').at(0)}&quot; no iDoc <ExternalLink size={16} />
              </button>
            </div>
          </div>

          {exames.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-600">
              Nenhum exame ou link iDoc cadastrado para este paciente.
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              {exames.map((exame) => {
                const temArquivo = Boolean(exame.imagem_url);
                const arquivoPdf = ehPdf(exame.imagem_url);
                const modelo3d = ehArquivoModelo3D(exame.imagem_url);
                const semNada = !temArquivo && !exame.url_idoc;

                return (
                  <div
                    key={exame.id}
                    className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-slate-50"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {/* Miniatura do exame */}
                      {temArquivo &&
                        (modelo3d ? (
                          <button
                            type="button"
                            onClick={() => setModeloAberto(exame)}
                            title="Ver em 3D"
                            className="shrink-0 w-20 h-14 rounded bg-slate-900 border border-slate-300 flex items-center justify-center text-sky-300 hover:bg-slate-800 cursor-pointer"
                          >
                            <Box size={30} />
                          </button>
                        ) : arquivoPdf ? (
                          <LinkPrivado
                            href={exame.imagem_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            title="Abrir PDF"
                            className="shrink-0 w-20 h-14 rounded bg-slate-100 border border-slate-300 flex items-center justify-center text-slate-600 hover:bg-slate-200"
                          >
                            <FileText size={28} />
                          </LinkPrivado>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setExameAberto(exame)}
                            title="Abrir no Estúdio de Imagem"
                            className="shrink-0 w-20 h-14 rounded bg-black overflow-hidden border border-slate-300 cursor-pointer"
                          >
                            { }
                            <ImgPrivada
                              src={exame.imagem_url ?? ''}
                              alt={exame.titulo}
                              className="w-full h-full object-cover"
                            />
                          </button>
                        ))}

                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="px-2 py-0.5 bg-marca-100 text-marca-800 text-xs font-bold rounded">
                            {exame.tipo}
                          </span>
                          {exame.dente_relacionado && (
                            <span className="px-2 py-0.5 bg-slate-800 text-white text-xs font-bold rounded">
                              Dente {exame.dente_relacionado}
                            </span>
                          )}
                          <span className="text-xs font-medium text-slate-600">
                            {dataBR(exame.data_exame)}
                          </span>
                        </div>
                        <div className="font-semibold text-slate-800 text-sm mt-1">
                          {exame.titulo}
                        </div>
                        {semNada && (
                          <div className="text-xs text-amber-700 mt-0.5">
                            Sem arquivo nem link anexado. Exclua e cadastre novamente com o arquivo.
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {temArquivo && modelo3d && (
                        <>
                          <button
                            type="button"
                            onClick={() => setModeloAberto(exame)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-900 hover:bg-slate-700 text-white rounded-lg text-xs font-semibold transition cursor-pointer"
                          >
                            <Box size={18} />
                            Ver em 3D
                          </button>
                          <LinkPrivado
                            href={exame.imagem_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold transition"
                          >
                            Baixar
                          </LinkPrivado>
                        </>
                      )}

                      {temArquivo && !arquivoPdf && !modelo3d && (
                        <button
                          type="button"
                          onClick={() => setExameAberto(exame)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-900 hover:bg-slate-700 text-white rounded-lg text-xs font-semibold transition cursor-pointer"
                        >
                          <Eye size={18} />
                          Estúdio de Imagem
                        </button>
                      )}

                      {temArquivo && arquivoPdf && (
                        <LinkPrivado
                          href={exame.imagem_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-900 hover:bg-slate-700 text-white rounded-lg text-xs font-semibold transition"
                        >
                          <FileText size={18} />
                          Abrir PDF
                        </LinkPrivado>
                      )}

                      {exame.url_idoc && (
                        <button
                          type="button"
                          onClick={() => abrirIdoc(exame.url_idoc ?? URL_IDOC)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-marca-50 hover:bg-marca-100 text-marca-800 rounded-lg text-xs font-semibold transition cursor-pointer"
                        >
                          <ExternalLink size={18} />
                          Abrir iDoc
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => excluirExame(exame.id)}
                        title="Excluir exame"
                        className="p-1.5 text-slate-500 hover:text-red-600 rounded-lg cursor-pointer"
                      >
                        <Trash2 size={20} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {modeloAberto && modeloAberto.imagem_url && (
        <Visualizador3D
          arquivoUrl={modeloAberto.imagem_url}
          titulo={`${modeloAberto.titulo} — ${pacienteNome}`}
          onFechar={() => setModeloAberto(null)}
        />
      )}

      {/* Estúdio de Imagem em tela cheia (sempre visível, independente da rolagem) */}
      {exameAberto && exameAberto.imagem_url && !ehArquivoModelo3D(exameAberto.imagem_url) && (
        <EstudioImagem
          imagemUrl={exameAberto.imagem_url}
          titulo={`${exameAberto.titulo} — ${pacienteNome}`}
          pacienteId={pacienteId}
          imagensPaciente={exames}
          onSalvo={onAtualizar}
          onFechar={() => setExameAberto(null)}
        />
      )}
    </div>
  );
}

/** Miniatura da foto/arquivo escolhido, para conferir antes de enviar. */
function PreviaArquivo({
  arquivo,
  aviso,
  onRemover,
  onRecortar,
}: {
  arquivo: File;
  aviso?: string | null;
  onRemover: () => void;
  onRecortar?: () => void;
}) {
  const url = useMemo(() => URL.createObjectURL(arquivo), [arquivo]);
  useEffect(() => () => URL.revokeObjectURL(url), [url]);
  return (
    <div className="mt-2 relative rounded-lg overflow-hidden border border-slate-200 bg-slate-900">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={url} alt="Prévia do exame" className="w-full max-h-56 object-contain" />
      {aviso && (
        <div className="absolute bottom-0 inset-x-0 bg-black/60 text-white text-[13px] px-2 py-1">{aviso}</div>
      )}
      <div className="absolute top-1.5 right-1.5 flex gap-1.5">
        {onRecortar && (
          <button
            type="button"
            onClick={onRecortar}
            className="inline-flex items-center gap-1 bg-white/90 hover:bg-white text-marca-700 text-[13px] font-bold px-2 py-1 rounded"
          >
            <Crop size={15} /> Ajustar recorte
          </button>
        )}
        <button
          type="button"
          onClick={onRemover}
          className="bg-white/90 hover:bg-white text-red-600 text-[13px] font-bold px-2 py-1 rounded"
        >
          Descartar
        </button>
      </div>
    </div>
  );
}
