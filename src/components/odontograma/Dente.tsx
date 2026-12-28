'use client';

import { memo } from 'react';
import Image from 'next/image';
import { RotateCcw } from 'lucide-react';
import { COR_RAIZ_SELECIONADA, COR_STATUS, FORMAS_DENTE, OPACIDADE_TINTA_RAIZ, FORMAS_IMPLANTE, type TipoDente } from '@/lib/odontograma/formas';
import { vizinhosNaTela } from '@/lib/odontograma/dentes';
import type { OutrosProcedimentos } from '@/lib/odontograma/analise';
import type { AlteracaoDental } from '@/lib/odontograma/alteracoes';
import type { MaterialCoroa, RestauracaoIndireta, Retentor, StatusClinico } from '@/lib/odontograma/regras';
import { acionavelPorTeclado } from '@/lib/teclado';

const NOMES_DENTES = [
  'incisivo-central',
  'incisivo-lateral',
  'canino',
  'primeiro-pre-molar',
  'segundo-pre-molar',
  'primeiro-molar',
  'segundo-molar',
  'terceiro-molar',
] as const;

/** Largura do quadro das imagens dos dentes (60x110) e da faixa central que ocupa a coluna. */
const LARGURA_QUADRO = 60;
const LARGURA_UTIL = 44;

/** Decíduos: só 5 posições por quadrante, e a 4 e a 5 são molares (não há pré-molar decíduo). */
const NOMES_DECIDUOS = [
  'incisivo-central',
  'incisivo-lateral',
  'canino',
  'primeiro-molar',
  'segundo-molar',
] as const;

/** Ponta de seta no ápice do canal: o path começa no ápice e segue até a câmara pulpar. */
function pontaDoCanal(d: string): string {
  const n = d.match(/-?\d+(?:\.\d+)?/g)?.map(Number) ?? [];
  if (n.length < 4) return '';
  const [x0, y0, x1, y1] = n as [number, number, number, number];
  let dx = x0 - x1;
  let dy = y0 - y1;
  const len = Math.hypot(dx, dy) || 1;
  dx /= len;
  dy /= len;
  // ponta no ápice (apontando para fora do canal), base 5 unidades para dentro
  const comp = 5;
  const larg = 3.2;
  const bx = x0 - dx * comp;
  const by = y0 - dy * comp;
  const f = (v: number) => v.toFixed(2);
  return `${f(x0 + dx * 1.5)},${f(y0 + dy * 1.5)} ${f(bx - dy * larg)},${f(by + dx * larg)} ${f(bx + dy * larg)},${f(by - dx * larg)}`;
}

let ctxTeste: CanvasRenderingContext2D | null | undefined;
const caminhos = new Map<string, Path2D>();
/** Diz se o ponto (no quadro 60x110 do dente) cai dentro do contorno SVG `d`. */
function pontoNoCaminho(d: string, x: number, y: number): boolean {
  if (ctxTeste === undefined) ctxTeste = document.createElement('canvas').getContext('2d');
  if (!ctxTeste) return false;
  let caminho = caminhos.get(d);
  if (!caminho) {
    caminho = new Path2D(d);
    caminhos.set(d, caminho);
  }
  return ctxTeste.isPointInPath(caminho, x, y);
}

export type FaceCor = 'Oclusal' | 'Vestibular' | 'Lingual' | 'Mesial' | 'Distal';

/** Marcadores a desenhar no dente (cada um com a sua cor). */
export interface VisualDente {
  extraido: boolean;
  implante: boolean;
  corImplante: string;
  canal: boolean;
  corCanal: string;
  pino: boolean;
  corPino: string;
  coroa: boolean;
  corCoroa: string;
  /** Coroa só planejada: material translúcido e contorno tracejado. */
  coroaPlanejada: boolean;
  materialCoroa: MaterialCoroa;
  /** Pilar protético visível sobre o implante (intermediário lançado ou coroa por cima). */
  pilar: boolean;
  /** Núcleo metálico fundido ou pino de fibra (null sem pino). */
  retentor: Retentor | null;
  pinoPlanejado: boolean;
  /** Inlay ou onlay (null sem restauração indireta). */
  indireta: RestauracaoIndireta | null;
  corIndireta: string;
  indiretaPlanejada: boolean;
  faceta: boolean;
  corFaceta: string;
  ortodontia: boolean;
  corOrtodontia: string;
  clareamento: boolean;
  corClareamento: string;
  raspagem: boolean;
  corGengiva: string;
  enxertoGengival: boolean;
  corEnxertoGengival: string;
  enxertoOsseo: boolean;
  corEnxertoOsseo: string;
  polpa: boolean;
  corPolpa: string;
  apice: boolean;
  corApice: string;
  componente: boolean;
  corComponente: string;
}

