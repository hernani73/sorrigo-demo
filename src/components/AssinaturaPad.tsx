'use client';

import { useEffect, useRef, useState } from 'react';

interface Props {
  /** Chamado com a imagem PNG (data URL) ao terminar um traço, ou null ao limpar. */
  onChange: (png: string | null) => void;
  altura?: number;
  /**
   * Se informado, mostra um botão com este texto e só chama onChange ao clicar nele
   * (permite assinar com várias levantadas de caneta sem encerrar a assinatura).
   */
  rotuloSalvar?: string;
}

/** Quadro para assinar com o dedo, mouse ou caneta. */
export function AssinaturaPad({ onChange, altura = 160, rotuloSalvar }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const desenhando = useRef(false);
  const [vazio, setVazio] = useState(true);

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const razao = window.devicePixelRatio || 1;
    c.width = c.clientWidth * razao;
    c.height = altura * razao;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.scale(razao, razao);
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#0f172a';
  }, [altura]);

  function ponto(e: React.PointerEvent<HTMLCanvasElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  function iniciar(e: React.PointerEvent<HTMLCanvasElement>) {
    const ctx = ref.current?.getContext('2d');
    if (!ctx) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    desenhando.current = true;
    const { x, y } = ponto(e);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 0.1, y + 0.1);
    ctx.stroke();
  }

  function mover(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!desenhando.current) return;
    const ctx = ref.current?.getContext('2d');
    if (!ctx) return;
    const { x, y } = ponto(e);
    ctx.lineTo(x, y);
    ctx.stroke();
  }

  function terminar() {
    if (!desenhando.current) return;
    desenhando.current = false;
    setVazio(false);
    if (!rotuloSalvar) onChange(ref.current?.toDataURL('image/png') ?? null);
  }

  function salvar() {
    onChange(ref.current?.toDataURL('image/png') ?? null);
  }

  function limpar() {
    const c = ref.current;
    const ctx = c?.getContext('2d');
    if (!c || !ctx) return;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.restore();
    setVazio(true);
    if (!rotuloSalvar) onChange(null);
  }

  return (
    <div className="space-y-1">
      <canvas
        ref={ref}
        style={{ height: altura, touchAction: 'none' }}
        className="w-full rounded-md border border-slate-300 bg-white cursor-crosshair"
        onPointerDown={iniciar}
        onPointerMove={mover}
        onPointerUp={terminar}
        onPointerCancel={terminar}
      />
      <div className="flex justify-between text-xs text-slate-500">
        <span>{vazio ? 'Assine dentro do quadro.' : rotuloSalvar ? 'Pode levantar a caneta; clique em Salvar ao terminar.' : 'Assinatura capturada.'}</span>
        <button type="button" onClick={limpar} className="text-marca-600 hover:underline">Limpar</button>
      </div>
      {rotuloSalvar && (
        <button type="button" onClick={salvar} disabled={vazio} className="w-full rounded-md bg-marca-600 py-1.5 text-sm font-semibold text-white hover:bg-marca-700 disabled:opacity-40">
          {rotuloSalvar}
        </button>
      )}
    </div>
  );
}
