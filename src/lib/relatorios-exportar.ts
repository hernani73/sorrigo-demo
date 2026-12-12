// Exportação dos relatórios: Excel (.xlsx, uma aba por seção) e PDF (página de
// impressão aberta numa nova aba, onde o navegador salva como PDF).

import { moeda } from '@/lib/formatar';
import {
  dataBR,
  dataHoraBR,
  type Coluna,
  type Resultado,
  type Valor,
} from '@/lib/relatorios';

export interface Cabecalho {
  titulo: string;
  periodo: string;
  filtros: string[];
}

/** Valor como texto, do jeito que aparece na tela e no PDF. */
export function formatarValor(v: Valor, tipo: Coluna['tipo']): string {
  if (v === null || v === undefined || v === '') return '';
  switch (tipo) {
    case 'moeda':
      return moeda(Number(v));
    case 'data':
      return dataBR(String(v));
    case 'datahora':
      return dataHoraBR(String(v));
    case 'numero':
      return Number(v).toLocaleString('pt-BR');
    default:
      return String(v);
  }
}

const geradoEm = () =>
  new Date().toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

export function nomeArquivo(c: Cabecalho): string {
  const base = `${c.titulo} ${c.periodo}`
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^\w]+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase();
  return base.slice(0, 120) || 'relatorio';
}

// ------------------------------------------------------------------- Excel

function celulaExcel(v: Valor, tipo: Coluna['tipo']): string | number | Date | null {
  if (v === null || v === undefined || v === '') return null;
  if (tipo === 'moeda' || tipo === 'numero') return Number(v);
  if (tipo === 'data') {
    const m = String(v).match(/^(\d{4})-(\d{2})-(\d{2})/);
    return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : String(v);
  }
  if (tipo === 'datahora') return dataHoraBR(String(v));
  return String(v);
}

function nomeAba(titulo: string, usados: Set<string>): string {
  const base = titulo.replace(/[[\]:*?/\\]/g, ' ').slice(0, 28).trim() || 'Dados';
  let nome = base;
  for (let i = 2; usados.has(nome.toLowerCase()); i++) nome = `${base.slice(0, 26)} ${i}`;
  usados.add(nome.toLowerCase());
  return nome;
}

/** Gera e baixa o .xlsx. A biblioteca de planilhas só é carregada aqui, no clique. */
export async function exportarExcel(c: Cabecalho, r: Resultado) {
  const XLSX = await import('xlsx');
  const wb = XLSX.utils.book_new();
  const usados = new Set<string>();

  const resumo: (string | number)[][] = [
    [c.titulo],
    [c.periodo],
    ...c.filtros.map((f) => [f]),
    [`Gerado em ${geradoEm()}`],
    [],
    ...r.indicadores.map((i) => [i.rotulo, i.valor]),
    ...(r.avisos.length ? [[], ...r.avisos.map((a) => [a])] : []),
  ];
  const wsResumo = XLSX.utils.aoa_to_sheet(resumo);
  wsResumo['!cols'] = [{ wch: 40 }, { wch: 24 }];
  XLSX.utils.book_append_sheet(wb, wsResumo, nomeAba('Resumo', usados));

  for (const s of r.secoes) {
    const linhas = s.totais ? [...s.linhas, s.totais] : s.linhas;
    const aoa = [
      s.colunas.map((col) => col.titulo),
      ...linhas.map((l) => s.colunas.map((col) => celulaExcel(l[col.chave], col.tipo))),
    ];
    const ws = XLSX.utils.aoa_to_sheet(aoa, { cellDates: true });
    s.colunas.forEach((col, ci) => {
      const formato = col.tipo === 'moeda' ? '#,##0.00' : col.tipo === 'data' ? 'dd/mm/yyyy' : null;
      if (!formato) return;
      for (let ri = 1; ri < aoa.length; ri++) {
        const cel = ws[XLSX.utils.encode_cell({ r: ri, c: ci })];
        if (cel) cel.z = formato;
      }
    });
    ws['!cols'] = s.colunas.map((col, ci) => {
      const maior = Math.max(
        col.titulo.length,
        ...aoa.slice(1, 300).map((l) => {
          const v = l[ci];
          return v instanceof Date ? 10 : String(v ?? '').length;
        })
      );
      return { wch: Math.min(60, Math.max(8, maior + 2)) };
    });
    ws['!autofilter'] = { ref: XLSX.utils.encode_range({ r: 0, c: 0 }, { r: aoa.length - 1, c: s.colunas.length - 1 }) };
    XLSX.utils.book_append_sheet(wb, ws, nomeAba(s.titulo, usados));
  }

  XLSX.writeFile(wb, `${nomeArquivo(c)}.xlsx`, { compression: true });
}

// --------------------------------------------------------------------- PDF