/** Tudo o que o desenho de um dente precisa saber, já calculado (só dados simples). */
export interface DadosDente {
  ausente: boolean;
  selecionado: boolean;
  /** Dente que ainda não nasceu ou já caiu pela idade, sem registro nem seleção. */
  naoErupcionado: boolean;
  protese?: { tipo: 'TOTAL' | 'PARCIAL'; status: StatusClinico; totalRealizada: boolean };
  ponte?: { status: StatusClinico };
  ausenteComImplante: boolean;
  marcadoAusente: boolean;
  extraidoRealizado: boolean;
  visual: VisualDente;
  corRaiz: string;
  /** Cor do X de extração. */
  corX: string | null;
  cores: Record<FaceCor, string>;
  ligaEsquerda: boolean;
  ligaDireita: boolean;
  ligaBaseEsq: boolean;
  ligaBaseDir: boolean;
  outros: OutrosProcedimentos | null;
  alteracoes: AlteracaoDental[];
  /** O número aparece neste dente (e não só no de cima da mesma posição). */
  numeroProprioNaLinha: boolean;
  /** Texto do número na tela. Posição trocada à mão: só o dígito da posição (muda a aparência, não o número). */
  rotulo: string;
}

export interface MenuDentePedido {
  permNumero: number;
  decNumero: number | null;
  ativoAtual: number;
  ausente: boolean;
  x: number;
  y: number;
}

/** Ações do dente; a identidade é estável entre renders. */
export interface AcoesDente {
  selecionar: (numero: number) => void;
  alternarFace: (numero: number, face: string) => void;
  restaurarAusente: (numero: number) => void;
  abrirMenu: (pedido: MenuDentePedido) => void;
  /** Clique na raiz: abre o painel de canal / pino / núcleo. */
  abrirRaiz: (numero: number, x: number, y: number) => void;
}

interface DenteProps {
  numero: number;
  isInferior: boolean;
  permNumero: number;
  decNumero: number | null;
  d: DadosDente;
  /** JSON de `d`: o dente só é redesenhado quando muda. */
  chave: string;
  acoes: AcoesDente;
}

