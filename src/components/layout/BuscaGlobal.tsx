'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, CornerDownLeft, Search, User, X, type LucideIcon } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { formatarCPF, formatarTelefone } from '@/lib/cpf';
import { planoAtual } from '@/lib/planos';
import { semAcento } from '@/lib/formatar';
import { acoesRapidasParaPlano, itensMenuParaPlano } from './navegacao';
import { Modal } from '@/components/ui/Modal';

interface PacienteBusca {
  id: string;
  nome: string;
  cpf?: string | null;
  telefone?: string | null;
  arquivado_em?: string | null;
}

interface Opcao {
  chave: string;
  secao: 'Pacientes' | 'Ações' | 'Ir para';
  rotulo: string;
  detalhe?: string;
  icone: LucideIcon;
  href: string;
}

/**
 * Busca única do sistema (Ctrl+K): encontra pacientes, telas e ações.
 * Setas navegam, Enter abre, Esc fecha.
 */
export function BuscaGlobal({ onFechar }: { onFechar: () => void }) {
  const router = useRouter();
  const campoRef = useRef<HTMLInputElement | null>(null);
  const listaRef = useRef<HTMLDivElement | null>(null);
  const [termo, setTermo] = useState('');
  const [pacientes, setPacientes] = useState<PacienteBusca[]>([]);
  const [buscando, setBuscando] = useState(false);
  const [indice, setIndice] = useState(0);
  const [plano, setPlano] = useState<Awaited<ReturnType<typeof planoAtual>>>(null);

  useEffect(() => {
    campoRef.current?.focus();
    planoAtual().then(setPlano);
  }, []);

  useEffect(() => {
    const t = termo.trim();
    if (t.length < 2) return;
    let ativo = true;
    const timer = setTimeout(async () => {
      setBuscando(true);
      const digitos = t.replace(/\D/g, '');
      let consulta = supabase.from('pacientes').select('id, nome, cpf, telefone, arquivado_em').order('nome').limit(7);
      consulta = digitos.length >= 4 && digitos.length === t.replace(/[\s.\-()/]/g, '').length
        ? consulta.or(`cpf.ilike.%${digitos}%,telefone.ilike.%${digitos}%`)
        : consulta.ilike('nome', `%${t.replace(/[\\%_]/g, '\\$&')}%`);
      const { data } = await consulta;
      if (!ativo) return;
      setPacientes(data || []);
      setBuscando(false);
    }, 200);
    return () => {
      ativo = false;
      clearTimeout(timer);
    };
  }, [termo]);

  const opcoes = useMemo<Opcao[]>(() => {
    const t = semAcento(termo.trim());
    const pacs: Opcao[] = t.length >= 2
      ? pacientes.map((p) => ({
          chave: 'p' + p.id,
          secao: 'Pacientes',
          rotulo: p.nome,
          detalhe: [
            p.arquivado_em ? 'Arquivado' : '',
            p.cpf ? `CPF ${formatarCPF(p.cpf)}` : '',
            p.telefone ? formatarTelefone(p.telefone) : '',
          ]
            .filter(Boolean)
            .join(' • '),
          icone: User,
          href: `/pacientes/${p.id}`,
        }))
      : [];
    const acoes: Opcao[] = acoesRapidasParaPlano(plano)
      .filter((a) => !t || semAcento(a.rotulo).includes(t))
      .map((a) => ({
        chave: 'a' + a.href,
        secao: 'Ações',
        rotulo: a.rotulo,
        icone: a.icone,
        href: a.href,
      }));
    const telas: Opcao[] = itensMenuParaPlano(plano)
      .filter((i) => !t || semAcento(`${i.rotulo} ${i.descricao} ${i.sinonimos ?? ''}`).includes(t))
      .map((i) => ({
        chave: 't' + i.href,
        secao: 'Ir para',
        rotulo: i.rotulo,
        detalhe: i.descricao,
        icone: i.icone,
        href: i.href,
      }));
    return [...pacs, ...acoes, ...telas];
  }, [termo, pacientes, plano]);

  const selecionado = Math.min(indice, Math.max(opcoes.length - 1, 0));

  useEffect(() => {
    listaRef.current
      ?.querySelector<HTMLElement>(`[data-indice="${selecionado}"]`)
      ?.scrollIntoView({ block: 'nearest' });
  }, [selecionado]);

  function abrir(o: Opcao | undefined) {
    if (!o) return;
    onFechar();
    router.push(o.href);
  }

  function teclar(e: React.KeyboardEvent) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setIndice((selecionado + 1) % Math.max(opcoes.length, 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setIndice((selecionado - 1 + opcoes.length) % Math.max(opcoes.length, 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (opcoes.length === 0 && termo.trim()) {
        onFechar();
        router.push(`/pacientes?busca=${encodeURIComponent(termo.trim())}`);
      } else {
        abrir(opcoes[selecionado]);
      }
    } else if (e.key === 'Escape') {
      onFechar();
    }
  }

  const termoValido = termo.trim().length >= 2;
  let secaoAnterior = '';

  return (
    <Modal rotulo="Busca"
      onClick={onFechar}
      className="fixed inset-0 z-[60] bg-slate-900/40 backdrop-blur-[2px] flex items-start justify-center p-4 pt-[12vh]"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        onKeyDown={teclar}
        role="dialog"
        aria-label="Busca global"
        className="w-full max-w-xl bg-white rounded-2xl shadow-2xl ring-1 ring-slate-900/10 overflow-hidden"
      >
        <div className="flex items-center gap-2.5 px-4 border-b border-slate-100">
          <Search size={21} className="text-slate-400 shrink-0" />
          <input
            ref={campoRef}
            value={termo}
            onChange={(e) => {
              setTermo(e.target.value);
              setIndice(0);
            }}
            placeholder="Buscar paciente (nome, CPF ou telefone), tela ou ação..."
            className="flex-1 py-3.5 text-sm text-slate-800 placeholder:text-slate-400 bg-transparent focus:outline-none"
          />
          {termo && (
            <button type="button" onClick={() => setTermo('')} className="p-1 text-slate-400 hover:text-slate-600" title="Limpar">
              <X size={19} />
            </button>
          )}
        </div>

        <div ref={listaRef} className="max-h-[55vh] overflow-auto p-2">
          {termoValido && buscando && pacientes.length === 0 && (
            <p className="px-3 py-2 text-xs text-slate-400">Buscando pacientes...</p>
          )}
          {opcoes.length === 0 && !buscando && (
            <div className="px-3 py-6 text-center text-xs text-slate-500">
              Nada encontrado para &ldquo;{termo}&rdquo;.
              <br />
              Pressione <b>Enter</b> para buscar na lista de pacientes.
            </div>
          )}
          {opcoes.map((o, i) => {
            const cabecalho = o.secao !== secaoAnterior ? o.secao : null;
            secaoAnterior = o.secao;
            const Icone = o.icone;
            const ativo = i === selecionado;
            return (
              <div key={o.chave}>
                {cabecalho && (
                  <p className="px-3 pt-2.5 pb-1 text-[12px] font-semibold uppercase tracking-wider text-slate-400">
                    {cabecalho}
                  </p>
                )}
                <button
                  type="button"
                  data-indice={i}
                  onMouseMove={() => setIndice(i)}
                  onClick={() => abrir(o)}
                  className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-left transition-colors ${
                    ativo ? 'bg-marca-50 text-marca-800' : 'text-slate-700'
                  }`}
                >
                  <span
                    className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                      ativo ? 'bg-marca-600 text-white' : 'bg-slate-100 text-slate-500'
                    }`}
                  >
                    <Icone size={18} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-xs font-semibold truncate">{o.rotulo}</span>
                    {o.detalhe && <span className="block text-[13px] text-slate-400 truncate">{o.detalhe}</span>}
                  </span>
                  {ativo && <ArrowRight size={18} className="text-marca-500 shrink-0" />}
                </button>
              </div>
            );
          })}
        </div>

        <div className="flex items-center gap-4 px-4 py-2 border-t border-slate-100 bg-slate-50 text-[12px] text-slate-500">
          <span className="inline-flex items-center gap-1">
            <kbd className="px-1 rounded border border-slate-300 bg-white">↑</kbd>
            <kbd className="px-1 rounded border border-slate-300 bg-white">↓</kbd> navegar
          </span>
          <span className="inline-flex items-center gap-1">
            <kbd className="px-1 rounded border border-slate-300 bg-white"><CornerDownLeft size={12} className="inline" /></kbd> abrir
          </span>
          <span className="inline-flex items-center gap-1">
            <kbd className="px-1 rounded border border-slate-300 bg-white">Esc</kbd> fechar
          </span>
        </div>
      </div>
    </Modal>
  );
}
