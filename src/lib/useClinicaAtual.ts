import { tokenSessao } from '@/lib/gestao';
import { useConsulta } from '@/lib/cacheConsultas';

export interface ClinicaAtual {
  nome: string;
  principal: boolean;
  linkAvaliacao?: string;
}

async function buscarClinicaAtual(): Promise<ClinicaAtual | null> {
  const token = await tokenSessao();
  if (!token) return null;
  const r = await fetch('/api/clinicas/atual', { headers: { Authorization: `Bearer ${token}` } });
  if (!r.ok) throw new Error(`nome da clínica não carregado (${r.status})`);
  return (await r.json()) as ClinicaAtual;
}

/**
 * Nome da clínica do usuário logado (null enquanto carrega). Carrega ao abrir a
 * tela para o WhatsApp abrir direto no clique, sem bloqueio de pop-up. Buscado uma
 * vez e compartilhado entre as telas (src/lib/cacheConsultas.ts).
 */
export function useClinicaAtual(): ClinicaAtual | null {
  const { dados } = useConsulta('clinica-atual', buscarClinicaAtual);
  return dados ?? null;
}
