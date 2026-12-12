'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2, RotateCcw, X } from 'lucide-react';
import { urlAssinada } from '@/lib/arquivosPrivados';
import { lerModelo3D, type Malha } from '@/lib/modelo3d';
import { Modal } from '@/components/ui/Modal';

/*
 * Visualizador de escaneamento oral (STL, PLY, OBJ) em WebGL2, sem bibliotecas.
 * Arrastar gira; Shift+arrastar (ou botão direito) move; a roda dá zoom.
 */

type Mat = Float32Array;

function identidade(): Mat {
  const m = new Float32Array(16);
  m[0] = m[5] = m[10] = m[15] = 1;
  return m;
}
// Matrizes em coluna (como o WebGL espera): m[coluna * 4 + linha].
function multiplicar(a: Mat, b: Mat): Mat {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      let s = 0;
      for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
      o[c * 4 + r] = s;
    }
  }
  return o;
}
function rotacaoX(ang: number): Mat {
  const m = identidade();
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  m[5] = c;
  m[6] = s;
  m[9] = -s;
  m[10] = c;
  return m;
}
function rotacaoY(ang: number): Mat {
  const m = identidade();
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  m[0] = c;
  m[2] = -s;
  m[8] = s;
  m[10] = c;
  return m;
}
function translacao(x: number, y: number, z: number): Mat {
  const m = identidade();
  m[12] = x;
  m[13] = y;
  m[14] = z;
  return m;
}
function perspectiva(fovy: number, aspecto: number, perto: number, longe: number): Mat {
  const f = 1 / Math.tan(fovy / 2);
  const m = new Float32Array(16);
  m[0] = f / aspecto;
  m[5] = f;
  m[10] = (longe + perto) / (perto - longe);
  m[11] = -1;
  m[14] = (2 * longe * perto) / (perto - longe);
  return m;
}

const VERTICE = `#version 300 es
in vec3 aPos;
in vec3 aNor;
in vec3 aCor;
uniform mat4 uMVP;
uniform mat4 uRot;
out vec3 vNor;
out vec3 vCor;
void main() {
  vNor = mat3(uRot) * aNor;
  vCor = aCor;
  gl_Position = uMVP * vec4(aPos, 1.0);
}`;

const FRAGMENTO = `#version 300 es
precision mediump float;
in vec3 vNor;
in vec3 vCor;
uniform float uUsaCor;
out vec4 saida;
void main() {
  vec3 n = normalize(vNor);
  // Luz na direção da câmera, dos dois lados da face (escaneamentos podem ter faces invertidas).
  float d = abs(dot(n, normalize(vec3(0.25, 0.35, 1.0))));
  float luz = 0.22 + 0.78 * d;
  vec3 base = mix(vec3(0.93, 0.89, 0.80), vCor, uUsaCor);
  saida = vec4(base * luz, 1.0);
}`;

interface Acoes {
  resetar: () => void;
}

