// Dados de um CNPJ vindos da BrasilAPI, reduzidos ao que o cadastro de fornecedor usa.
export interface DadosCnpj {
  nome: string; // nome fantasia, ou a razão social quando não há
  razao_social: string;
  segmento: string;
  telefone: string;
  email: string;
  endereco: string;
  cidade: string;
  uf: string;
  situacao: string;
}

const texto = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

/** Maiúsculas da Receita viram "Nome Próprio" (preposições ficam em minúscula). */
export function nomeProprio(s: string): string {
  const pequenas = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'em', 'a', 'o']);
  const siglas = new Set(['ltda', 'me', 'epp', 'eireli', 'sa', 's/a', 'mei']);
  return s
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .map((p, i) => {
      if (siglas.has(p)) return p.toUpperCase();
      if (i > 0 && pequenas.has(p)) return p;
      return p.charAt(0).toUpperCase() + p.slice(1);
    })
    .join(' ');
}

export function dadosDoCnpj(bruto: unknown): DadosCnpj | null {
  if (!bruto || typeof bruto !== 'object') return null;
  const b = bruto as Record<string, unknown>;
  const razao = texto(b.razao_social);
  if (!razao) return null;
  const fantasia = texto(b.nome_fantasia);
  const rua = [texto(b.descricao_tipo_de_logradouro), texto(b.logradouro)].filter(Boolean).join(' ');
  const endereco = [rua && nomeProprio(rua), texto(b.numero), texto(b.bairro) && nomeProprio(texto(b.bairro))]
    .filter(Boolean)
    .join(', ');
  return {
    nome: nomeProprio(fantasia || razao),
    razao_social: nomeProprio(razao),
    segmento: texto(b.cnae_fiscal_descricao),
    telefone: texto(b.ddd_telefone_1),
    email: texto(b.email).toLowerCase(),
    endereco,
    cidade: nomeProprio(texto(b.municipio)),
    uf: texto(b.uf).toUpperCase(),
    situacao: texto(b.descricao_situacao_cadastral),
  };
}
