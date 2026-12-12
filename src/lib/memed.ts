// Integração Memed (Sinapse Prescrição), conforme https://doc.memed.com.br
// Funções puras, sem acesso a rede nem ao banco.

export interface PrescritorMemed {
  id: string;
  nome_completo?: string | null;
  nome: string;
  cpf?: string | null;
  data_nascimento?: string | null; // AAAA-MM-DD
  email?: string | null;
  telefone?: string | null;
  cro?: string | null; // "SP-12345", "12345/SP" ou "12345"
  uf?: string | null; // UF do CRO, se não vier no próprio CRO
}

export const URL_MEMED = {
  producao: {
    api: 'https://api.memed.com.br/v1',
    script: 'https://partners.memed.com.br/integration.js',
  },
  homologacao: {
    api: 'https://integrations.api.memed.com.br/v1',
    script: 'https://integrations.memed.com.br/modulos/plataforma.sinapse-prescricao/build/sinapse-prescricao.min.js',
  },
} as const;

/** Homologação (testes) é o padrão; produção só com MEMED_AMBIENTE=producao. */
export function ambienteMemed(env = process.env): keyof typeof URL_MEMED {
  return env.MEMED_AMBIENTE === 'producao' ? 'producao' : 'homologacao';
}

/** As chaves da Memed estão no servidor? Sem elas a prescrição não pode abrir. */
export function memedConfigurada(env = process.env): boolean {
  return Boolean(env.MEMED_API_KEY?.trim() && env.MEMED_SECRET_KEY?.trim());
}

/** Separa o CRO em número e UF. Aceita "SP-12345", "12345/SP", "CRO-SP 12345". */
export function separarCro(cro: string | null | undefined, ufPadrao?: string | null) {
  const texto = (cro ?? '').toUpperCase();
  const numero = texto.match(/\d+/)?.[0] ?? '';
  const letras = [...texto.matchAll(/\b([A-Z]{2})\b/g)].map((m) => m[1]).filter((l) => l !== 'DE');
  const uf = letras[letras.length - 1] ?? (ufPadrao ?? '').toUpperCase();
  return { numero, uf: /^[A-Z]{2}$/.test(uf) ? uf : '' };
}

/** Faltas que impedem o cadastro do prescritor na Memed (em português, para a tela). */
export function faltasDoPrescritor(p: PrescritorMemed): string[] {
  const faltas: string[] = [];
  const cpf = (p.cpf ?? '').replace(/\D/g, '');
  const { numero, uf } = separarCro(p.cro, p.uf);
  if (!(p.nome_completo ?? '').trim().includes(' ')) faltas.push('nome completo (nome e sobrenome)');
  if (cpf.length !== 11) faltas.push('CPF');
  if (!p.data_nascimento) faltas.push('data de nascimento');
  if (!(p.email ?? '').includes('@')) faltas.push('e-mail');
  if (!numero || !uf) faltas.push('CRO com a UF (ex.: SP-12345)');
  return faltas;
}

/** Corpo (JSON:API) do cadastro do prescritor, no formato exigido pela Memed. */
export function corpoCadastroPrescritor(p: PrescritorMemed) {
  const partes = (p.nome_completo ?? p.nome).trim().split(/\s+/);
  const { numero, uf } = separarCro(p.cro, p.uf);
  const [ano, mes, dia] = (p.data_nascimento ?? '').split('-');
  const telefone = (p.telefone ?? '').replace(/\D/g, '');
  return {
    data: {
      type: 'usuarios',
      attributes: {
        external_id: p.id,
        nome: partes[0],
        sobrenome: partes.slice(1).join(' '),
        cpf: (p.cpf ?? '').replace(/\D/g, ''),
        data_nascimento: `${dia}/${mes}/${ano}`,
        email: p.email,
        ...(telefone.length >= 10 ? { telefone } : {}),
        board: { board_code: 'CRO', board_number: numero, board_state: uf },
      },
    },
  };
}

export interface PacienteMemed {
  id: string;
  nome: string;
  cpf?: string | null;
  telefone?: string | null;
  email?: string | null;
  data_nascimento?: string | null; // AAAA-MM-DD
  endereco?: string | null;
}

export type SexoPaciente = 'Feminino' | 'Masculino';

const dataBr = (iso?: string | null) => {
  const [a, m, d] = (iso ?? '').slice(0, 10).split('-');
  return a && m && d ? `${d}/${m}/${a}` : undefined;
};

/** Dados do comando setPaciente (idExterno, nome e sexo são obrigatórios na Memed). */
export function dadosSetPaciente(p: PacienteMemed, sexo: SexoPaciente) {
  const cpf = (p.cpf ?? '').replace(/\D/g, '');
  const telefone = (p.telefone ?? '').replace(/\D/g, '');
  return {
    idExterno: p.id,
    nome: p.nome,
    sexo,
    ...(cpf.length === 11 ? { cpf } : {}),
    ...(dataBr(p.data_nascimento) ? { data_nascimento: dataBr(p.data_nascimento) } : {}),
    ...(telefone ? { telefone } : {}),
    ...((p.email ?? '').includes('@') ? { email: p.email } : {}),
    ...(p.endereco ? { endereco: p.endereco } : {}),
  };
}

export interface LocalDeTrabalho {
  clinicaNome?: string | null;
  cidade?: string | null;
  uf?: string | null;
  telefone?: string | null;
}

/** Dados do comando setWorkplace: nome da clínica e local de atendimento no receituário. */
export function dadosSetWorkplace(l: LocalDeTrabalho) {
  const telefone = (l.telefone ?? '').replace(/\D/g, '');
  const uf = (l.uf ?? '').trim().toUpperCase();
  return {
    ...(l.clinicaNome?.trim() ? { local_name: l.clinicaNome.trim() } : {}),
    ...(l.cidade?.trim() ? { city: l.cidade.trim() } : {}),
    ...(uf.length === 2 ? { state: uf } : {}),
    ...(telefone.length >= 10 ? { phone: telefone } : {}),
  };
}

/** Dados do comando setAdditionalData: linha do profissional e da clínica no cabeçalho. */
export function dadosSetAdditionalData(p: { nome_completo?: string | null; nome: string; cro?: string | null }, clinicaNome?: string | null) {
  const nome = (p.nome_completo || p.nome).trim();
  const cro = (p.cro ?? '').trim();
  const header: Record<string, string>[] = [{ Profissional: cro ? `${nome} (CRO: ${cro})` : nome }];
  if (clinicaNome?.trim()) header.push({ Clínica: clinicaNome.trim() });
  return { header };
}
