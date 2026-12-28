import 'server-only';
import { GoogleGenAI } from '@google/genai';

// A chave só existe no servidor (variável sem NEXT_PUBLIC_). Nunca importe este arquivo em componente de tela.

// Os modelos da Google saem de linha com frequência (o gemini-2.5-flash já devolve 404 para contas novas).
// Confira a lista atual em https://ai.google.dev/gemini-api/docs/deprecations e troque por GEMINI_MODELO, sem mexer no código.
export const MODELO_PADRAO = 'gemini-3.5-flash-lite';

export function modeloGemini(): string {
  return process.env.GEMINI_MODELO?.trim() || MODELO_PADRAO;
}

export function timeoutGeminiMs(): number {
  const n = Number(process.env.GEMINI_TIMEOUT_MS);
  return Number.isFinite(n) && n >= 1000 ? Math.min(n, 120_000) : 30_000;
}

let cliente: GoogleGenAI | null = null;

/** Cria sob demanda (não quebra o build sem a variável). Null = IA não configurada. */
export function clienteGemini(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  cliente ??= new GoogleGenAI({ apiKey });
  return cliente;
}