function DenteBase({ numero, isInferior, permNumero, decNumero, d, acoes }: DenteProps) {
    const isDeciduo = numero >= 51;
    const { ausente, protese, ponte, ausenteComImplante, marcadoAusente, extraidoRealizado, visual, corRaiz } = d;
    const isDenteSelecionado = d.selecionado;

    const abrirMenuContexto = (e: React.MouseEvent) => {
      e.preventDefault();
      acoes.abrirMenu({
        permNumero,
        decNumero,
        ativoAtual: numero,
        ausente,
        x: e.clientX,
        y: e.clientY,
      });
    };

    if (d.naoErupcionado) {
      return (
        <div
          onClick={() => acoes.selecionar(numero)}
          {...acionavelPorTeclado(() => acoes.selecionar(numero))}
          onContextMenu={abrirMenuContexto}
          title={`Dente ${numero} (Não erupcionado / esfoliado pela idade — clique para selecionar)`}
          className="flex flex-col items-center justify-center w-full min-h-[140px] baixa:min-h-[88px] opacity-30 hover:opacity-70 cursor-pointer transition"
        >
          <span className="text-[13px] font-semibold text-slate-600">
            {d.rotulo}
          </span>
        </div>
      );
    }

    // Prótese total realizada: os dentes naturais dão lugar aos dentes da prótese.
    const dentaduraRealizada = protese?.totalRealizada === true;

    // Ausente com implante, ponte ou prótese: usa o mesmo desenho dos demais dentes
    // (vista oclusal + implante ou dente artificial), só com o número riscado.
    const semRaiz = ausente || dentaduraRealizada;

    if (ausente && !ausenteComImplante) {
      const visualAusente = visual;
      return (
        <div
          onClick={() => acoes.selecionar(numero)}
          {...acionavelPorTeclado(() => acoes.selecionar(numero))}
          onContextMenu={abrirMenuContexto}
          title={
            marcadoAusente
              ? `Área edêntula (Região ${numero}) - Clique para selecionar`
              : `Dente ${numero} extraído - Clique para selecionar`
          }
          className={`flex flex-col items-center justify-between w-full min-h-[140px] baixa:min-h-[88px] p-0.5 rounded border border-dashed cursor-pointer transition ${
            isDenteSelecionado
              ? 'border-violet-500 bg-transparent ring-2 ring-violet-300/70'
              : 'border-slate-400 bg-white/40 hover:border-blue-400 hover:bg-blue-50/60'
          }`}
        >
          {!isInferior && (
            <span
              className={`text-xs font-bold ${
                isDenteSelecionado ? 'text-slate-700' : 'text-slate-600 line-through'
              }`}
            >
              {d.rotulo}
            </span>
          )}

          {visualAusente.implante || visualAusente.coroa ? (
            <svg
              viewBox="0 0 60 90"
              className={`w-full max-w-[34px] baixa:max-w-[22px] h-auto ${isInferior ? 'rotate-180' : ''}`}
            >
              {visualAusente.implante && (
                <g>
                  <rect
                    x="23"
                    y="40"
                    width="14"
                    height="10"
                    fill={visualAusente.corImplante}
                    fillOpacity="0.75"
                    stroke={visualAusente.corImplante}
                    strokeWidth="1.8"
                  />
                  <path
                    d="M21,12 L39,12 L37,40 L23,40 Z"
                    fill={visualAusente.corImplante}
                    fillOpacity="0.45"
                    stroke={visualAusente.corImplante}
                    strokeWidth="2"
                  />
                  <line x1="20" y1="17" x2="40" y2="17" stroke={visualAusente.corImplante} strokeWidth="2" />
                  <line x1="20" y1="23" x2="40" y2="23" stroke={visualAusente.corImplante} strokeWidth="2" />
                  <line x1="21" y1="29" x2="39" y2="29" stroke={visualAusente.corImplante} strokeWidth="2" />
                  <line x1="22" y1="35" x2="38" y2="35" stroke={visualAusente.corImplante} strokeWidth="2" />
                </g>
              )}

              {visualAusente.coroa && (
                <path
                  d="M14,48 C12,64 15,81 24,83 L36,83 C45,81 48,64 46,48 C35,51 25,51 14,48 Z"
                  fill={visualAusente.corCoroa}
                  stroke={visualAusente.corCoroa}
                  strokeWidth="3"
                  strokeLinejoin="round"
                />
              )}
            </svg>
          ) : !extraidoRealizado ? (
            <div className="my-auto text-[13px] font-semibold text-slate-600">Aus.</div>
          ) : (
            // X no lugar do dente extraído (exodontia realizada)
            <svg
              viewBox="0 0 60 90"
              aria-label="Dente ausente"
              className="w-full max-w-[34px] baixa:max-w-[22px] h-auto my-auto"
            >
              <g stroke={COR_STATUS.REALIZADO} strokeWidth="5" strokeLinecap="round">
                <line x1="12" y1="14" x2="48" y2="76" />
                <line x1="48" y1="14" x2="12" y2="76" />
              </g>
            </svg>
          )}

          {marcadoAusente ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                acoes.restaurarAusente(numero);
              }}
              title={`Restaurar dente ${numero} no mapa`}
              className="text-slate-500 hover:text-blue-700"
            >
              <RotateCcw size={15} />
            </button>
          ) : (
            // Ausente por extração realizada: volta se a extração deixar de ser "Realizado".
            <span className="h-3" aria-hidden />
          )}

          {isInferior && (
            <span
              className={`text-xs font-bold ${
                isDenteSelecionado ? 'text-slate-700' : 'text-slate-600 line-through'
              }`}
            >
              {d.rotulo}
            </span>
          )}
        </div>
      );
    }

    const unidade = numero % 10;
    const quadrante = Math.floor(numero / 10);

    // Um desenho anatômico por posição, arcada e dentição (ex.: 'primeiro-molar-inf',
    // 'deciduo-canino-sup', 'deciduo-segundo-molar-inf').
    const arcada = quadrante === 1 || quadrante === 2 || quadrante === 5 || quadrante === 6 ? 'sup' : 'inf';

    const isAnterior = unidade <= 3;
    const isDireita = quadrante === 1 || quadrante === 4 || quadrante === 5 || quadrante === 8;

    const faceTopo = isInferior ? 'Lingual' : 'Vestibular';
    const faceBase = isInferior ? 'Vestibular' : 'Lingual';
    const faceEsquerda = isDireita ? 'Distal' : 'Mesial';
    const faceDireita = isDireita ? 'Mesial' : 'Distal';
    const faceCentro = 'Oclusal';


    // Dente extraído com implante: só o implante (e a coroa, se houver uma lançada).
    const mostrarCoroa = !(ausenteComImplante && !visual.coroa && !protese);

    // O quadro tem 60 unidades de largura, mas nenhum dente passa de 42 (o 2º molar decíduo
    // inferior; o 1º molar permanente inferior tem 40,8). Por isso só a faixa central de
    // LARGURA_UTIL unidades ocupa a coluna e as margens transparentes do quadro passam por
    // baixo das colunas vizinhas. A escala é a mesma para todos os dentes (nada é deformado),
    // e o molar quase encosta no vizinho. O tamanho final vem da largura da coluna, que o
    // OdontogramaSVG limita.
    // Mesma moldura para decíduo e permanente: o contorno do decíduo já é menor dentro do quadro,
    // e assim trocar a dentição de uma posição não desloca o dente, o número nem as faces.

    const tipoImagem: TipoDente = isDeciduo
      ? `deciduo-${NOMES_DECIDUOS[unidade - 1]}-${arcada}`
      : `${NOMES_DENTES[unidade - 1]}-${arcada}`;
    // Contornos de raiz e coroa, com canais, ápices e faceta encaixados no próprio dente.
    const forma = FORMAS_DENTE[tipoImagem];
    const mostrarRaiz = !visual.implante && !semRaiz;
    const formaImplante = FORMAS_IMPLANTE[forma.implante];
    const tracejado = (planejado: boolean) => (planejado ? '2.4 1.6' : undefined);
    // Raiz tingida pelo status dos procedimentos do dente (ou azul claro quando selecionado).
    const corTintaRaiz = corRaiz === '#f8fafc' ? null : corRaiz;

    const diagramaAnatomico = (
      <div
        onClick={() => acoes.selecionar(numero)}
        {...acionavelPorTeclado(() => acoes.selecionar(numero))}
        title={
          isDeciduo
            ? `Dente Decíduo ${numero} (Clique para selecionar)`
            : `Dente ${numero} (Clique para selecionar)`
        }
        // Só a faixa do dente recebe o clique: as margens do quadro ficam por cima dos vizinhos.
        className="relative shrink-0 pointer-events-none transition-transform hover:scale-105"
        style={{ width: `${(LARGURA_QUADRO / LARGURA_UTIL) * 100}%` }}
      >
        <div
          aria-hidden
          className="absolute inset-y-0 z-10 pointer-events-auto cursor-pointer"
          // Clique dentro do contorno da raiz abre o painel de canal, pino e núcleo; fora dela,
          // o clique segue para o quadro e seleciona o dente.
          onClick={(e) => {
            if (!mostrarRaiz || isDeciduo) return;
            const quadro = e.currentTarget.nextElementSibling as HTMLElement | null;
            if (!quadro) return;
            const r = quadro.getBoundingClientRect();
            let x = ((e.clientX - r.left) / r.width) * 60;
            let y = ((e.clientY - r.top) / r.height) * 110;
            if (isInferior) {
              x = 60 - x;
              y = 110 - y;
            }
            if (isDireita) x = 60 - x;
            if (pontoNoCaminho(forma.raiz, x, y)) {
              e.stopPropagation();
              acoes.abrirRaiz(numero, e.clientX, e.clientY);
            }
          }}
          title={mostrarRaiz && !isDeciduo ? 'Clique na raiz para canal, pino ou núcleo' : undefined}
          style={{
            left: `${((LARGURA_QUADRO - LARGURA_UTIL) / 2 / LARGURA_QUADRO) * 100}%`,
            right: `${((LARGURA_QUADRO - LARGURA_UTIL) / 2 / LARGURA_QUADRO) * 100}%`,
          }}
        />
        {/* Imagens dos dentes (raster) com uma camada vetorial por cima para as marcações.
            O quadro é 60x110 nas duas camadas, então os contornos coincidem. */}
        <div
          className={`relative w-full aspect-[60/110] ${isInferior ? 'rotate-180' : ''} ${
            isDireita ? '-scale-x-100' : ''
          }`}
        >
          {mostrarRaiz && (
            <Image
              src={`/odontograma/raiz-${tipoImagem}.webp`}
              alt=""
              width={60}
              height={110}
              unoptimized
              draggable={false}
              className="absolute inset-0 w-full h-full select-none"
            />
          )}
          {visual.implante && (
            <Image
              src={`/odontograma/implante-${forma.implante}.webp`}
              alt=""
              width={60}
              height={110}
              unoptimized
              draggable={false}
              className="absolute inset-0 w-full h-full select-none"
            />
          )}
          {visual.implante && visual.pilar && (
            <Image
              src={`/odontograma/pilar-${forma.implante}.webp`}
              alt=""
              width={60}
              height={110}
              unoptimized
              draggable={false}
              className="absolute inset-0 w-full h-full select-none"
            />
          )}
          {mostrarCoroa && (
            <Image
              src={`/odontograma/coroa-${tipoImagem}.webp`}
              alt=""
              width={60}
              height={110}
              unoptimized
              draggable={false}
              className="absolute inset-0 w-full h-full select-none"
            />
          )}

          <svg viewBox="0 0 60 110" className="absolute inset-0 w-full h-full pointer-events-none">
            <defs>
              <clipPath id={`clip-coroa-vest-${numero}`}>
                <path d={forma.coroa} />
              </clipPath>
            </defs>
            {mostrarRaiz && corTintaRaiz && (
              <path
                d={forma.raiz}
                fill={corTintaRaiz}
                // Seleção: tom claro misturado ao dente. Status: cor forte por cima, sem
                // "multiply" (misturado ao bege, vermelho, azul e verde viravam tons barrentos).
                fillOpacity={corTintaRaiz === COR_RAIZ_SELECIONADA ? 0.9 : OPACIDADE_TINTA_RAIZ}
                style={corTintaRaiz === COR_RAIZ_SELECIONADA ? { mixBlendMode: 'multiply' } : undefined}
              />
            )}

            {visual.implante && (
              // O implante é preenchido com a cor do status (azul realizado, vermelho a realizar,
              // verde observado), para não depender só do contorno fino.
              <g fill={visual.corImplante} stroke={visual.corImplante} strokeLinejoin="round">
                <path d={formaImplante.contorno} fillOpacity="0.5" strokeWidth="1.4" />
                <path d={formaImplante.colar} fillOpacity="0.8" strokeWidth="2.4" />
                {visual.pilar && !visual.coroa && (
                  <path d={formaImplante.pilar} fillOpacity="0.65" strokeWidth="1.2" />
                )}
              </g>
            )}

            {visual.enxertoOsseo && (
              <g fill={visual.corEnxertoOsseo}>
                {[[11, 22], [49, 22], [9, 34], [51, 34], [11, 46], [49, 46], [14, 57], [46, 57], [30, 6]].map(
                  ([cx, cy]) => (
                    <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="2.8" />
                  )
                )}
              </g>
            )}

            {visual.enxertoGengival && (
              <path
                d={isDeciduo ? 'M9,66 Q30,74 51,66' : 'M8,62 Q30,71 52,62'}
                fill="none"
                stroke={visual.corEnxertoGengival}
                strokeWidth="6"
                strokeOpacity="0.85"
                strokeLinecap="round"
              />
            )}

            {visual.raspagem && (
              <path
                d={isDeciduo ? 'M11,68 Q30,74 49,68' : 'M10,64 Q30,70 50,64'}
                fill="none"
                stroke={visual.corGengiva}
                strokeWidth="3"
                strokeDasharray="4 3"
                strokeLinecap="round"
              />
            )}

            {/* Núcleo metálico fundido (peça única) ou pino de fibra de vidro com núcleo de resina,
                no canal principal. Vêm antes da coroa: a coroa protética cobre o núcleo. */}
            {visual.retentor && !visual.implante && (
              <g opacity={visual.pinoPlanejado ? 0.6 : 1} strokeLinejoin="round">
                {visual.retentor.tipo === 'metalico' ? (
                  <path
                    d={forma.nucleoMetalico}
                    fill="url(#odonto-metal-fundido)"
                    stroke={visual.corPino}
                    strokeWidth="0.9"
                    strokeDasharray={tracejado(visual.pinoPlanejado)}
                  />
                ) : (
                  <>
                    {visual.retentor.nucleo && (
                      <path
                        d={forma.nucleo}
                        fill="url(#odonto-resina-nucleo)"
                        stroke={visual.corPino}
                        strokeWidth="0.7"
                        strokeDasharray={tracejado(visual.pinoPlanejado)}
                      />
                    )}
                    <path
                      d={forma.pino}
                      fill="url(#odonto-fibra)"
                      stroke={visual.corPino}
                      strokeWidth="0.7"
                      strokeDasharray={tracejado(visual.pinoPlanejado)}
                    />
                    <g stroke="#97a1aa" strokeWidth="0.35" fill="none">
                      {forma.fibras.map((f) => (
                        <path key={f} d={f} />
                      ))}
                    </g>
                  </>
                )}
              </g>
            )}

            {/* Inlay: caixa oclusal, escondida pelo esmalte na vista vestibular (projeção tracejada).
                Onlay: a caixa e as cúspides vestibulares recobertas, com o degrau do preparo. */}
            {visual.indireta && mostrarCoroa && !visual.coroa && (
              <g opacity={visual.indiretaPlanejada ? 0.65 : 1}>
                <path
                  d={forma.inlay}
                  fill={`url(#odonto-${visual.indireta.material})`}
                  fillOpacity="0.6"
                  stroke={visual.corIndireta}
                  strokeWidth="0.8"
                  strokeDasharray="2 1.4"
                />
                {visual.indireta.tipo === 'onlay' && (visual.indireta.mesial || visual.indireta.distal) && (
                  <g clipPath={`url(#clip-coroa-vest-${numero})`}>
                    <g filter="url(#odonto-chanfro)" fill={`url(#odonto-${visual.indireta.material})`}>
                      {visual.indireta.mesial && <path d={forma.onlay.mesial} />}
                      {visual.indireta.distal && <path d={forma.onlay.distal} />}
                    </g>
                    <g
                      stroke={visual.corIndireta}
                      strokeWidth="1.3"
                      fill="none"
                      strokeLinecap="round"
                      strokeDasharray={tracejado(visual.indiretaPlanejada)}
                    >
                      {visual.indireta.mesial && <path d={forma.degrau.mesial} />}
                      {visual.indireta.distal && <path d={forma.degrau.distal} />}
                    </g>
                  </g>
                )}
              </g>
            )}

            {/* Coroa protética: material (porcelana/zircônia, metalocerâmica, ouro ou provisória)
                com brilho vítreo; o status fica no contorno e na margem cervical. */}
            {mostrarCoroa && visual.coroa && (
              <g strokeLinejoin="round">
                <g opacity={visual.coroaPlanejada ? 0.6 : 1}>
                  <path
                    d={forma.coroa}
                    fill={`url(#odonto-coroa-${visual.materialCoroa === 'metaloceramica' ? 'porcelana' : visual.materialCoroa})`}
                  />
                  {visual.materialCoroa !== 'provisoria' && (
                    <path d={forma.brilho} fill="url(#odonto-brilho)" opacity={visual.materialCoroa === 'ouro' ? 0.7 : 1} />
                  )}
                  {visual.materialCoroa === 'metaloceramica' && (
                    // colar metálico na cervical
                    <path d={forma.margem} fill="none" stroke="#5f656c" strokeWidth="3.2" strokeLinecap="round" />
                  )}
                </g>
                <path
                  d={forma.coroa}
                  fill={visual.corCoroa}
                  fillOpacity="0.4"
                  stroke={visual.corCoroa}
                  strokeWidth="2.2"
                  strokeDasharray={tracejado(visual.coroaPlanejada)}
                />
                <path d={forma.margem} fill="none" stroke={visual.corCoroa} strokeWidth="2" strokeLinecap="round" />
              </g>
            )}

            {mostrarCoroa && visual.clareamento && !visual.coroa && (
              <path d={forma.coroa} fill="#fef9c3" fillOpacity="0.45" />
            )}

            {visual.faceta && (
              <path
                d={forma.faceta}
                fill={visual.corFaceta}
                fillOpacity="0.4"
                stroke={visual.corFaceta}
                strokeWidth="1.8"
                strokeLinejoin="round"
              />
            )}

            {visual.clareamento && (
              <path
                d="M45,70 L46.6,74.4 L51,76 L46.6,77.6 L45,82 L43.4,77.6 L39,76 L43.4,74.4 Z"
                fill={visual.corClareamento}
              />
            )}

            {visual.canal && !visual.implante && (
              <g strokeLinecap="round" strokeLinejoin="round" fill="none">
                {forma.canais.map((canal) => {
                  const ponta = pontaDoCanal(canal);
                  return (
                    <g key={canal}>
                      {/* halo branco fino por baixo: a cor se destaca da raiz */}
                      <path d={canal} stroke="#ffffff" strokeWidth="4.6" strokeOpacity="0.85" />
                      <path d={canal} stroke={visual.corCanal} strokeWidth="2.6" />
                      {/* ponta de seta no ápice, como no EasyDental */}
                      <polygon
                        points={ponta}
                        fill={visual.corCanal}
                        stroke="#ffffff"
                        strokeWidth="1"
                        strokeOpacity="0.85"
                        paintOrder="stroke"
                      />
                    </g>
                  );
                })}
              </g>
            )}

            {visual.polpa && (
              <circle cx="30" cy="77" r="4.5" fill={visual.corPolpa} stroke="#ffffff" strokeWidth="1" />
            )}

            {visual.apice &&
              forma.apices.map(([cx, cy]) => (
                <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="4.5" fill="none" stroke={visual.corApice} strokeWidth="2.2" />
              ))}

            {visual.componente && (
              <rect x="25" y="60" width="10" height="9" rx="1.5" fill={visual.corComponente} stroke="#ffffff" strokeWidth="0.8" />
            )}

            {visual.ortodontia && (
              <g>
                <line x1="4" y1="82" x2="56" y2="82" stroke={visual.corOrtodontia} strokeWidth="2" />
                <rect
                  x="24"
                  y="76"
                  width="12"
                  height="12"
                  rx="2"
                  fill={visual.corOrtodontia}
                  stroke="#ffffff"
                  strokeWidth="1.2"
                />
              </g>
            )}

            {visual.extraido &&
              !dentaduraRealizada &&
              !(ausente && (ponte !== undefined || protese !== undefined)) && (
              <g
                stroke={d.corX ?? COR_STATUS.PLANEJADO}
                strokeWidth="4.5"
                strokeLinecap="round"
              >
                <line x1="12" y1="16" x2="48" y2="96" />
                <line x1="48" y1="16" x2="12" y2="96" />
              </g>
            )}
          </svg>
        </div>
      </div>
    );

    const corFaceCentral = d.cores[faceCentro];

    const larguraMaximaOclusal = 'max-w-[38px] baixa:max-w-[26px]';

    // Vista oclusal no estilo do EasyDental: oval cinza-claro com um retângulo no
    // centro e as 5 faces clicáveis (4 trapézios + centro), coloridas quando há
    // procedimento. Quadro 100x84 (proporção 26x22 px).
    const centro = { x: 28, y: 26, w: 44, h: 32 };
    const cx2 = centro.x + centro.w;
    const cy2 = centro.y + centro.h;

    const propsFace = (face: string, cor = d.cores[face as FaceCor]) => ({
      fill: cor === '#ffffff' ? '#ffffff' : cor,
      fillOpacity: cor === '#ffffff' ? 1 : 0.8,
      stroke: '#c4c4c4',
      strokeWidth: 3.5,
      strokeLinejoin: 'round' as const,
      className: 'cursor-pointer hover:fill-sky-200 hover:[fill-opacity:1]',
      onClick: () => acoes.alternarFace(numero, face),
    });

    const diagramaOclusal = (
      <div
        className={`relative w-[85%] ${larguraMaximaOclusal} aspect-[100/84] cursor-pointer transition-transform hover:scale-110`}
      >
        <svg viewBox="-3 -3 106 90" className="absolute inset-0 w-full h-full overflow-visible">
          <defs>
            <clipPath id={`clip-dente-${numero}`}>
              <ellipse cx="50" cy="42" rx="50" ry="42" />
            </clipPath>
          </defs>

          <g clipPath={`url(#clip-dente-${numero})`}>
            <polygon points={`0,0 100,0 ${cx2},${centro.y} ${centro.x},${centro.y}`} {...propsFace(faceTopo)}>
              <title>{`Dente ${numero} - ${faceTopo}`}</title>
            </polygon>
            <polygon points={`${centro.x},${cy2} ${cx2},${cy2} 100,84 0,84`} {...propsFace(faceBase)}>
              <title>{`Dente ${numero} - ${faceBase}`}</title>
            </polygon>
            <polygon points={`0,0 ${centro.x},${centro.y} ${centro.x},${cy2} 0,84`} {...propsFace(faceEsquerda)}>
              <title>{`Dente ${numero} - ${faceEsquerda}`}</title>
            </polygon>
            <polygon points={`${cx2},${centro.y} 100,0 100,84 ${cx2},${cy2}`} {...propsFace(faceDireita)}>
              <title>{`Dente ${numero} - ${faceDireita}`}</title>
            </polygon>
            <rect
              x={centro.x}
              y={centro.y}
              width={centro.w}
              height={centro.h}
              rx={6}
              {...propsFace(faceCentro, corFaceCentral)}
            >
              <title>
                {isAnterior ? `Dente ${numero} - Incisal (${faceCentro})` : `Dente ${numero} - ${faceCentro}`}
              </title>
            </rect>
          </g>

          {/* contorno externo */}
          <ellipse
            cx="50"
            cy="42"
            rx="50"
            ry="42"
            fill="none"
            stroke="#c4c4c4"
            strokeWidth="4"
            className="pointer-events-none"
          />

          {visual.implante && !visual.coroa && (
            <circle
              cx="50"
              cy="42"
              r="24"
              fill="none"
              stroke={visual.corImplante}
              strokeWidth="5"
              className="pointer-events-none"
            />
          )}
        </svg>
      </div>
    );

    // Número do dente: sempre visível, em negrito e com bom contraste
    const classeNumero = `text-[14px] baixa:text-[12px] font-semibold leading-none ${
      isDenteSelecionado
        ? 'text-slate-700 font-bold'
        : isDeciduo
        ? 'text-marca-700'
        : 'text-slate-400'
    }`;

    // Faixa da ponte na altura das coroas, ligando aos dentes vizinhos da mesma ponte.
    const [vizinhoEsq, vizinhoDir] = vizinhosNaTela(numero);
    const { ligaEsquerda, ligaDireita, ligaBaseEsq, ligaBaseDir } = d;
    // Na linha média (ex.: 11|21) há o separador entre os quadrantes: a faixa avança mais.
    const cruzaLinhaMedia = (vizinho?: number) =>
      vizinho !== undefined && Math.floor(vizinho / 10) !== Math.floor(numero / 10);
    const classeEsquerda = !ligaEsquerda
      ? 'left-[12%] rounded-l-full'
      : cruzaLinhaMedia(vizinhoEsq)
      ? '-left-[12px]'
      : '-left-[5px]';
    const classeDireita = !ligaDireita
      ? 'right-[12%] rounded-r-full'
      : cruzaLinhaMedia(vizinhoDir)
      ? '-right-[12px]'
      : '-right-[5px]';

    // Base rosa da prótese total / parcial removível, na altura da gengiva.
    const classeBaseEsq = !ligaBaseEsq
      ? 'left-[6%] rounded-l-full'
      : cruzaLinhaMedia(vizinhoEsq)
      ? '-left-[12px]'
      : '-left-[5px]';
    const classeBaseDir = !ligaBaseDir
      ? 'right-[6%] rounded-r-full'
      : cruzaLinhaMedia(vizinhoDir)
      ? '-right-[12px]'
      : '-right-[5px]';

    const outros = d.outros;

    const anatomicoComPonte = (
      <div className="relative w-full flex justify-center">
        {protese && (
          <div
            aria-hidden
            title={protese.tipo === 'TOTAL' ? 'Prótese total' : 'Prótese parcial removível'}
            className={`absolute h-[13%] pointer-events-none border-y-2 ${
              isInferior ? 'top-[31%]' : 'top-[56%]'
            } ${classeBaseEsq} ${classeBaseDir}`}
            style={{ backgroundColor: '#fbcfe8', borderColor: COR_STATUS[protese.status] }}
          />
        )}
        {ponte && (
          <div
            aria-hidden
            title="Ponte / prótese fixa"
            className={`absolute h-[12%] pointer-events-none ${
              isInferior ? 'top-[19%]' : 'top-[69%]'
            } ${classeEsquerda} ${classeDireita}`}
            style={{ backgroundColor: COR_STATUS[ponte.status] }}
          />
        )}
        <div className="relative w-full flex justify-center">{diagramaAnatomico}</div>
      </div>
    );

    // Bolinha de "outros procedimentos" e botão de restaurar dente marcado como ausente.
    const indicadoresDoDente = (
      <>
        {d.alteracoes.length > 0 && (
          <span
            title={`Alteração no dente ${numero}:\n• ${d.alteracoes.map((a) => a.nome).join('\n• ')}`}
            className="text-[9px] leading-none font-bold text-amber-800 bg-amber-100 border border-amber-400 rounded px-0.5 py-px shrink-0"
          >
            {d.alteracoes.map((a) => a.sigla).join(' ')}
          </span>
        )}
        {outros && (
          <span
            title={`Outros procedimentos no dente ${numero}:\n• ${outros.nomes.join('\n• ')}`}
            className="w-1.5 h-1.5 rounded-full shrink-0"
            style={{ backgroundColor: COR_STATUS[outros.status] }}
          />
        )}
        {ausenteComImplante && marcadoAusente && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              acoes.restaurarAusente(numero);
            }}
            title={`Restaurar dente ${numero} no mapa`}
            className="text-slate-400 hover:text-blue-700"
          >
            <RotateCcw size={13} />
          </button>
        )}
      </>
    );

    const numeroDoDente = (
      <span className="inline-flex items-center gap-0.5">
        <span
          title={
            ausenteComImplante || dentaduraRealizada ? `Dente ${numero} ausente` : `Dente ${numero}`
          }
          className={`${classeNumero} ${ausenteComImplante || dentaduraRealizada ? 'line-through' : ''}`}
        >
          {d.rotulo}
        </span>
        {indicadoresDoDente}
      </span>
    );

    // Uma só linha de números, entre as arcadas: ver numeroProprioNaLinha em dadosDoDente.
    const { numeroProprioNaLinha } = d;

    return (
      <div
        onContextMenu={abrirMenuContexto}
        className={`relative flex flex-col items-center w-full py-0.5 baixa:py-0 rounded-md border transition ${isDenteSelecionado ? 'border-violet-500 ring-2 ring-violet-300/70' : 'border-transparent'}`}
      >
        {!isInferior ? (
          <>
            {anatomicoComPonte}
            <div className="mt-0.5 w-full flex justify-center">{diagramaOclusal}</div>
            <span className="mt-0.5">{numeroDoDente}</span>
          </>
        ) : (
          <>
            {!numeroProprioNaLinha && (
              // Sem número próprio (o da linha de cima vale): só os avisos (bolinha / restaurar), sem ocupar altura.
              <span className="h-0 overflow-visible -translate-y-2 flex items-center">
                {indicadoresDoDente}
              </span>
            )}
            <div className="mb-0.5 w-full flex justify-center">{diagramaOclusal}</div>
            {anatomicoComPonte}
            {numeroProprioNaLinha && (
              // Dentição diferente da arcada de cima nesta posição: o número vai embaixo do dente,
              // por cima do ápice (sem reservar uma faixa só para ele em todas as colunas).
              <span className="absolute inset-x-0 bottom-0 z-20 flex justify-center">
                <span className="px-0.5 rounded bg-white/80">{numeroDoDente}</span>
              </span>
            )}
          </>
        )}
      </div>
    );
}

/** Um dente do odontograma (vista anatômica + oclusal). Só redesenha quando os seus dados mudam. */
export const Dente = memo(
  DenteBase,
  (a, b) =>
    a.chave === b.chave &&
    a.numero === b.numero &&
    a.isInferior === b.isInferior &&
    a.permNumero === b.permNumero &&
    a.decNumero === b.decNumero &&
    a.acoes === b.acoes
);
