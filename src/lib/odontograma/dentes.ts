// Posições, arcadas e cronologia dos dentes (sem React): regras puras do odontograma.

export const PERM_SUP_DIR = Array.of(18, 17, 16, 15, 14, 13, 12, 11);
export const PERM_SUP_ESQ = Array.of(21, 22, 23, 24, 25, 26, 27, 28);
export const PERM_INF_DIR = Array.of(48, 47, 46, 45, 44, 43, 42, 41);
export const PERM_INF_ESQ = Array.of(31, 32, 33, 34, 35, 36, 37, 38);

export const DEC_SUP_DIR = Array.of(55, 54, 53, 52, 51);
export const DEC_SUP_ESQ = Array.of(61, 62, 63, 64, 65);
export const DEC_INF_DIR = Array.of(85, 84, 83, 82, 81);
export const DEC_INF_ESQ = Array.of(71, 72, 73, 74, 75);

export interface PosicaoDente {
  permNumero: number;
  decNumero: number | null;
}

/** Lado direito: array do permanente vem em 8 unidades (8→1), do decíduo em 5 (5→1) alinhadas ao final. */
export function zipArcoDireita(perm: number[], dec: number[]): PosicaoDente[] {
  return perm.map((permNumero, i) => {
    const offset = i - (perm.length - dec.length);
    return { permNumero, decNumero: offset >= 0 ? dec[offset] : null };
  });
}

/** Lado esquerdo: array do permanente vem em 8 unidades (1→8), do decíduo em 5 (1→5) alinhadas ao início. */
export function zipArcoEsquerda(perm: number[], dec: number[]): PosicaoDente[] {
  return perm.map((permNumero, i) => ({
    permNumero,
    decNumero: i < dec.length ? dec[i] : null,
  }));
}

export const POS_SUP_DIR = zipArcoDireita(PERM_SUP_DIR, DEC_SUP_DIR);
export const POS_SUP_ESQ = zipArcoEsquerda(PERM_SUP_ESQ, DEC_SUP_ESQ);
export const POS_INF_DIR = zipArcoDireita(PERM_INF_DIR, DEC_INF_DIR);
export const POS_INF_ESQ = zipArcoEsquerda(PERM_INF_ESQ, DEC_INF_ESQ);

// Ordem dos dentes na tela, da esquerda para a direita, por arcada.
export const ARCADAS_EM_ORDEM = [
  [...PERM_SUP_DIR, ...PERM_SUP_ESQ],
  [...PERM_INF_DIR, ...PERM_INF_ESQ],
  [...DEC_SUP_DIR, ...DEC_SUP_ESQ],
  [...DEC_INF_DIR, ...DEC_INF_ESQ],
];

export const SEXTANTES: Record<string, number[]> = {
  s1: [18, 17, 16, 15, 14],
  s2: [13, 12, 11, 21, 22, 23],
  s3: [24, 25, 26, 27, 28],
  s4: [34, 35, 36, 37, 38],
  s5: [43, 42, 41, 31, 32, 33],
  s6: [48, 47, 46, 45, 44],
};

export function vizinhosNaTela(dente: number): [number | undefined, number | undefined] {
  const arcada = ARCADAS_EM_ORDEM.find((a) => a.includes(dente));
  if (!arcada) return [undefined, undefined];
  const i = arcada.indexOf(dente);
  return [arcada[i - 1], arcada[i + 1]];
}

export function calcularCronologiaPorIdade(dataNascimento?: string | null) {
  if (!dataNascimento) {
    return {
      modoInicial: 'PERMANENTE' as const,
      idadeAnos: null as number | null,
      denteVisivelNaIdade: () => true,
    };
  }

  const nasc = new Date(dataNascimento + 'T12:00:00');
  if (Number.isNaN(nasc.getTime())) {
    return {
      modoInicial: 'PERMANENTE' as const,
      idadeAnos: null as number | null,
      denteVisivelNaIdade: () => true,
    };
  }

  const hoje = new Date();
  const idadeAnos = (hoje.getTime() - nasc.getTime()) / (1000 * 60 * 60 * 24 * 365.25);

  const modoInicial: 'PERMANENTE' | 'DECIDUA' | 'MISTA' =
    idadeAnos < 6 ? 'DECIDUA' : idadeAnos < 12.5 ? 'MISTA' : 'PERMANENTE';

  function denteVisivelNaIdade(numero: number): boolean {
    const isDeciduo = numero >= 51;
    const unidade = numero % 10;
    const quadrante = Math.floor(numero / 10);
    const isSuperior = quadrante === 1 || quadrante === 2 || quadrante === 5 || quadrante === 6;

    if (idadeAnos < 6) {
      return isDeciduo;
    }

    if (idadeAnos >= 12.5) {
      if (isDeciduo) return false;
      if (unidade === 8 && idadeAnos < 17) return false;
      return true;
    }

    // Dentição Mista (6 a 12.5 anos)
    if (isDeciduo) {
      if (unidade === 1) return idadeAnos < (isSuperior ? 7.5 : 6.5);
      if (unidade === 2) return idadeAnos < (isSuperior ? 8.5 : 7.5);
      if (unidade === 3) return idadeAnos < (isSuperior ? 11.5 : 9.8);
      if (unidade === 4) return idadeAnos < 10.2;
      if (unidade === 5) return idadeAnos < 11.8;
      return true;
    } else {
      if (unidade === 6) return idadeAnos >= 6.0;
      if (unidade === 1) return idadeAnos >= (isSuperior ? 7.2 : 6.2);
      if (unidade === 2) return idadeAnos >= (isSuperior ? 8.2 : 7.3);
      if (unidade === 3) return idadeAnos >= (isSuperior ? 11.2 : 9.8);
      if (unidade === 4) return idadeAnos >= 10.2;
      if (unidade === 5) return idadeAnos >= 11.2;
      if (unidade === 7) return idadeAnos >= 12.0;
      if (unidade === 8) return false;
      return true;
    }
  }

  return { modoInicial, idadeAnos, denteVisivelNaIdade };
}

/** Arcada (permanente) do dente, na ordem da tela. */
export function arcadaDoDente(dente: number): number[] {
  const quadrante = Math.floor(dente / 10);
  return quadrante === 1 || quadrante === 2 || quadrante === 5 || quadrante === 6
    ? ARCADAS_EM_ORDEM[0]
    : ARCADAS_EM_ORDEM[1];
}
