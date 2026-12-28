'use client';

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Menu, Monitor, Pause, Play, Plus, Search, Smartphone } from 'lucide-react';
import { itensMenuParaPlano } from './navegacao';
import type { Plano } from '@/lib/planos';
import {
  CENAS,
  ITENS_CONTA_DEMO,
  ITENS_NOVO_DEMO,
  textoDoAparelho,
  type Aparelho,
  type NomeCena,
  type Peca,
} from '@/lib/tutorialCenas';

const CHEGAR = 900; // tempo da seta até o alvo
const TOCAR = 1900; // quando toca
const AVANCAR = 2400; // quando muda de tela
const RESULTADO = 2800; // quanto fica na tela final

const apertado = (tocando: boolean) => (tocando ? 'scale-95 ring-2 ring-amber-400' : '');

function PecaDemo({ p, toque }: { p: Peca; toque: string | null }) {
  switch (p.tipo) {
    case 'botao':
      return (
        <div data-alvo={p.id} className={`rounded-md px-3 py-1.5 text-center text-[11px] font-bold transition ${p.claro ? 'border border-marca-600 text-marca-700' : 'bg-marca-600 text-white'} ${apertado(toque === p.id)}`}>
          {p.texto}
        </div>
      );
    case 'campo':
      return (
        <div data-alvo={p.id}>
          <p className="text-[9px] font-semibold text-slate-400">{p.rotulo}</p>
          <p className="rounded-md border border-slate-200 px-2 py-1 text-[11px] text-slate-700">{p.valor}</p>
        </div>
      );
    case 'item':
      return (
        <div data-alvo={p.id} className={`flex items-center gap-2 rounded-md border border-slate-200 px-2 py-1.5 transition ${apertado(!!p.id && toque === p.id)}`}>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[11px] font-semibold text-slate-700">{p.texto}</p>
            {p.detalhe && <p className="truncate text-[10px] text-slate-400">{p.detalhe}</p>}
          </div>
          {p.selo && <span className="rounded-full bg-emerald-100 px-1.5 py-0.5 text-[9px] font-bold text-emerald-700">{p.selo}</span>}
          {p.acao && (
            <span data-alvo={p.acao.id} className={`rounded-md bg-emerald-600 px-2 py-1 text-[10px] font-bold text-white transition ${apertado(toque === p.acao.id)}`}>
              {p.acao.texto}
            </span>
          )}
        </div>
      );
    case 'abas':
      return (
        <div className="flex gap-1 border-b border-slate-200">
          {p.abas.map((a) => (
            <span key={a.id} data-alvo={a.id} className={`px-2 py-1 text-[11px] font-semibold transition ${p.ativa === a.id ? 'border-b-2 border-marca-600 text-marca-700' : 'text-slate-400'} ${apertado(toque === a.id)}`}>
              {a.texto}
            </span>
          ))}
        </div>
      );
    case 'total':
      return (
        <div className="rounded-md bg-emerald-50 px-2 py-1.5">
          <p className="text-[9px] font-semibold text-emerald-700">{p.rotulo}</p>
          <p className="text-sm font-bold text-emerald-800">{p.valor}</p>
        </div>
      );
    case 'aviso':
      return <p className="text-[10px] font-bold uppercase text-slate-400">{p.texto}</p>;
  }
}

function ListaMenu({ itens, toque, className }: { itens: string[]; toque: string | null; className: string }) {
  return (
    <div className={`absolute z-10 flex flex-col p-1 shadow-xl ${className}`}>
      {itens.map((i) => (
        <span key={i} data-alvo={i} className={`rounded px-2 py-1 text-[11px] font-semibold transition ${apertado(toque === i)}`}>
          {i}
        </span>
      ))}
    </div>
  );
}

