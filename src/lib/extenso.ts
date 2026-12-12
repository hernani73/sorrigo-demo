// Valor em reais por extenso, usado no recibo de pagamento.

const UNIDADES = [
  '', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove', 'dez',
  'onze', 'doze', 'treze', 'quatorze', 'quinze', 'dezesseis', 'dezessete', 'dezoito', 'dezenove',
];
const DEZENAS = ['', '', 'vinte', 'trinta', 'quarenta', 'cinquenta', 'sessenta', 'setenta', 'oitenta', 'noventa'];
const CENTENAS = [
  '', 'cento', 'duzentos', 'trezentos', 'quatrocentos', 'quinhentos', 'seiscentos', 'setecentos',
  'oitocentos', 'novecentos',
];

/** 1 a 999. */
function grupo(n: number): string {
  if (n === 100) return 'cem';
  const resto = n % 100;
  const dezena =
    resto < 20 ? UNIDADES[resto] : [DEZENAS[Math.floor(resto / 10)], UNIDADES[resto % 10]].filter(Boolean).join(' e ');
  return [CENTENAS[Math.floor(n / 100)], dezena].filter(Boolean).join(' e ');
}

function inteiro(n: number): string {
  const milhoes = Math.floor(n / 1_000_000);
  const milhares = Math.floor(n / 1000) % 1000;
  const resto = n % 1000;
  const partes: { texto: string; valor: number }[] = [];
  if (milhoes) partes.push({ texto: `${grupo(milhoes)} ${milhoes === 1 ? 'milhão' : 'milhões'}`, valor: milhoes });
  if (milhares) partes.push({ texto: milhares === 1 ? 'mil' : `${grupo(milhares)} mil`, valor: milhares });
  if (resto) partes.push({ texto: grupo(resto), valor: resto });

  // "mil e cinquenta", "mil e quinhentos", mas "mil duzentos e trinta".
  return partes.reduce((texto, p, i) => {
    if (i === 0) return p.texto;
    const ligaComE = i === partes.length - 1 && (p.valor < 100 || p.valor % 100 === 0);
    return `${texto}${ligaComE ? ' e ' : ' '}${p.texto}`;
  }, '');
}

/** Ex.: 1250.5 -> "mil duzentos e cinquenta reais e cinquenta centavos". Até 999 milhões. */
export function valorPorExtenso(valor: number): string {
  const centavosTotais = Math.round(valor * 100);
  const reais = Math.floor(centavosTotais / 100);
  const centavos = centavosTotais % 100;
  const partes: string[] = [];
  if (reais) {
    const de = reais >= 1_000_000 && reais % 1_000_000 === 0 ? 'de ' : '';
    partes.push(`${inteiro(reais)} ${de}${reais === 1 ? 'real' : 'reais'}`);
  }
  if (centavos) partes.push(`${grupo(centavos)} ${centavos === 1 ? 'centavo' : 'centavos'}`);
  return partes.join(' e ') || 'zero reais';
}
