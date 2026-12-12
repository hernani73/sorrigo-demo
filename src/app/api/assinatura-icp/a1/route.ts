import { NextResponse } from 'next/server';
import { assinarComChave, lerPfx } from '@/lib/assinatura-icp/certificado';
import { assinarPdf, gerarPdf } from '@/lib/assinatura-icp/pdf';
import { exigirEquipe, lerDocumento, respostaPdf } from '@/lib/assinatura-icp/rota';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Assina um documento com certificado A1 (e-CPF / e-CNPJ, arquivo .pfx).
// O arquivo e a senha vêm só nesta requisição, ficam na memória e NÃO são gravados.
export async function POST(req: Request) {
  const acesso = await exigirEquipe(req);
  if ('erro' in acesso) return acesso.erro;

  const form = await req.formData().catch(() => null);
  const arquivo = form?.get('certificado');
  const senha = form?.get('senha');
  if (!form || !(arquivo instanceof File) || typeof senha !== 'string' || !senha) {
    return NextResponse.json({ error: 'envie o certificado e a senha' }, { status: 400 });
  }
  if (arquivo.size > 200_000) return NextResponse.json({ error: 'arquivo de certificado grande demais' }, { status: 400 });

  const doc = lerDocumento(form.get('titulo'), form.get('texto'), form.get('cabecalho'));
  if (typeof doc === 'string') return NextResponse.json({ error: doc }, { status: 400 });

  try {
    const { chave, cadeia } = lerPfx(Buffer.from(await arquivo.arrayBuffer()), senha);
    const pdf = await gerarPdf(doc);
    const assinado = await assinarPdf(pdf, cadeia, async (d) => assinarComChave(chave, d), doc.titulo);
    return respostaPdf(assinado, `${doc.titulo.replace(/[^\w-]+/g, '_')}-assinado.pdf`);
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'não foi possível assinar' }, { status: 422 });
  }
}
