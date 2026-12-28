// JSON Schemas (Structured Outputs do Gemini) e os tipos que eles produzem.
// O mesmo esquema também valida a resposta no servidor: a IA nunca alimenta um
// formulário do sistema sem passar por `validarContraEsquema`.

export interface Esquema {
  type: 'object' | 'array' | 'string' | 'number' | 'integer' | 'boolean';
  description?: string;
  enum?: readonly string[];
  properties?: Record<string, Esquema>;
  required?: readonly string[];
  items?: Esquema;
  nullable?: boolean;
}

/** Devolve a lista de problemas (vazia = válido). Cobre o subconjunto usado nos esquemas abaixo. */
export function validarContraEsquema(valor: unknown, esquema: Esquema, caminho = '$'): string[] {
  if (valor === null || valor === undefined) return esquema.nullable ? [] : [`${caminho}: ausente`];
  switch (esquema.type) {
    case 'string':
      if (typeof valor !== 'string') return [`${caminho}: esperado texto`];
      if (esquema.enum && !esquema.enum.includes(valor)) return [`${caminho}: valor fora da lista`];
      return [];
    case 'number':
      return typeof valor === 'number' && Number.isFinite(valor) ? [] : [`${caminho}: esperado número`];
    case 'integer':
      return Number.isInteger(valor) ? [] : [`${caminho}: esperado inteiro`];
    case 'boolean':
      return typeof valor === 'boolean' ? [] : [`${caminho}: esperado verdadeiro/falso`];
    case 'array': {
      if (!Array.isArray(valor)) return [`${caminho}: esperada lista`];
      const itens = esquema.items;
      return itens ? valor.flatMap((v, i) => validarContraEsquema(v, itens, `${caminho}[${i}]`)) : [];
    }
    case 'object': {
      if (typeof valor !== 'object' || Array.isArray(valor)) return [`${caminho}: esperado objeto`];
      const obj = valor as Record<string, unknown>;
      const problemas: string[] = [];
      for (const chave of esquema.required ?? []) {
        if (!(chave in obj)) problemas.push(`${caminho}.${chave}: ausente`);
      }
      for (const [chave, sub] of Object.entries(esquema.properties ?? {})) {
        if (chave in obj) problemas.push(...validarContraEsquema(obj[chave], sub, `${caminho}.${chave}`));
      }
      return problemas;
    }
  }
}

const texto = (description: string): Esquema => ({ type: 'string', description });
const lista = (description: string): Esquema => ({ type: 'array', description, items: { type: 'string' } });

// --- Assistente clínico -------------------------------------------------------------

export interface ResumoAnamnese {
  resumo: string;
  condicoes_relevantes: string[];
  alergias: string[];
  medicamentos_em_uso: string[];
  pontos_de_atencao: string[];
  perguntas_pendentes: string[];
}
export const ESQUEMA_RESUMO_ANAMNESE: Esquema = {
  type: 'object',
  properties: {
    resumo: texto('Resumo objetivo da anamnese em até 6 linhas.'),
    condicoes_relevantes: lista('Doenças e condições sistêmicas relevantes ao atendimento odontológico.'),
    alergias: lista('Alergias informadas.'),
    medicamentos_em_uso: lista('Medicamentos em uso informados.'),
    pontos_de_atencao: lista('Cuidados para o dentista considerar antes de procedimentos.'),
    perguntas_pendentes: lista('Informações que faltam e valem ser perguntadas ao paciente.'),
  },
  required: ['resumo', 'condicoes_relevantes', 'alergias', 'medicamentos_em_uso', 'pontos_de_atencao', 'perguntas_pendentes'],
};

export interface AlertasMedicamentosos {
  alertas: { gravidade: 'ALTA' | 'MEDIA' | 'BAIXA'; medicamento: string; motivo: string; sugestao: string }[];
  sem_alertas: boolean;
  aviso: string;
}
export const ESQUEMA_ALERTAS: Esquema = {
  type: 'object',
  properties: {
    alertas: {
      type: 'array',
      description: 'Possíveis contraindicações ou interações; vazio se não houver.',
      items: {
        type: 'object',
        properties: {
          gravidade: { type: 'string', enum: ['ALTA', 'MEDIA', 'BAIXA'] },
          medicamento: texto('Medicamento ou classe considerada.'),
          motivo: texto('Por que merece atenção (alergia, condição, interação).'),
          sugestao: texto('Conduta a ser avaliada pelo dentista, sem ser uma ordem.'),
        },
        required: ['gravidade', 'medicamento', 'motivo', 'sugestao'],
      },
    },
    sem_alertas: { type: 'boolean', description: 'true se nada foi encontrado nos dados informados.' },
    aviso: texto('Lembrete de que a decisão é do dentista.'),
  },
  required: ['alertas', 'sem_alertas', 'aviso'],
};