// Acompanha a largura da janela: o mesmo corte (md) que o sistema usa para o menu lateral.
const CORTE = '(min-width: 768px)';
function assinarLargura(f: () => void) {
  const m = window.matchMedia(CORTE);
  m.addEventListener('change', f);
  return () => m.removeEventListener('change', f);
}
const ehLargo = () => window.matchMedia(CORTE).matches;

/** Versão que combina com a tela em uso. */
export function useAparelhoAtual(): Aparelho {
  return useSyncExternalStore(assinarLargura, ehLargo, () => false) ? 'computador' : 'celular';
}

/** Menu do sistema: gaveta no celular; barra lateral com ícones no computador. */
function MenuDemo({ plano, computador, aberto, pagina, toque }: { plano: Plano | null; computador: boolean; aberto: boolean; pagina: string; toque: string | null }) {
  if (!computador && !aberto) return null;
  return (
    <div
      data-alvo={computador && !aberto ? 'menu' : undefined}
      className={`absolute inset-y-0 left-0 z-10 flex flex-col overflow-hidden bg-menu py-1 text-white transition-[width] ${aberto ? 'w-40 shadow-xl' : 'w-10'}`}
    >
      {itensMenuParaPlano(plano).map((i) => {
        const Icone = i.icone;
        return (
          <span key={i.href} data-alvo={aberto ? i.rotulo : undefined} className={`mx-1 flex min-h-0 flex-1 items-center gap-2 rounded px-1.5 text-[10px] font-semibold transition ${pagina === i.rotulo ? 'bg-marca-600' : ''} ${apertado(toque === i.rotulo)}`}>
            <Icone className="h-3.5 w-3.5 shrink-0" />
            {aberto && <span className="truncate">{i.rotulo}</span>}
          </span>
        );
      })}
    </div>
  );
}

