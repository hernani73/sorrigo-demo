import 'server-only';
import forge from 'node-forge';

export interface DadosCertificado {
  /** Nome do titular (CN). */
  nome: string;
  /** Fim da validade. */
  validoAte: Date;
  /** Número do certificado. */
  serie: string;
}

export function dadosDoCertificado(cert: forge.pki.Certificate): DadosCertificado {
  return {
    nome: String(cert.subject.getField('CN')?.value ?? 'Titular do certificado'),
    validoAte: cert.validity.notAfter,
    serie: cert.serialNumber,
  };
}

/** Recusa certificado vencido ou ainda não válido. */
export function conferirValidade(cert: forge.pki.Certificate, agora = new Date()) {
  if (agora < cert.validity.notBefore) throw new Error('O certificado ainda não está válido.');
  if (agora > cert.validity.notAfter) throw new Error('O certificado está vencido.');
}

/** Lê um arquivo .pfx/.p12 (certificado A1). A senha e a chave só existem em memória. */
export function lerPfx(pfx: Buffer, senha: string): {
  chave: forge.pki.rsa.PrivateKey;
  cadeia: forge.pki.Certificate[]; // o certificado do titular vem primeiro
} {
  let p12: forge.pkcs12.Pkcs12Pfx;
  try {
    p12 = forge.pkcs12.pkcs12FromAsn1(forge.asn1.fromDer(pfx.toString('binary')), senha);
  } catch {
    throw new Error('Não foi possível abrir o certificado. Confira o arquivo e a senha.');
  }

  const chaves = p12.getBags({ bagType: forge.pki.oids.pkcs8ShroudedKeyBag })[forge.pki.oids.pkcs8ShroudedKeyBag] ?? [];
  const chaveBag = chaves[0] ?? (p12.getBags({ bagType: forge.pki.oids.keyBag })[forge.pki.oids.keyBag] ?? [])[0];
  const chave = chaveBag?.key as forge.pki.rsa.PrivateKey | undefined;
  if (!chave) throw new Error('O arquivo não tem chave privada.');

  const certs = (p12.getBags({ bagType: forge.pki.oids.certBag })[forge.pki.oids.certBag] ?? [])
    .map((b) => b.cert)
    .filter((c): c is forge.pki.Certificate => Boolean(c));
  const modulo = chave.n.toString(16);
  const titular = certs.find((c) => (c.publicKey as forge.pki.rsa.PublicKey).n.toString(16) === modulo);
  if (!titular) throw new Error('O arquivo não tem o certificado do titular.');

  return { chave, cadeia: [titular, ...certs.filter((c) => c !== titular)] };
}

/** Assina o digest SHA-256 com a chave do arquivo (RSASSA-PKCS1-v1_5). */
export function assinarComChave(chave: forge.pki.rsa.PrivateKey, digest: Buffer): Buffer {
  const md = {
    algorithm: 'sha256',
    digest: () => forge.util.createBuffer(digest.toString('binary')),
  } as unknown as forge.md.MessageDigest;
  return Buffer.from(chave.sign(md, 'RSASSA-PKCS1-V1_5'), 'binary');
}
