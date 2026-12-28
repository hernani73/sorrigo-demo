// Funções comuns às telas de importação do Easy Dental (dados e prontuários).

const FACES: Record<string, string> = {
  O: 'Oclusal',
  I: 'Oclusal',
  V: 'Vestibular',
  L: 'Lingual',
  P: 'Lingual',
  M: 'Mesial',
  D: 'Distal',
};

/** Converte as siglas de face do Easy Dental ("MOD") nos nomes usados aqui ("Mesial, Oclusal, Distal"). */
export function traduzirFacesEasyDental(siglaFace: string): string {
  const limpo = siglaFace.trim().toUpperCase();
  if (!limpo) return 'Dente Inteiro';

  const traduzidas: string[] = [];
  for (const letra of limpo) {
    const nome = FACES[letra];
    if (nome && !traduzidas.includes(nome)) traduzidas.push(nome);
  }
  return traduzidas.length > 0 ? traduzidas.join(', ') : 'Dente Inteiro';
}

/** Interpreta a coluna "Região" da planilha: um dente, uma faixa ("14-17") ou uma arcada ("AS"/"AI"). */
export function interpretarRegiao(regiaoRaw: string): { dente: number; complemento: string } {
  const limpo = regiaoRaw.trim().toLowerCase();

  if (!limpo) return { dente: 11, complemento: '' };
  if (limpo === 'as') return { dente: 11, complemento: ' [Arcada Superior]' };
  if (limpo === 'ai') return { dente: 41, complemento: ' [Arcada Inferior]' };

  if (limpo.includes('-')) {
    const primeiro = parseInt(limpo.split('-')[0], 10);
    return {
      dente: !isNaN(primeiro) && primeiro >= 11 && primeiro <= 85 ? primeiro : 11,
      complemento: ` [Região ${regiaoRaw.trim()}]`,
    };
  }

  const num = parseInt(limpo, 10);
  if (!isNaN(num) && num >= 11 && num <= 85) return { dente: num, complemento: '' };

  return { dente: 11, complemento: ` [Região ${regiaoRaw.trim()}]` };
}
