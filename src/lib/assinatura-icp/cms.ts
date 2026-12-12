import 'server-only';
import forge from 'node-forge';
import { Signer } from '@signpdf/utils';

// Monta a assinatura CMS/PKCS#7 destacada (adbe.pkcs7.detached) de um PDF.
// A chave privada nunca entra aqui: quem assina é uma função `assinarDigest`, que
// recebe o SHA-256 dos atributos assinados e devolve a assinatura RSA. No certificado
// A1 essa função usa a chave do arquivo .pfx; na nuvem (BirdID/CSC) ela chama o serviço.

export type AssinarDigest = (digestSha256: Buffer) => Promise<Buffer>;

export function montarCms(
  conteudo: Buffer,
  cadeia: forge.pki.Certificate[],
  quando: Date,
  assinatura: (digest: Buffer) => Buffer
): Buffer {
  const p7 = forge.pkcs7.createSignedData();
  p7.content = forge.util.createBuffer(conteudo.toString('binary'));
  for (const c of cadeia) p7.addCertificate(c);
  p7.addSigner({
    // forge só chama key.sign(md): devolvemos a assinatura que nos deram.
    key: {
      sign: (md: forge.md.MessageDigest) =>
        assinatura(Buffer.from(md.digest().getBytes(), 'binary')).toString('binary'),
    } as unknown as forge.pki.rsa.PrivateKey,
    certificate: cadeia[0],
    digestAlgorithm: forge.pki.oids.sha256,
    authenticatedAttributes: [
      { type: forge.pki.oids.contentType, value: forge.pki.oids.data },
      { type: forge.pki.oids.messageDigest },
      { type: forge.pki.oids.signingTime, value: quando as unknown as string },
    ],
  });
  p7.sign({ detached: true });
  return Buffer.from(forge.asn1.toDer(p7.toAsn1()).getBytes(), 'binary');
}

/** Signer do @signpdf que assina com qualquer fonte de chave (arquivo ou nuvem). */
export class SignerIcp extends Signer {
  constructor(
    private readonly cadeia: forge.pki.Certificate[],
    private readonly assinarDigest: AssinarDigest
  ) {
    super();
  }

  override async sign(pdfBuffer: Buffer, signingTime?: Date): Promise<Buffer> {
    const quando = signingTime ?? new Date();
    // 1ª passada: descobre o digest que precisa ser assinado (mesma data = mesmo digest).
    let digest: Buffer = Buffer.alloc(0);
    montarCms(pdfBuffer, this.cadeia, quando, (d) => {
      digest = d;
      return Buffer.alloc(256);
    });
    const assinatura = await this.assinarDigest(digest);
    // 2ª passada: monta o CMS final com a assinatura verdadeira.
    return montarCms(pdfBuffer, this.cadeia, quando, () => assinatura);
  }
}
