import 'server-only';
import { PDFDocument, StandardFonts, rgb, type PDFFont } from 'pdf-lib';
import signpdf from '@signpdf/signpdf';
import { plainAddPlaceholder } from '@signpdf/placeholder-plain';
import { SUBFILTER_ADOBE_PKCS7_DETACHED } from '@signpdf/utils';
import type forge from 'node-forge';
import { SignerIcp, type AssinarDigest } from './cms';
import { conferirValidade, dadosDoCertificado } from './certificado';

export interface DocumentoParaAssinar {
  titulo: string;
  /** Cabeçalho (ex.: nome da clínica / dentista). */
  cabecalho?: string;
  texto: string;
}

function quebrarLinhas(texto: string, fonte: PDFFont, tamanho: number, largura: number): string[] {
  const saida: string[] = [];
  for (const par of texto.split('\n')) {
    let atual = '';
    for (const palavra of par.split(' ')) {
      const tentativa = atual ? `${atual} ${palavra}` : palavra;
      if (fonte.widthOfTextAtSize(tentativa, tamanho) > largura && atual) {
        saida.push(atual);
        atual = palavra;
      } else {
        atual = tentativa;
      }
    }
    saida.push(atual);
  }
  return saida;
}

// A fonte padrão do PDF só entende Latin-1: troca o que ficar de fora (ex.: aspas curvas).
const semCaracteresInvalidos = (t: string) =>
  t.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-').replace(/[^\n\x20-\x7E\u00A0-\u00FF]/g, '?');

/** Gera o PDF do documento (A4, texto simples). */
export async function gerarPdf(doc: DocumentoParaAssinar): Promise<Buffer> {
  const pdf = await PDFDocument.create();
  const normal = await pdf.embedFont(StandardFonts.Helvetica);
  const negrito = await pdf.embedFont(StandardFonts.HelveticaBold);
  const margem = 56;
  const largura = 595 - margem * 2;
  const linhas = quebrarLinhas(semCaracteresInvalidos(doc.texto), normal, 11, largura);

  let pagina = pdf.addPage([595, 842]);
  let y = 842 - margem;
  if (doc.cabecalho) {
    pagina.drawText(semCaracteresInvalidos(doc.cabecalho), { x: margem, y, size: 12, font: negrito });
    y -= 22;
  }
  pagina.drawText(semCaracteresInvalidos(doc.titulo).toUpperCase(), { x: margem, y, size: 14, font: negrito });
  y -= 30;
  for (const linha of linhas) {
    if (y < margem + 90) {
      pagina = pdf.addPage([595, 842]); // sobra espaço no rodapé para o carimbo da assinatura
      y = 842 - margem;
    }
    pagina.drawText(linha, { x: margem, y, size: 11, font: normal, color: rgb(0.1, 0.1, 0.1) });
    y -= 15;
  }
  // useObjectStreams: false → PDF "simples", que o @signpdf consegue assinar.
  return Buffer.from(await pdf.save({ useObjectStreams: false }));
}

/** Assina o PDF com certificado ICP-Brasil (A1 ou nuvem). Devolve o PDF assinado. */
export async function assinarPdf(
  pdf: Buffer,
  cadeia: forge.pki.Certificate[],
  assinarDigest: AssinarDigest,
  motivo: string
): Promise<Buffer> {
  conferirValidade(cadeia[0]);
  const { nome } = dadosDoCertificado(cadeia[0]);
  const quando = new Date();
  const comCampo = plainAddPlaceholder({
    pdfBuffer: pdf,
    reason: motivo,
    contactInfo: '-',
    name: nome,
    location: 'Brasil',
    signingTime: quando,
    subFilter: SUBFILTER_ADOBE_PKCS7_DETACHED,
    signatureLength: 16384, // cabe a cadeia ICP-Brasil completa
  });
  return signpdf.sign(comCampo, new SignerIcp(cadeia, assinarDigest), quando);
}