const esc = (t: string) =>
  t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const alinhaDireita = (tipo: Coluna['tipo']) => tipo === 'moeda' || tipo === 'numero';

export function htmlRelatorio(c: Cabecalho, r: Resultado): string {
  const indicadores = r.indicadores
    .map((i) => `<div class="ind"><span>${esc(i.rotulo)}</span><strong>${esc(i.valor)}</strong></div>`)
    .join('');
  const avisos = r.avisos.map((a) => `<p class="aviso">${esc(a)}</p>`).join('');
  const secoes = r.secoes
    .map((s) => {
      const th = s.colunas
        .map((col) => `<th class="${alinhaDireita(col.tipo) ? 'd' : ''}">${esc(col.titulo)}</th>`)
        .join('');
      const linha = (l: Record<string, Valor>, cls = '') =>
        `<tr class="${cls}">${s.colunas
          .map(
            (col) =>
              `<td class="${alinhaDireita(col.tipo) ? 'd' : ''}">${esc(formatarValor(l[col.chave], col.tipo))}</td>`
          )
          .join('')}</tr>`;
      const corpo = s.linhas.length
        ? s.linhas.map((l) => linha(l)).join('') + (s.totais ? linha(s.totais, 'total') : '')
        : `<tr><td colspan="${s.colunas.length}" class="vazio">Nenhum registro.</td></tr>`;
      return `<h2>${esc(s.titulo)} <small>(${s.linhas.length})</small></h2><table><thead><tr>${th}</tr></thead><tbody>${corpo}</tbody></table>`;
    })
    .join('');

  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${esc(c.titulo)} - ${esc(c.periodo)}</title>
<style>
@page { size: A4 landscape; margin: 12mm; }
* { box-sizing: border-box; }
body { font-family: Arial, Helvetica, sans-serif; color: #1e293b; font-size: 10px; margin: 0; }
header { border-bottom: 2px solid #138496; padding-bottom: 6px; margin-bottom: 10px; display: flex; justify-content: space-between; align-items: flex-end; }
h1 { font-size: 16px; margin: 0; color: #0f172a; }
header p { margin: 2px 0 0; color: #475569; }
.clinica { text-align: right; color: #138496; font-weight: bold; font-size: 12px; }
.inds { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 8px; }
.ind { border: 1px solid #cbd5e1; border-radius: 4px; padding: 4px 8px; min-width: 120px; }
.ind span { display: block; color: #64748b; font-size: 9px; text-transform: uppercase; }
.ind strong { font-size: 12px; }
.aviso { background: #fefce8; border: 1px solid #fde68a; padding: 4px 6px; margin: 4px 0; font-size: 9px; }
h2 { font-size: 12px; margin: 12px 0 4px; color: #138496; }
h2 small { color: #94a3b8; font-weight: normal; }
table { width: 100%; border-collapse: collapse; }
th { background: #f1f5f9; text-align: left; font-size: 9px; text-transform: uppercase; color: #475569; }
th, td { border: 1px solid #e2e8f0; padding: 3px 5px; vertical-align: top; }
tr { page-break-inside: avoid; }
thead { display: table-header-group; }
.d { text-align: right; white-space: nowrap; }
tr.total td { font-weight: bold; background: #f8fafc; }
.vazio { text-align: center; color: #94a3b8; padding: 8px; }
footer { margin-top: 10px; color: #94a3b8; font-size: 8px; }
</style></head><body>
<header><div><h1>${esc(c.titulo)}</h1><p>${esc(c.periodo)}${c.filtros.length ? ' · ' + esc(c.filtros.join(' · ')) : ''}</p></div><div class="clinica">SorriGo</div></header>
<div class="inds">${indicadores}</div>${avisos}${secoes}
<footer>Gerado em ${esc(geradoEm())}</footer>
</body></html>`;
}

/**
 * Imprime o relatório formatado por um quadro oculto na própria página (a janela
 * de impressão do navegador tem a opção "Salvar como PDF"). Não depende de
 * pop-up, então funciona também com bloqueador e no app instalado no celular.
 */
export function exportarPdf(c: Cabecalho, r: Resultado) {
  document.getElementById('quadro-impressao-relatorio')?.remove();
  const quadro = document.createElement('iframe');
  quadro.id = 'quadro-impressao-relatorio';
  quadro.setAttribute('aria-hidden', 'true');
  Object.assign(quadro.style, { position: 'fixed', right: '0', bottom: '0', width: '0', height: '0', border: '0' });
  quadro.onload = () => {
    const janela = quadro.contentWindow;
    if (!janela) return;
    // O título do documento vira o nome sugerido do PDF.
    const tituloOriginal = document.title;
    document.title = nomeArquivo(c);
    janela.focus();
    janela.print();
    document.title = tituloOriginal;
  };
  quadro.srcdoc = htmlRelatorio(c, r);
  document.body.appendChild(quadro);
}
