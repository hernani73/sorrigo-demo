import type { OdontogramaRegistro } from '@/types/database';

/**
 * Procedimentos feitos na boca inteira (Profilaxia, Aplicação Tópica de Flúor, Clareamento de
 * Consultório e Caseiro, condições da boca toda e receitas "Receitado: ..." importadas do Easy
 * Dental): não pertencem a um dente e não são desenhados no odontograma. Vale também para registros
 * antigos. O Clareamento Interno de Dente Desvitalizado continua sendo de um dente.
 */
export function ehBocaToda(procedimento: string): boolean {
  const texto = procedimento.trim();
  return (
    /profilaxia|aplicação tópica de flúor|clareamento (dental )?(de consultório|caseiro)|condição da boca toda|^receitado:/i.test(texto) ||
    ehAnotacaoDeAgenda(texto)
  );
}

/**
 * Anotações de agenda que o Easy Dental exporta junto com os procedimentos ("Paciente desmarcou",
 * "Faltou", "Remarcou"): não são tratamento nem pertencem a um dente. Sem região, a importação
 * as guarda no dente 11, onde marcariam o desenho.
 */
function ehAnotacaoDeAgenda(texto: string): boolean {
  return /\b(desmarcou|desmarcad[oa]|remarcou|remarcad[oa]|faltou|n[aã]o compareceu)\b/i.test(texto);
}

/**
 * Rótulo da região de um registro que cobre uma arcada ou região inteira
 * (importados do Easy Dental como "[Arcada Inferior]" ou "[Região 16-14]").
 * O registro fica guardado num dente só (ex.: 41), mas vale para a região toda.
 * Procedimentos de boca toda retornam "Boca toda". Retorna null para registros de um dente.
 */
export function rotuloRegiaoRegistro(procedimento: string): string | null {
  if (ehBocaToda(procedimento)) return 'Boca toda';
  const arcada = procedimento.match(/\[Arcada\s+(Superior|Inferior)\]/i);
  if (arcada) return `Arcada ${arcada[1].toLowerCase()}`;
  const regiao = procedimento.match(/\[Região\s+([^\]]+)\]/i);
  if (regiao) return `Região ${regiao[1].trim()}`;
  return null;
}

export function calcularIdade(dataNascimento?: string | null): string | null {
  if (!dataNascimento) return null;
  const nasc = new Date(dataNascimento + 'T12:00:00');
  if (Number.isNaN(nasc.getTime())) return null;
  const hoje = new Date();
  let anos = hoje.getFullYear() - nasc.getFullYear();
  let meses = hoje.getMonth() - nasc.getMonth();
  // O mês só conta completo a partir do dia do aniversário
  if (hoje.getDate() < nasc.getDate()) meses--;
  if (meses < 0) {
    anos--;
    meses += 12;
  }
  return `${anos} anos${meses > 0 ? `, ${meses} meses` : ''}`;
}

export function extrairDadosProcedimento(reg: OdontogramaRegistro) {
  const textoOriginal = reg.procedimento || 'Procedimento odontológico';
  const match = textoOriginal.match(
    /\((\d{2}\/\d{2}\/\d{4})(?:\s+\d{2}:\d{2})?(?:\s*-\s*([^)]+))?\)\s*$/
  );

  if (match) {
    const [trechoCompleto, dataStr, profRaw] = match;
    const profissional = profRaw?.trim() || 'Dr. Hernani';
    const tituloLimpo = textoOriginal.replace(trechoCompleto, '').trim();
    const [dia, mes, ano] = dataStr.split('/').map(Number);
    const timestamp = new Date(ano, mes - 1, dia, 12, 0, 0).getTime();

    return {
      titulo: tituloLimpo || textoOriginal,
      dataFormatada: dataStr,
      profissional,
      timestamp,
    };
  }

  const criadoEmDate = reg.criado_em ? new Date(String(reg.criado_em)) : null;
  return {
    titulo: textoOriginal,
    dataFormatada: criadoEmDate ? criadoEmDate.toLocaleDateString('pt-BR') : '',
    profissional: 'Dr. Hernani',
    timestamp: criadoEmDate ? criadoEmDate.getTime() : 0,
  };
}

