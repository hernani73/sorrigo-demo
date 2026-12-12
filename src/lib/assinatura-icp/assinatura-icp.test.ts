import { describe, expect, it, vi } from 'vitest';
import forge from 'node-forge';

vi.mock('server-only', () => ({}));

import { assinarComChave, lerPfx } from './certificado';
import { assinarDonoTokenNuvem, lerDonoTokenNuvem } from './csc';
import { assinarPdf, gerarPdf } from './pdf';

describe('vinculação do certificado em nuvem', () => {
  const userId = 'c0d0a6b0-1b62-4b6a-9b0d-574fab2199f2';
  const segredo = 'segredo-de-teste';

  it('só reconhece o token no usuário que autorizou e rejeita cookies adulterados', () => {
    const cookie = assinarDonoTokenNuvem(userId, segredo);

    expect(lerDonoTokenNuvem(cookie, segredo)).toBe(userId);
    expect(lerDonoTokenNuvem(cookie, 'outro-segredo')).toBeNull();
    expect(lerDonoTokenNuvem(cookie.replace(userId, 'd0d0a6b0-1b62-4b6a-9b0d-574fab2199f2'), segredo)).toBeNull();
    expect(lerDonoTokenNuvem(`${userId}.invalid`, segredo)).toBeNull();
  });
});

// Certificado de TESTE (autoassinado), gerado na hora, só para provar a mecânica.
function criarPfx(senha: string, vencido = false) {
  const keys = forge.pki.rsa.generateKeyPair(2048);
  const cert = forge.pki.createCertificate();
  cert.publicKey = keys.publicKey;
  cert.serialNumber = '01';
  cert.validity.notBefore = new Date(Date.now() - (vencido ? 2 : 1) * 86400_000 * 365);
  cert.validity.notAfter = new Date(Date.now() + (vencido ? -1 : 1) * 86400_000 * 365);
  const attrs = [{ name: 'commonName', value: 'DENTISTA TESTE:12345678909' }];
  cert.setSubject(attrs);
  cert.setIssuer(attrs);
  cert.sign(keys.privateKey, forge.md.sha256.create());
  const p12 = forge.pkcs12.toPkcs12Asn1(keys.privateKey, [cert], senha);
  return Buffer.from(forge.asn1.toDer(p12).getBytes(), 'binary');
}

describe('assinatura ICP-Brasil (A1)', () => {
  const pfx = criarPfx('segredo');

  it('rejeita senha errada sem expor detalhes', () => {
    expect(() => lerPfx(pfx, 'errada')).toThrow(/senha/);
  });

  it('assina o PDF e a assinatura confere com o certificado', async () => {
    const { chave, cadeia } = lerPfx(pfx, 'segredo');
    const pdf = await gerarPdf({ titulo: 'Atestado', texto: 'Atesto para os devidos fins.\nAção é útil.' });
    const assinado = await assinarPdf(pdf, cadeia, async (d) => assinarComChave(chave, d), 'Teste');

    const texto = assinado.toString('latin1');
    expect(texto).toContain('/SubFilter /adbe.pkcs7.detached');
    const [, , inicio2, tam2] = /\/ByteRange \[(\d+) (\d+) (\d+) (\d+)\]/.exec(texto)!.slice(1).map(Number);
    expect(inicio2 + tam2).toBe(assinado.length);

    // Extrai o CMS e confere a assinatura RSA sobre os atributos autenticados.
    const [, a, b] = /\/ByteRange \[0 (\d+) (\d+) \d+\]/.exec(texto)!.map(Number);
    const hex = assinado.subarray(a + 1, b - 1).toString('latin1').replace(/(00)+$/, '');
    const p7 = forge.pkcs7.messageFromAsn1(forge.asn1.fromDer(forge.util.hexToBytes(hex))) as forge.pkcs7.PkcsSignedData & {
      rawCapture: { signature: string; authenticatedAttributes: forge.asn1.Asn1[]; digestAlgorithm: string };
    };
    const conteudo = Buffer.concat([assinado.subarray(0, a), assinado.subarray(b)]);
    const attrs = forge.asn1.create(forge.asn1.Class.UNIVERSAL, forge.asn1.Type.SET, true, p7.rawCapture.authenticatedAttributes);
    const md = forge.md.sha256.create();
    md.update(forge.asn1.toDer(attrs).getBytes());
    const pub = (cadeia[0].publicKey as forge.pki.rsa.PublicKey);
    expect(pub.verify(md.digest().getBytes(), p7.rawCapture.signature)).toBe(true);

    // O digest do conteúdo dentro dos atributos é o do PDF.
    const esperado = forge.md.sha256.create().update(conteudo.toString('binary')).digest().getBytes();
    expect(forge.asn1.toDer(attrs).getBytes().includes(esperado)).toBe(true);
  }, 30000);

  it('recusa certificado vencido', async () => {
    const { chave, cadeia } = lerPfx(criarPfx('x', true), 'x');
    const pdf = await gerarPdf({ titulo: 'T', texto: 'x' });
    await expect(assinarPdf(pdf, cadeia, async (d) => assinarComChave(chave, d), 'T')).rejects.toThrow(/vencido/);
  }, 30000);
});