function Cena({ malha, registrarAcoes }: { malha: Malha; registrarAcoes: (acoes: Acoes | null) => void }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [erroGl, setErroGl] = useState<string | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const gl = canvas.getContext('webgl2', { antialias: true });
    if (!gl) {
      // Resposta assíncrona só para não alterar o estado direto no corpo do efeito.
      void Promise.resolve().then(() => setErroGl('Este navegador não consegue mostrar modelos 3D (WebGL2).'));
      return;
    }

    function compilar(tipo: number, fonte: string) {
      const s = gl!.createShader(tipo)!;
      gl!.shaderSource(s, fonte);
      gl!.compileShader(s);
      return s;
    }
    const programa = gl.createProgram()!;
    gl.attachShader(programa, compilar(gl.VERTEX_SHADER, VERTICE));
    gl.attachShader(programa, compilar(gl.FRAGMENT_SHADER, FRAGMENTO));
    gl.linkProgram(programa);
    if (!gl.getProgramParameter(programa, gl.LINK_STATUS)) {
      void Promise.resolve().then(() => setErroGl('Não foi possível iniciar o visualizador 3D.'));
      return;
    }
    gl.useProgram(programa);

    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const buffers: WebGLBuffer[] = [];
    function atributo(nome: string, dados: Float32Array | null, padrao: [number, number, number]) {
      const loc = gl!.getAttribLocation(programa, nome);
      if (dados) {
        const b = gl!.createBuffer()!;
        buffers.push(b);
        gl!.bindBuffer(gl!.ARRAY_BUFFER, b);
        gl!.bufferData(gl!.ARRAY_BUFFER, dados, gl!.STATIC_DRAW);
        gl!.enableVertexAttribArray(loc);
        gl!.vertexAttribPointer(loc, 3, gl!.FLOAT, false, 0, 0);
      } else {
        gl!.disableVertexAttribArray(loc);
        gl!.vertexAttrib3f(loc, ...padrao);
      }
    }
    atributo('aPos', malha.posicoes, [0, 0, 0]);
    atributo('aNor', malha.normais, [0, 0, 1]);
    atributo('aCor', malha.cores, [1, 1, 1]);
    if (malha.indices) {
      const b = gl.createBuffer()!;
      buffers.push(b);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, malha.indices, gl.STATIC_DRAW);
    }

    // Enquadramento: centro e raio da caixa que envolve o modelo.
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < malha.posicoes.length; i += 3) {
      for (let k = 0; k < 3; k++) {
        const v = malha.posicoes[i + k];
        if (v < min[k]) min[k] = v;
        if (v > max[k]) max[k] = v;
      }
    }
    const centro = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
    const raio = Math.max(Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]) / 2, 1e-6);
    const fov = (35 * Math.PI) / 180;
    const distInicial = (raio / Math.sin(fov / 2)) * 1.05;

    const uMVP = gl.getUniformLocation(programa, 'uMVP');
    const uRot = gl.getUniformLocation(programa, 'uRot');
    const uUsaCor = gl.getUniformLocation(programa, 'uUsaCor');
    gl.uniform1f(uUsaCor, malha.cores ? 1 : 0);
    gl.enable(gl.DEPTH_TEST);
    gl.clearColor(0.11, 0.13, 0.17, 1);

    let rot = rotacaoX(-0.35);
    let dist = distInicial;
    let panX = 0;
    let panY = 0;
    const contagem = malha.indices ? malha.indices.length : malha.posicoes.length / 3;

    function desenhar() {
      const dpr = window.devicePixelRatio || 1;
      const w = Math.max(1, Math.floor(canvas!.clientWidth * dpr));
      const h = Math.max(1, Math.floor(canvas!.clientHeight * dpr));
      if (canvas!.width !== w || canvas!.height !== h) {
        canvas!.width = w;
        canvas!.height = h;
      }
      gl!.viewport(0, 0, w, h);
      gl!.clear(gl!.COLOR_BUFFER_BIT | gl!.DEPTH_BUFFER_BIT);
      const proj = perspectiva(fov, w / h, raio * 0.02, distInicial + raio * 6);
      const modelo = multiplicar(rot, translacao(-centro[0], -centro[1], -centro[2]));
      const vista = multiplicar(translacao(panX, panY, -dist), modelo);
      gl!.uniformMatrix4fv(uMVP, false, multiplicar(proj, vista));
      gl!.uniformMatrix4fv(uRot, false, rot);
      if (malha.indices) gl!.drawElements(gl!.TRIANGLES, contagem, gl!.UNSIGNED_INT, 0);
      else gl!.drawArrays(gl!.TRIANGLES, 0, contagem);
    }

    const acoesLocais: Acoes = {
      resetar: () => {
        rot = rotacaoX(-0.35);
        dist = distInicial;
        panX = 0;
        panY = 0;
        desenhar();
      },
    };
    registrarAcoes(acoesLocais);

    let arrastando = false;
    let ultimo = { x: 0, y: 0 };
    const aoPressionar = (e: PointerEvent) => {
      arrastando = true;
      ultimo = { x: e.clientX, y: e.clientY };
      canvas.setPointerCapture(e.pointerId);
    };
    const aoMover = (e: PointerEvent) => {
      if (!arrastando) return;
      const dx = e.clientX - ultimo.x;
      const dy = e.clientY - ultimo.y;
      ultimo = { x: e.clientX, y: e.clientY };
      if (e.shiftKey || (e.buttons & 2) !== 0) {
        const escala = (dist * 2 * Math.tan(fov / 2)) / canvas.clientHeight;
        panX += dx * escala;
        panY -= dy * escala;
      } else {
        rot = multiplicar(rotacaoY(dx * 0.008), multiplicar(rotacaoX(dy * 0.008), rot));
      }
      desenhar();
    };
    const aoSoltar = () => {
      arrastando = false;
    };
    const aoRolar = (e: WheelEvent) => {
      e.preventDefault();
      dist = Math.min(Math.max(dist * Math.exp(e.deltaY * 0.0012), raio * 0.15), distInicial * 6);
      desenhar();
    };
    const semMenu = (e: Event) => e.preventDefault();
    canvas.addEventListener('pointerdown', aoPressionar);
    canvas.addEventListener('pointermove', aoMover);
    canvas.addEventListener('pointerup', aoSoltar);
    canvas.addEventListener('pointercancel', aoSoltar);
    canvas.addEventListener('wheel', aoRolar, { passive: false });
    canvas.addEventListener('contextmenu', semMenu);
    const aoDuploClique = () => acoesLocais.resetar();
    canvas.addEventListener('dblclick', aoDuploClique);

    const observador = new ResizeObserver(() => desenhar());
    observador.observe(canvas);
    desenhar();

    return () => {
      observador.disconnect();
      canvas.removeEventListener('pointerdown', aoPressionar);
      canvas.removeEventListener('pointermove', aoMover);
      canvas.removeEventListener('pointerup', aoSoltar);
      canvas.removeEventListener('pointercancel', aoSoltar);
      canvas.removeEventListener('wheel', aoRolar);
      canvas.removeEventListener('contextmenu', semMenu);
      canvas.removeEventListener('dblclick', aoDuploClique);
      registrarAcoes(null);
      buffers.forEach((b) => gl.deleteBuffer(b));
      gl.deleteVertexArray(vao);
      gl.deleteProgram(programa);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    };
  }, [malha, registrarAcoes]);

  if (erroGl) {
    return <div className="flex-1 flex items-center justify-center text-red-300 text-sm p-6 text-center">{erroGl}</div>;
  }
  return <canvas ref={canvasRef} className="flex-1 w-full min-h-0 touch-none cursor-grab active:cursor-grabbing" />;
}

