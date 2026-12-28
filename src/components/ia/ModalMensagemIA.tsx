'use client';

import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Copy, MessageCircle, Sparkles, X } from 'lucide-react';
import { avisar } from '@/lib/avisos';
import { linkWhatsApp } from '@/lib/crm';

export type TomMensagem = 'acolhedor' | 'formal' | 'descontraido';

interface Props {
  titulo: string;
  telefone?: string | null;
  /** Gera o texto no servidor. Nada é enviado ao paciente: a equipe revisa e envia. */
  gerar: (tom: TomMensagem) => Promise<{ texto: string; aviso: string }>;
  onFechar: () => void;
}

/** Janela para gerar, revisar e enviar (WhatsApp ou copiar) uma mensagem escrita pela IA. */
export function ModalMensagemIA({ titulo, telefone, gerar, onFechar }: Props) {
  const [tom, setTom] = useState<TomMensagem>('acolhedor');
  const [texto, setTexto] = useState('');
  const [aviso, setAviso] = useState('');
  const [erro, setErro] = useState('');
  const [gerando, setGerando] = useState(false);
  const [editado, setEditado] = useState(false);

  async function executar(tomEscolhido: TomMensagem = tom) {
    setGerando(true);
    setErro('');
    try {
      const r = await gerar(tomEscolhido);
      setTexto(r.texto);
      setAviso(r.aviso);
      setEditado(false);
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setGerando(false);
    }
  }

  async function copiar() {
    try {
      await navigator.clipboard.writeText(texto);
      avisar.sucesso('Mensagem copiada.');
    } catch {
      avisar.erro('Não foi possível copiar. Selecione o texto e copie manualmente.');
    }
  }

  const link = texto.trim() ? linkWhatsApp(telefone, texto) : null;

  return createPortal(
    <div className="fixed inset-0 z-[100] bg-black/40 flex items-center justify-center p-4" onClick={onFechar}>
      <div
        role="dialog"
        aria-label={titulo}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-xl bg-white p-4 shadow-xl space-y-3"
      >
        <div className="flex items-start justify-between gap-3">
          <h2 className="font-bold text-slate-800 flex items-center gap-2">
            <Sparkles size={18} className="text-marca-600" /> {titulo}
          </h2>
          <button type="button" onClick={onFechar} aria-label="Fechar" className="text-slate-500 hover:text-slate-800">
            <X size={18} />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="text-xs text-slate-500">
            Tom{' '}
            <select value={tom} onChange={(e) => {
                const novo = e.target.value as TomMensagem;
                setTom(novo);
                // Trocar o tom reescreve a mensagem na hora, a menos que a recepção já a tenha editado.
                if (texto && !editado && !gerando) void executar(novo);
              }}
              disabled={gerando}
              className="ml-1 rounded border border-slate-300 px-2 py-1 text-xs">
              <option value="acolhedor">Acolhedor</option>
              <option value="formal">Formal</option>
              <option value="descontraido">Descontraído</option>
            </select>
          </label>
          <button
            type="button"
            onClick={() => void executar()}
            disabled={gerando}
            className="inline-flex items-center gap-1.5 text-xs font-bold bg-marca-700 text-white px-3 py-1.5 rounded-lg hover:bg-marca-800 disabled:opacity-50"
          >
            {gerando ? 'Gerando...' : texto ? 'Gerar de novo' : 'Gerar mensagem'}
          </button>
        </div>

        {erro && <p role="alert" className="text-xs text-red-600">{erro}</p>}

        {texto && (
          <>
            <textarea
              value={texto}
              onChange={(e) => {
                setTexto(e.target.value);
                setEditado(true);
              }}
              rows={8}
              aria-label="Mensagem gerada (editável)"
              className="w-full rounded-lg border border-slate-300 p-2.5 text-sm text-slate-800"
            />
            <p className="text-[11px] text-slate-500">{aviso} Revise e edite antes de enviar.</p>
            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" onClick={copiar} className="inline-flex items-center gap-1.5 text-xs font-bold border border-slate-300 text-slate-700 px-3 py-1.5 rounded-lg hover:bg-slate-50">
                <Copy size={14} /> Copiar
              </button>
              {link ? (
                <a href={link} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-xs font-bold bg-emerald-600 text-white px-3 py-1.5 rounded-lg hover:bg-emerald-700">
                  <MessageCircle size={14} /> Abrir no WhatsApp
                </a>
              ) : (
                <span className="text-[11px] text-slate-400 self-center">Sem telefone válido para WhatsApp</span>
              )}
            </div>
          </>
        )}
      </div>
    </div>,
    document.body
  );
}
