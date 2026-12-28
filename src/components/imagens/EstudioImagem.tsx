'use client';

import { useCallback, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Columns2, Eye, Link2, PenTool, X, Maximize2 } from 'lucide-react';
import { LinkPrivado } from '@/components/ArquivoPrivado';
import { ehArquivoModelo3D } from '@/lib/modelo3d';
import { VisorImagem, VISTA_INICIAL, type Vista } from './VisorImagem';
import { EditorImagem } from './EditorImagem';
import { dataBR } from '@/lib/formatar';
import { confirmar } from '@/lib/avisos';
import { Modal } from '@/components/ui/Modal';

/** Uma imagem do paciente que pode entrar na comparação. */
export interface ImagemDoPaciente {
  id: string;
  titulo: string;
  tipo?: string;
  data_exame?: string;
  imagem_url?: string | null;
}

interface EstudioImagemProps {
  imagemUrl: string;
  titulo?: string;
  /** Necessário para salvar a imagem editada no prontuário. */
  pacienteId?: string;
  /** Demais imagens do paciente, para comparar antes/depois. */
  imagensPaciente?: ImagemDoPaciente[];
  /** Chamado depois de salvar uma imagem nova (para recarregar a lista). */
  onSalvo?: () => void;
  onFechar: () => void;
}

type Modo = 'ver' | 'comparar' | 'editar';

function ehImagem(url?: string | null) {
  return !!url && !/\.pdf(\?|$)/i.test(url) && !ehArquivoModelo3D(url);
}

function rotuloImagem(i: ImagemDoPaciente) {
  const data = dataBR(i.data_exame);
  return [i.titulo, i.tipo, data].filter(Boolean).join(' • ');
}

/**
 * Estúdio de Imagem (antigo Negatoscópio): visualizar com zoom e ajustes, comparar
 * antes e depois lado a lado em tamanho grande, e editar para simular tratamentos e planejar.
 */