/**
 * Junta numa linha só os registros de boca toda repetidos (mesmo procedimento, data,
 * profissional, status e valor), como os importados que vinham um por dente.
 * Só afeta a exibição; `quantidade` diz quantos registros a linha representa.
 */
export function agruparBocaToda(
  lista: OdontogramaRegistro[]
): { reg: OdontogramaRegistro; quantidade: number }[] {
  const linhas: { reg: OdontogramaRegistro; quantidade: number }[] = [];
  const porChave = new Map<string, (typeof linhas)[number]>();
  for (const reg of lista) {
    if (!ehBocaToda(reg.procedimento || '')) {
      linhas.push({ reg, quantidade: 1 });
      continue;
    }
    const d = extrairDadosProcedimento(reg);
    const chave = JSON.stringify([d.titulo, d.dataFormatada, d.profissional, reg.status, Number(reg.valor || 0)]);
    const existente = porChave.get(chave);
    if (existente) {
      existente.quantidade++;
    } else {
      const linha = { reg, quantidade: 1 };
      porChave.set(chave, linha);
      linhas.push(linha);
    }
  }
  return linhas;
}

// Sufixo de data que os prontuários importados trazem no texto do procedimento:
// "Coroa total (11/05/2026 15:58 - Hernani Godinho de Souza)"
const SUFIXO_DATA = /\s*\((\d{2})\/(\d{2})\/(\d{4})(?:\s+(\d{2}:\d{2}))?(?:\s*-\s*([^)]+))?\)\s*$/;

export interface DadosEdicaoProcedimento {
  titulo: string;
  /** Data no formato AAAA-MM-DD (para <input type="date">). */
  dataISO: string;
  /** Presente quando a data vem do texto do procedimento (registro importado). */
  sufixo: { hora?: string; profissional?: string } | null;
}

/** Separa título e data de um registro, para preencher o formulário de edição. */
export function lerProcedimentoParaEdicao(reg: OdontogramaRegistro): DadosEdicaoProcedimento {
  const texto = reg.procedimento || '';
  const m = texto.match(SUFIXO_DATA);
  if (m) {
    const [trecho, dia, mes, ano, hora, profissional] = m;
    return {
      titulo: texto.replace(trecho, '').trim(),
      dataISO: `${ano}-${mes}-${dia}`,
      sufixo: { hora, profissional: profissional?.trim() },
    };
  }
  const criado = reg.criado_em ? new Date(String(reg.criado_em)) : null;
  return {
    titulo: texto,
    dataISO: criado
      ? criado.toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' })
      : new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' }),
    sufixo: null,
  };
}

/**
 * Monta o texto do procedimento após a edição. Registros importados mantêm a data
 * (e o profissional) no texto; os demais guardam a data em `criado_em`.
 */
export function montarProcedimentoEditado(
  titulo: string,
  dataISO: string,
  sufixo: DadosEdicaoProcedimento['sufixo']
): string {
  if (!sufixo) return titulo.trim();
  const [ano, mes, dia] = dataISO.split('-');
  const hora = sufixo.hora ? ` ${sufixo.hora}` : '';
  const prof = sufixo.profissional ? ` - ${sufixo.profissional}` : '';
  return `${titulo.trim()} (${dia}/${mes}/${ano}${hora}${prof})`;
}

/** Número de dente válido na notação FDI (permanentes 11–48, decíduos 51–85). */
export function denteValido(n: number): boolean {
  const quadrante = Math.floor(n / 10);
  const posicao = n % 10;
  if (quadrante >= 1 && quadrante <= 4) return posicao >= 1 && posicao <= 8;
  if (quadrante >= 5 && quadrante <= 8) return posicao >= 1 && posicao <= 5;
  return false;
}

export const formatarMoeda = (v: number) =>
  v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
