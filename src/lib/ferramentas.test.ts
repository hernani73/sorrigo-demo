import { describe, expect, it } from 'vitest';
import { atalhos, paraCsv, refSupabase, servicos } from './ferramentas';

describe('ferramentas do desenvolvedor', () => {
  it('monta os atalhos do Supabase a partir do endereço do projeto', () => {
    expect(refSupabase('https://abc123.supabase.co')).toBe('abc123');
    const [supabase] = atalhos({ NEXT_PUBLIC_SUPABASE_URL: 'https://abc123.supabase.co' });
    expect(supabase.atalhos.map((a) => a.url)).toContain('https://supabase.com/dashboard/project/abc123/sql/new');
  });

  it('sem endereço válido, abre a lista de projetos', () => {
    const [supabase] = atalhos({});
    expect(new Set(supabase.atalhos.map((a) => a.url))).toEqual(new Set(['https://supabase.com/dashboard/projects']));
  });

  it('informa o que falta configurar sem revelar valores', () => {
    const lista = servicos({ RESEND_API_KEY: 'segredo', MEMED_API_KEY: 'outro' });
    expect(lista.find((s) => s.nome.startsWith('E-mail'))?.configurado).toBe(true);
    expect(lista.find((s) => s.nome.startsWith('Prescrição'))?.faltando).toEqual(['MEMED_SECRET_KEY']);
    expect(JSON.stringify(lista)).not.toContain('segredo');
  });

  it('gera CSV sem deixar texto virar fórmula', () => {
    expect(paraCsv([['a"b', '=1+1']])).toBe('﻿"a""b";"\'=1+1"');
  });
});
