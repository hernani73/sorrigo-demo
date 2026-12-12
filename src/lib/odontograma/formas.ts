// Cores por status e contornos de raiz/coroa dos dentes.

import { FORMAS_DENTES, FORMAS_IMPLANTE as FORMAS_IMPLANTE_GERADAS } from './formas-dentes';

// Vermelho = a realizar, azul = realizado, verde = observado (padrão dos prontuários).
// Tons fortes e bem separados: o azul era marinho (#1e3a8a) e se confundia com o contorno
// escuro dos dentes.
export const COR_STATUS = {
  OBSERVADO: '#16a34a',
  PLANEJADO: '#dc2626',
  REALIZADO: '#2563eb',
} as const;

/** Raiz do dente tingida pelo status: cor forte por cima da imagem, sem misturar com o bege. */
export const OPACIDADE_TINTA_RAIZ = 0.55;
/** Dente só selecionado (sem procedimento): azul bem claro, para não parecer "realizado". */
export const COR_RAIZ_SELECIONADA = '#dbeafe';

// Contornos de raiz, coroa, faceta, canais e ápices (quadro 60x110, coroa para baixo) das
// imagens raiz-*.webp e coroa-*.webp de public/odontograma/, gerados com as mesmas curvas por
// scripts/odontograma-dentes/exportar.py. Servem para pintar a coroa, tingir a raiz e
// encaixar as marcações por cima da imagem. Superiores com a mesial à esquerda e inferiores
// à direita: o Dente.tsx gira/espelha por quadrante e a mesial fica voltada à linha média.
export const FORMAS_DENTE = FORMAS_DENTES;

export type TipoDente = keyof typeof FORMAS_DENTE;

// Implante por tamanho (molar, pré-molar, canino, incisivo, incisivo estreito): contorno da
// fixação, do pescoço transmucoso e do pilar, iguais às imagens implante-*.webp e pilar-*.webp.
export const FORMAS_IMPLANTE = FORMAS_IMPLANTE_GERADAS;
