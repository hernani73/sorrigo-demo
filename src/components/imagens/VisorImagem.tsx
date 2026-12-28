'use client';

import { useRef, useState } from 'react';
import { ZoomIn, ZoomOut, RotateCw, Contrast, RefreshCcw } from 'lucide-react';
import { ImgPrivada } from '@/components/ArquivoPrivado';

export interface Vista {
  zoom: number;
  x: number;
  y: number;
  rot: number;
}

export const VISTA_INICIAL: Vista = { zoom: 1, x: 0, y: 0, rot: 0 };

const ZOOM_MIN = 0.2;
const ZOOM_MAX = 8;

const btn =
  'inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-700 hover:bg-slate-600 text-white text-xs font-semibold transition';

/**
 * Visor de uma imagem: zoom (roda do mouse), arrastar, girar, inverter tons, brilho e contraste.
 * A vista (zoom/posição/giro) é controlada de fora para o modo Comparar poder sincronizar os dois lados.
 */
export function VisorImagem({
  imagemUrl,
  alt,
  vista,
  onVista,
  rotulo,
}: {
  imagemUrl: string;
  alt: string;
  vista: Vista;
  onVista: (atualizar: (v: Vista) => Vista) => void;
  rotulo?: string;
}) {
  const [brilho, setBrilho] = useState(100);
  const [contraste, setContraste] = useState(100);
  const [invertido, setInvertido] = useState(false);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState(false);
  const [emArrasto, setEmArrasto] = useState(false);
  const arrastando = useRef(false);
  const ultimo = useRef({ x: 0, y: 0 });
  // Celular: pinça (dois dedos) dá zoom e arrasta ao mesmo tempo.
  const toques = useRef(new Map<number, { x: number; y: number }>());
  const pinca = useRef<{ dist: number; zoom: number; meio: { x: number; y: number } } | null>(null);

  function distEMeio() {
    const [a, b] = [...toques.current.values()];
    return { dist: Math.hypot(a.x - b.x, a.y - b.y), meio: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
  }

  function zoom(delta: number) {
    onVista((v) => ({ ...v, zoom: Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Number((v.zoom + delta).toFixed(2)))) }));
  }

  function restaurar() {
    onVista(() => VISTA_INICIAL);
    setBrilho(100);
    setContraste(100);
    setInvertido(false);
  }

  return (
    <div className="flex flex-col min-h-0 min-w-0 flex-1 bg-black">
      <div
        className="relative flex-1 overflow-hidden flex items-center justify-center select-none touch-none"
        style={{ cursor: emArrasto ? 'grabbing' : 'grab' }}
        onWheel={(e) => zoom(e.deltaY < 0 ? 0.15 : -0.15)}
        onPointerDown={(e) => {
          toques.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
          if (toques.current.size >= 2) {
            arrastando.current = false;
            (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
            pinca.current = { ...distEMeio(), zoom: vista.zoom };
            return;
          }
          arrastando.current = true;
          setEmArrasto(true);
          ultimo.current = { x: e.clientX, y: e.clientY };
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (toques.current.has(e.pointerId)) toques.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
          const p = pinca.current;
          if (p && toques.current.size >= 2) {
            const { dist, meio } = distEMeio();
            const dx = meio.x - p.meio.x;
            const dy = meio.y - p.meio.y;
            const novo = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Number((p.zoom * (dist / p.dist)).toFixed(3))));
            pinca.current = { ...p, meio };
            onVista((v) => ({ ...v, zoom: novo, x: v.x + dx, y: v.y + dy }));
            return;
          }
          if (!arrastando.current) return;
          const dx = e.clientX - ultimo.current.x;
          const dy = e.clientY - ultimo.current.y;
          ultimo.current = { x: e.clientX, y: e.clientY };
          onVista((v) => ({ ...v, x: v.x + dx, y: v.y + dy }));
        }}
        onPointerUp={(e) => {
          toques.current.delete(e.pointerId);
          if (toques.current.size < 2) pinca.current = null;
          arrastando.current = false;
          setEmArrasto(false);
        }}
        onPointerCancel={(e) => {
          toques.current.delete(e.pointerId);
          if (toques.current.size < 2) pinca.current = null;
          arrastando.current = false;
          setEmArrasto(false);
        }}
        onDoubleClick={restaurar}
      >
        {rotulo && (
          <div className="absolute top-2 left-2 z-10 bg-black/70 text-white text-xs font-bold px-2.5 py-1 rounded">
            {rotulo}
          </div>
        )}
        {carregando && !erro && (
          <div className="absolute text-sm font-semibold text-slate-200">Carregando imagem...</div>
        )}
        {erro ? (
          <p className="text-sm font-bold text-white px-4 text-center">Não foi possível carregar a imagem.</p>
        ) : (
          <ImgPrivada
            src={imagemUrl}
            alt={alt}
            draggable={false}
            onLoad={() => setCarregando(false)}
            onError={() => {
              setCarregando(false);
              setErro(true);
            }}
            className="max-w-full max-h-full object-contain"
            style={{
              transform: `translate(${vista.x}px, ${vista.y}px) scale(${vista.zoom}) rotate(${vista.rot}deg)`,
              transition: emArrasto ? 'none' : 'transform 0.08s ease-out',
              filter: `brightness(${brilho}%) contrast(${contraste}%) invert(${invertido ? 1 : 0})`,
              opacity: carregando ? 0 : 1,
            }}
          />
        )}
      </div>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 bg-slate-800 px-2 py-1.5 shrink-0 text-xs font-semibold text-slate-100">
        <button type="button" className={btn} onClick={() => zoom(-0.25)} title="Diminuir zoom">
          <ZoomOut size={16} />
        </button>
        <span className="w-10 text-center">{Math.round(vista.zoom * 100)}%</span>
        <button type="button" className={btn} onClick={() => zoom(0.25)} title="Aumentar zoom">
          <ZoomIn size={16} />
        </button>
        <button type="button" className={btn} onClick={() => onVista((v) => ({ ...v, rot: (v.rot + 90) % 360 }))} title="Girar 90°">
          <RotateCw size={16} />
        </button>
        <button
          type="button"
          className={`${btn} ${invertido ? '!bg-marca-600' : ''}`}
          onClick={() => setInvertido((v) => !v)}
          title="Inverter tons (negativo)"
        >
          <Contrast size={16} />
        </button>
        <button type="button" className={btn} onClick={restaurar} title="Restaurar (duplo clique na imagem)">
          <RefreshCcw size={16} />
        </button>
        <label className="flex items-center gap-1.5">
          Brilho
          <input type="range" min={30} max={250} value={brilho} onChange={(e) => setBrilho(Number(e.target.value))} className="w-24 accent-marca-500" />
        </label>
        <label className="flex items-center gap-1.5">
          Contraste
          <input type="range" min={30} max={300} value={contraste} onChange={(e) => setContraste(Number(e.target.value))} className="w-24 accent-marca-500" />
        </label>
      </div>
    </div>
  );
}
