// CEP: máscara, consulta (via /api/cep, que chama o ViaCEP no servidor) e montagem do endereço.
import { tokenSessao } from '@/lib/gestao';

export interface EnderecoCep {
  logradouro: string;
  bairro: string;
  cidade: string;
  uf: string;
}

export const somenteDigitosCep = (v: string): string => v.replace(/\D/g, '').slice(0, 8);

export function formatarCep(v: string): string {
  const d = somenteDigitosCep(v);
  return d.length > 5 ? `${d.slice(0, 5)}-${d.slice(5)}` : d;
}

/** Converte a resposta do ViaCEP; null se o CEP não existe. */
export function normalizarViaCep(r: unknown): EnderecoCep | null {
  if (!r || typeof r !== 'object') return null;
  const o = r as Record<string, unknown>;
  if (o.erro) return null;
  const txt = (k: string) => (typeof o[k] === 'string' ? (o[k] as string).trim() : '');
  const e = { logradouro: txt('logradouro'), bairro: txt('bairro'), cidade: txt('localidade'), uf: txt('uf').toUpperCase() };
  return e.cidade || e.logradouro ? e : null;
}

/** "Rua X, Bairro, Cidade/UF" (o número o usuário completa). */
export function montarEndereco(e: EnderecoCep): string {
  const cidadeUf = [e.cidade, e.uf].filter(Boolean).join('/');
  return [e.logradouro, e.bairro, cidadeUf].filter(Boolean).join(', ');
}

/** Busca o endereço do CEP; null se não achar ou se a consulta falhar. */
export async function buscarCep(cep: string): Promise<EnderecoCep | null> {
  const d = somenteDigitosCep(cep);
  if (d.length !== 8) return null;
  const token = await tokenSessao();
  if (!token) return null;
  try {
    const r = await fetch(`/api/cep/${d}`, { headers: { Authorization: `Bearer ${token}` } });
    if (!r.ok) return null;
    return normalizarViaCep(await r.json());
  } catch {
    return null;
  }
}

/** Campos de um endereço cadastrado (rua, número, complemento, bairro, cidade, UF e CEP). */
export interface EnderecoCampos {
  cep: string;
  /** Rua / logradouro. */
  endereco: string;
  numero: string;
  complemento: string;
  bairro: string;
  cidade: string;
  uf: string;
}

export const ENDERECO_VAZIO: EnderecoCampos = {
  cep: '',
  endereco: '',
  numero: '',
  complemento: '',
  bairro: '',
  cidade: '',
  uf: '',
};

type EnderecoParcial = Partial<Record<keyof EnderecoCampos, string | null | undefined>>;

/** "Rua X, 123, apto 4, Bairro" (sem cidade/UF). Endereços antigos, em campo único, saem como estão. */
export function enderecoLinha(e: EnderecoParcial): string {
  return [e.endereco, e.numero, e.complemento, e.bairro]
    .map((p) => (p ?? '').trim())
    .filter(Boolean)
    .join(', ');
}

/** "Rua X, 123, apto 4, Bairro, Cidade/UF". */
export function enderecoCompleto(e: EnderecoParcial): string {
  const cidadeUf = [e.cidade, e.uf]
    .map((p) => (p ?? '').trim())
    .filter(Boolean)
    .join('/');
  return [enderecoLinha(e), cidadeUf].filter(Boolean).join(', ');
}

/**
 * Colunas de endereço criadas depois (migration 20261227): só entram no salvamento quando
 * preenchidas ou quando o registro já as tem, para salvar continuar funcionando antes da migration.
 */
export function colunasEnderecoParaSalvar<K extends string>(
  novo: Record<K, string | null | undefined>,
  original: object | null | undefined,
  chaves: readonly K[]
): Record<string, string | null> {
  const saida: Record<string, string | null> = {};
  for (const k of chaves) {
    const v = (novo[k] ?? '').trim();
    if (v || (original && k in original)) saida[k] = v || null;
  }
  return saida;
}