export function EstudioImagem({ imagemUrl, titulo, pacienteId, imagensPaciente = [], onSalvo, onFechar }: EstudioImagemProps) {
  const [modo, setModo] = useState<Modo>('ver');
  const [vista, setVista] = useState<Vista>(VISTA_INICIAL);
  const [sujo, setSujo] = useState(false);

  // Comparar: "antes" começa na imagem aberta; "depois" na primeira outra imagem do paciente.
  const candidatas = useMemo(() => imagensPaciente.filter((i) => ehImagem(i.imagem_url)), [imagensPaciente]);
  const [antesUrl, setAntesUrl] = useState(imagemUrl);
  const [depoisUrl, setDepoisUrl] = useState(() => candidatas.find((i) => i.imagem_url !== imagemUrl)?.imagem_url ?? '');
  const [vistaA, setVistaA] = useState<Vista>(VISTA_INICIAL);
  const [vistaB, setVistaB] = useState<Vista>(VISTA_INICIAL);
  const [sincronizar, setSincronizar] = useState(true);

  const atualizarA = useCallback(
    (f: (v: Vista) => Vista) => {
      setVistaA(f);
      if (sincronizar) setVistaB(f);
    },
    [sincronizar]
  );
  const atualizarB = useCallback(
    (f: (v: Vista) => Vista) => {
      setVistaB(f);
      if (sincronizar) setVistaA(f);
    },
    [sincronizar]
  );

  const fechar = useCallback(async () => {
    if (sujo && !await confirmar('Há edições não salvas nesta imagem. Fechar mesmo assim?', { perigo: true })) return;
    onFechar();
  }, [sujo, onFechar]);



  if (typeof document === 'undefined') return null;

  const aba = (m: Modo, rotulo: string, Icone: typeof Eye) => (
    <button
      type="button"
      onClick={() => setModo(m)}
      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-bold transition ${
        modo === m ? 'bg-marca-600 text-white' : 'bg-slate-700 text-slate-200 hover:bg-slate-600'
      }`}
    >
      <Icone size={16} /> <span className="hidden sm:inline">{rotulo}</span>
    </button>
  );

  const seletor = (valor: string, aoMudar: (u: string) => void, rotulo: string) => (
    <label className="flex items-center gap-2 text-xs font-semibold text-slate-100 min-w-0 flex-1">
      <span className="shrink-0">{rotulo}</span>
      <select
        value={valor}
        onChange={(e) => aoMudar(e.target.value)}
        className="min-w-0 flex-1 rounded px-2 py-1.5 text-xs text-slate-900"
      >
        {!candidatas.some((i) => i.imagem_url === valor) && valor && <option value={valor}>Imagem aberta</option>}
        {!valor && <option value="">Escolha uma imagem...</option>}
        {candidatas.map((i) => (
          <option key={i.id} value={i.imagem_url ?? ''}>
            {rotuloImagem(i)}
          </option>
        ))}
      </select>
    </label>
  );

  return createPortal(
    <Modal onFechar={fechar} rotulo="Estúdio de Imagem" className="fixed inset-0 z-[9999] bg-black flex flex-col">
      <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-900 border-b border-slate-700 px-3 py-2 shrink-0">
        <div className="min-w-0">
          <div className="text-sm font-bold text-white truncate">Estúdio de Imagem{titulo ? ` — ${titulo}` : ''}</div>
          <div className="hidden sm:block text-[13px] text-slate-300">
            {modo === 'ver' && 'Arraste para mover • Mouse: role para zoom • Celular: pinça com dois dedos • Duplo toque restaura'}
            {modo === 'comparar' && 'Compare antes e depois lado a lado • Os dois lados podem andar juntos'}
            {modo === 'editar' && 'Desenhe para simular tratamentos e planejar • O original não é alterado'}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {aba('ver', 'Visualizar', Eye)}
          {aba('comparar', 'Comparar antes/depois', Columns2)}
          {aba('editar', 'Editar / Planejar', PenTool)}
          <LinkPrivado
            href={imagemUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-slate-700 hover:bg-slate-600 text-white text-xs font-semibold"
            title="Abrir imagem original em nova aba"
          >
            <Maximize2 size={16} /> <span className="hidden sm:inline">Original</span>
          </LinkPrivado>
          <button
            type="button"
            onClick={fechar}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-red-600 hover:bg-red-500 text-white text-xs font-bold"
            title="Fechar (ESC)"
          >
            <X size={18} /> <span className="hidden sm:inline">Fechar</span>
          </button>
        </div>
      </div>

      {modo === 'ver' && <VisorImagem imagemUrl={imagemUrl} alt={titulo || 'Exame'} vista={vista} onVista={setVista} />}

      {modo === 'comparar' && (
        <div className="flex flex-col flex-1 min-h-0">
          <div className="flex flex-wrap items-center gap-3 bg-slate-800 border-b border-slate-700 px-3 py-1.5 shrink-0">
            {seletor(antesUrl, setAntesUrl, 'Antes')}
            {seletor(depoisUrl, setDepoisUrl, 'Depois')}
            <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-100 shrink-0">
              <input type="checkbox" checked={sincronizar} onChange={(e) => setSincronizar(e.target.checked)} />
              <Link2 size={15} /> Zoom e posição juntos
            </label>
          </div>
          {candidatas.length < 2 && (
            <div className="bg-amber-100 text-amber-900 text-xs px-3 py-1.5 shrink-0">
              Este paciente só tem uma imagem. Para comparar, adicione outra foto ou radiografia no prontuário
              {pacienteId ? '' : ' (abra pelo prontuário do paciente)'}.
            </div>
          )}
          <div className="flex flex-1 min-h-0 gap-px bg-slate-700">
            <VisorImagem imagemUrl={antesUrl} alt="Antes" rotulo="ANTES" vista={vistaA} onVista={atualizarA} />
            {depoisUrl ? (
              <VisorImagem imagemUrl={depoisUrl} alt="Depois" rotulo="DEPOIS" vista={vistaB} onVista={atualizarB} />
            ) : (
              <div className="flex-1 bg-black flex items-center justify-center text-sm text-slate-300 px-4 text-center">
                Escolha a imagem do &quot;Depois&quot; acima.
              </div>
            )}
          </div>
        </div>
      )}

      {modo === 'editar' && (
        <EditorImagem
          imagemUrl={imagemUrl}
          titulo={titulo?.split(' — ')[0] || 'Imagem'}
          pacienteId={pacienteId}
          onSalvo={onSalvo}
          onSujo={setSujo}
        />
      )}
    </Modal>,
    document.body
  );
}
