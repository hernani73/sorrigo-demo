/** Tipos do editor de imagem (traços, regiões, ferramentas). */
import type { MascaraDente } from '@/lib/samDentes';

export type Ferramenta =
  | 'pincel' | 'marca' | 'linha' | 'seta' | 'retangulo' | 'elipse' | 'texto'
  // Completar dentes: modelo (marca o dente de referência), colar, laço (preenche falha) e conta-gotas.
  | 'modelo' | 'colar' | 'laco' | 'gota'
  // Clareamento automático de um dente, da arcada ou da imagem toda.
  | 'clarear';

export type FormaClareamento = 'elipse' | 'retangulo' | 'laco' | 'dente';

/** Região (em pixels da tela de edição) do dente usado como modelo. */
export interface Regiao {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Ponto {
  x: number;
  y: number;
}

export interface Traco {
  f: Ferramenta;
  cor: string;
  larg: number;
  opac: number;
  comp: GlobalCompositeOperation;
  preencher: boolean;
  pts: Ponto[];
  texto?: string;
  // Só para 'colar': dente modelo, escala (largura/altura), espelhar e suavização da borda.
  reg?: Regiao;
  sx?: number;
  sy?: number;
  flip?: boolean;
  suave?: number;
  // Só para 'clarear': formato da região, intensidade (0–1) e se ignora gengiva e lábio.
  forma?: FormaClareamento;
  forca?: number;
  soDentes?: boolean;
  sens?: number; // sensibilidade da detecção de dentes (0–1)
  // 'Um dente' com o MobileSAM: máscara do dente escolhido (quadro de análise) e sua caixa no canvas.
  mascara?: MascaraDente;
  caixa?: { x0: number; y0: number; x1: number; y1: number };
  ia?: boolean; // usa o mapa da IA de dentes (se houver) em vez da detecção só por cor
}
