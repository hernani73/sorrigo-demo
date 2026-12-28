/** Texto puro de uma receita emitida na Memed, para assinar o PDF com certificado digital. */
export function textoReceitaMemed(
  evento: unknown,
  contexto: { paciente: string; profissional?: string; cro?: string | null; clinica?: string }
): string {
  const e = (evento ?? {}) as Record<string, unknown>;
  const pres = (typeof e.prescricao === 'object' && e.prescricao ? e.prescricao : e) as Record<string, unknown>;
  const lista = [pres.medicamentos, pres.itens, pres.items, e.medicamentos].find(Array.isArray) as unknown[] | undefined;
  const texto = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  const itens = (lista ?? [])
    .map((it) => {
      const o = (it ?? {}) as Record<string, unknown>;
      const nome = texto(o.nome) || texto(o.name) || texto(o.descricao) || texto(o.description);
      const posologia = texto(o.posologia) || texto(o.posology) || texto(o.instrucoes) || texto(o.uso);
      return nome ? `- ${nome}${posologia ? `\n  ${posologia}` : ''}` : '';
    })
    .filter(Boolean);
  const numero = texto(pres.id) || (typeof pres.id === 'number' ? String(pres.id) : '');
  return [
    `RECEITA${numero ? ` Nº ${numero}` : ''} (Memed)${contexto.clinica ? ` - ${contexto.clinica}` : ''}`,
    `Paciente: ${contexto.paciente}`,
    ...(contexto.profissional ? [`Prescritor: ${contexto.profissional}${contexto.cro ? ` - CRO ${contexto.cro}` : ''}`] : []),
    `Data: ${new Date().toLocaleDateString('pt-BR')}`,
    '',
    ...(itens.length > 0 ? itens : ['Receita emitida pela Memed. O conteúdo completo está na prescrição da Memed.']),
  ].join('\n');
}