/** Mini tela com uma seta que mostra onde tocar. Só ilustração: não mexe no sistema. */
export function DemoTutorial({ cena, plano, aparelho, onAparelho }: { cena: NomeCena; plano: Plano | null; aparelho: Aparelho; onAparelho: (a: Aparelho) => void }) {
  const computador = aparelho === 'computador';
  const quadros = CENAS[cena];
  const [n, setN] = useState(0);
  const [pausado, setPausado] = useState(false);
  const [toque, setToque] = useState<string | null>(null);
  const [seta, setSeta] = useState({ x: 150, y: 190 });
  const palco = useRef<HTMLDivElement>(null);
  const quadro = quadros[n % quadros.length];
  const { tela } = quadro;
  const alvo = quadro.alvo;

  useEffect(() => {
    if (pausado) return;
    const temporizadores: ReturnType<typeof setTimeout>[] = [];
    const depois = (ms: number, f: () => void) => temporizadores.push(setTimeout(f, ms));
    depois(0, () => setToque(null));
    depois(150, () => {
      const base = palco.current;
      const el = alvo ? base?.querySelector<HTMLElement>(`[data-alvo="${alvo}"]`) : null;
      if (!base || !el) return;
      const b = base.getBoundingClientRect();
      const r = el.getBoundingClientRect();
      setSeta({ x: r.left - b.left + r.width / 2, y: r.top - b.top + r.height / 2 });
    });
    if (alvo) depois(TOCAR, () => setToque(alvo));
    depois(alvo ? AVANCAR : RESULTADO, () => setN((v) => (v + 1) % quadros.length));
    return () => temporizadores.forEach(clearTimeout);
  }, [n, pausado, alvo, aparelho, quadros.length]);

  return (
    <div className="mt-3">
      <div role="group" aria-label="Ver a demonstração em" className="mb-2 flex gap-1">
        {([['celular', 'Celular', Smartphone], ['computador', 'Computador', Monitor]] as const).map(([id, nome, Icone]) => (
          <button key={id} type="button" aria-pressed={aparelho === id} onClick={() => onAparelho(id)} className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${aparelho === id ? 'border-marca-600 bg-marca-50 text-marca-700' : 'border-slate-200 text-slate-500 hover:bg-slate-50'}`}>
            <Icone size={14} /> {nome}
          </button>
        ))}
      </div>
      <div ref={palco} aria-hidden="true" className={`relative select-none overflow-hidden rounded-xl border border-slate-300 bg-white ${computador ? 'h-80' : 'mx-auto h-80 w-full max-w-xs'}`}>
        <div className={`flex h-full flex-col ${computador ? 'pl-10' : ''}`}>
          <div className="flex h-9 shrink-0 items-center gap-2 border-b border-slate-200 px-2">
            {!computador && (
              <span data-alvo="menu" className={`rounded p-0.5 text-slate-600 transition ${apertado(toque === 'menu')}`}>
                <Menu size={18} />
              </span>
            )}
            <span className={`truncate text-[12px] font-bold text-slate-800 ${computador ? '' : 'min-w-0 flex-1'}`}>{tela.pagina}</span>
            {computador && (
              <span className="flex min-w-0 flex-1 items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] text-slate-400">
                <Search size={11} className="shrink-0" />
                <span className="truncate">Buscar paciente, tela ou ação...</span>
              </span>
            )}
            <span data-alvo="novo" className={`flex items-center gap-1 rounded-md bg-marca-600 p-1 text-[10px] font-bold text-white transition ${apertado(toque === 'novo')}`}>
              <Plus size={14} />
              {computador && 'Novo'}
            </span>
            <span data-alvo="conta" className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-marca-100 text-[10px] font-bold text-marca-700 transition ${apertado(toque === 'conta')}`}>
              AM
            </span>
          </div>
          <div className={`space-y-1.5 p-2 ${computador ? 'w-full max-w-sm' : ''}`}>
            {tela.pecas.map((p, i) => (
              <PecaDemo key={i} p={p} toque={toque} />
            ))}
            {tela.pecas.length === 0 && <p className="pt-6 text-center text-[11px] text-slate-300">Nada por aqui ainda</p>}
          </div>
        </div>
        <MenuDemo plano={plano} computador={computador} aberto={tela.menu === 'lateral'} pagina={tela.pagina} toque={toque} />
        {tela.menu === 'novo' && <ListaMenu itens={ITENS_NOVO_DEMO} toque={toque} className="right-8 top-9 w-36 rounded-lg border border-slate-200 bg-white text-slate-700" />}
        {tela.menu === 'conta' && <ListaMenu itens={ITENS_CONTA_DEMO} toque={toque} className="right-1 top-9 w-36 rounded-lg border border-slate-200 bg-white text-slate-700" />}
        {/* Seta do mouse fictícia */}
        <div className="pointer-events-none absolute left-0 top-0 z-20 transition-transform ease-in-out motion-reduce:transition-none" style={{ transform: `translate(${seta.x}px, ${seta.y}px)`, transitionDuration: `${CHEGAR}ms` }}>
          {toque && <span className="absolute -left-3 -top-3 h-6 w-6 animate-ping rounded-full bg-amber-400/70 motion-reduce:animate-none" />}
          <svg width="22" height="22" viewBox="0 0 24 24" className="relative drop-shadow">
            <path d="M4 2l16 9.5-7 1.5 4 7.5-3.2 1.6-4-7.6L4 19z" fill="#0f172a" stroke="#fff" strokeWidth="1.5" strokeLinejoin="round" />
          </svg>
        </div>
      </div>
      <div className="mt-2 flex items-center gap-2">
        <button type="button" onClick={() => setPausado((p) => !p)} title={pausado ? 'Continuar a demonstração' : 'Pausar a demonstração'} className="rounded-full border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50">
          {pausado ? <Play size={14} /> : <Pause size={14} />}
        </button>
        <p className="text-sm font-semibold text-slate-800">{textoDoAparelho(quadro.legenda, aparelho)}</p>
      </div>
      <p className="mt-1 text-[11px] text-slate-400">Demonstração com dados fictícios. Nada é gravado.</p>
    </div>
  );
}