interface Visualizador3DProps {
  /** Endereço do arquivo no Storage (o mesmo gravado em exames_idoc.imagem_url). */
  arquivoUrl: string;
  titulo?: string;
  onFechar: () => void;
}

export function Visualizador3D({ arquivoUrl, titulo, onFechar }: Visualizador3DProps) {
  const [malha, setMalha] = useState<Malha | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const acoes = useRef<Acoes | null>(null);
  const registrarAcoes = useCallback((a: Acoes | null) => {
    acoes.current = a;
  }, []);

  useEffect(() => {
    let ativo = true;
    (async () => {
      try {
        const url = await urlAssinada(arquivoUrl);
        if (!url) throw new Error('Não foi possível abrir o arquivo.');
        const resposta = await fetch(url);
        if (!resposta.ok) throw new Error('Não foi possível baixar o arquivo.');
        const resultado = lerModelo3D(await resposta.arrayBuffer(), arquivoUrl);
        if (ativo) setMalha(resultado);
      } catch (e) {
        if (ativo) setErro(e instanceof Error ? e.message : 'Não foi possível abrir o modelo 3D.');
      }
    })();
    return () => {
      ativo = false;
    };
  }, [arquivoUrl]);

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onFechar();
    };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [onFechar]);

  const resetar = useCallback(() => acoes.current?.resetar(), []);

  return (
    <Modal rotulo="Visualizador 3D" className="fixed inset-0 z-[80] flex flex-col bg-slate-900">
      <div className="flex items-center justify-between gap-3 px-4 py-2.5 bg-slate-950 text-white">
        <div className="min-w-0">
          <div className="font-semibold truncate">{titulo ?? 'Modelo 3D'}</div>
          <div className="text-[13px] text-slate-400">
            Arraste para girar · Shift + arraste (ou botão direito) para mover · Roda para dar zoom · Duplo clique
            volta ao início
            {malha && ` · ${malha.triangulos.toLocaleString('pt-BR')} triângulos`}
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={resetar}
            disabled={!malha}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-sm font-semibold"
          >
            <RotateCcw size={18} /> Recentralizar
          </button>
          <button type="button" onClick={onFechar} className="p-2 rounded-lg hover:bg-slate-800" title="Fechar (Esc)">
            <X size={24} />
          </button>
        </div>
      </div>

      {erro ? (
        <div className="flex-1 flex items-center justify-center text-red-300 text-sm p-6 text-center">{erro}</div>
      ) : !malha ? (
        <div className="flex-1 flex items-center justify-center gap-2 text-slate-300 text-sm">
          <Loader2 size={22} className="animate-spin" /> Carregando modelo 3D...
        </div>
      ) : (
        <Cena malha={malha} registrarAcoes={registrarAcoes} />
      )}
    </Modal>
  );
}