export interface EvolucaoSugerida {
  evolucao: string;
  procedimentos_citados: string[];
  dentes_citados: number[];
  orientacoes_ao_paciente: string[];
  pendencias: string[];
}
export const ESQUEMA_EVOLUCAO: Esquema = {
  type: 'object',
  properties: {
    evolucao: texto('Texto de evolução do prontuário, em linguagem técnica, só com o que o dentista anotou.'),
    procedimentos_citados: lista('Procedimentos mencionados nas anotações.'),
    dentes_citados: { type: 'array', description: 'Dentes (notação FDI) citados.', items: { type: 'integer' } },
    orientacoes_ao_paciente: lista('Orientações pós-atendimento citadas nas anotações.'),
    pendencias: lista('Dados que o dentista não informou e que o prontuário costuma exigir.'),
  },
  required: ['evolucao', 'procedimentos_citados', 'dentes_citados', 'orientacoes_ao_paciente', 'pendencias'],
};

// --- Extração estruturada -----------------------------------------------------------

export interface AvaliacaoInicial {
  queixa_principal: string | null;
  historico_da_queixa: string | null;
  condicoes_sistemicas: string[];
  alergias: string[];
  medicamentos_em_uso: string[];
  habitos: string[];
  achados_clinicos: { dente: number | null; achado: string }[];
  procedimentos_sugeridos: string[];
  urgencia: 'URGENTE' | 'PRIORITARIA' | 'ROTINA' | null;
  campos_nao_informados: string[];
}
export const ESQUEMA_AVALIACAO: Esquema = {
  type: 'object',
  properties: {
    queixa_principal: { ...texto('Queixa principal nas palavras do paciente.'), nullable: true },
    historico_da_queixa: { ...texto('Quando começou, intensidade, o que piora/alivia.'), nullable: true },
    condicoes_sistemicas: lista('Doenças sistêmicas citadas.'),
    alergias: lista('Alergias citadas.'),
    medicamentos_em_uso: lista('Medicamentos citados.'),
    habitos: lista('Hábitos citados (bruxismo, tabagismo, higiene etc.).'),
    achados_clinicos: {
      type: 'array',
      description: 'Achados do exame clínico citados no texto.',
      items: {
        type: 'object',
        properties: {
          dente: { type: 'integer', nullable: true, description: 'Dente em notação FDI, ou null se geral.' },
          achado: texto('Achado descrito.'),
        },
        required: ['dente', 'achado'],
      },
    },
    procedimentos_sugeridos: lista('Procedimentos que o próprio texto indica como necessários.'),
    urgencia: { type: 'string', enum: ['URGENTE', 'PRIORITARIA', 'ROTINA'], nullable: true },
    campos_nao_informados: lista('Campos acima que o texto não permite preencher.'),
  },
  required: [
    'queixa_principal', 'historico_da_queixa', 'condicoes_sistemicas', 'alergias', 'medicamentos_em_uso',
    'habitos', 'achados_clinicos', 'procedimentos_sugeridos', 'urgencia', 'campos_nao_informados',
  ],
};

/** Converte para JSON Schema padrão (o Gemini aceita `type: [t, "null"]`, não `nullable`). */
export function paraJsonSchema(esquema: Esquema): Record<string, unknown> {
  const { nullable, properties, items, type, ...resto } = esquema;
  const saida: Record<string, unknown> = { ...resto, type: nullable ? [type, 'null'] : type };
  if (properties) {
    saida.properties = Object.fromEntries(Object.entries(properties).map(([k, v]) => [k, paraJsonSchema(v)]));
  }
  if (items) saida.items = paraJsonSchema(items);
  return saida;
}
