import 'server-only';
import { createHmac, timingSafeEqual } from 'node:crypto';
import forge from 'node-forge';

// Cliente do padrão CSC (Cloud Signature Consortium) usado pelos certificados em nuvem,
// como o BirdID (Soluti). O titular autoriza por OAuth2 e confirma a assinatura no
// aplicativo do provedor; a chave privada nunca sai do provedor.
// Precisa de credenciais de integrador junto ao provedor (veja .env.example).

export interface ConfigCsc {
  baseUrl: string;
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}

export function configCsc(env = process.env): ConfigCsc | null {
  const baseUrl = env.CSC_BASE_URL?.replace(/\/+$/, '');
  const clientId = env.CSC_CLIENT_ID;
  const clientSecret = env.CSC_CLIENT_SECRET;
  const redirectUri = env.CSC_REDIRECT_URI;
  if (!baseUrl || !clientId || !clientSecret || !redirectUri) return null;
  return { baseUrl, clientId, clientSecret, redirectUri };
}

export function assinarDonoTokenNuvem(userId: string, segredo: string): string {
  const assinatura = createHmac('sha256', segredo).update(`icp-token-owner:${userId}`).digest('hex');
  return `${userId}.${assinatura}`;
}

export function lerDonoTokenNuvem(cookie: string | null | undefined, segredo: string): string | null {
  if (!cookie) return null;
  const separador = cookie.lastIndexOf('.');
  if (separador < 0) return null;

  const userId = cookie.slice(0, separador);
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId)) return null;

  const recebido = Buffer.from(cookie.slice(separador + 1), 'hex');
  const esperado = Buffer.from(
    createHmac('sha256', segredo).update(`icp-token-owner:${userId}`).digest('hex'),
    'hex'
  );
  return recebido.length === esperado.length && timingSafeEqual(recebido, esperado) ? userId : null;
}

const OID_SHA256 = '2.16.840.1.101.3.4.2.1';
const OID_RSA_SHA256 = '1.2.840.113549.1.1.11';

async function chamar<T>(cfg: ConfigCsc, caminho: string, corpo: unknown, token?: string): Promise<T> {
  const res = await fetch(`${cfg.baseUrl}${caminho}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(corpo),
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    throw new Error(String(json.error_description ?? json.error ?? `Falha no serviço de assinatura (${res.status}).`));
  }
  return json as T;
}

export function urlDeAutorizacao(cfg: ConfigCsc, state: string): string {
  const q = new URLSearchParams({
    response_type: 'code',
    client_id: cfg.clientId,
    redirect_uri: cfg.redirectUri,
    scope: 'signature',
    state,
  });
  return `${cfg.baseUrl}/oauth2/authorize?${q}`;
}

export async function trocarCodigo(cfg: ConfigCsc, code: string): Promise<string> {
  const res = await fetch(`${cfg.baseUrl}/oauth2/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      redirect_uri: cfg.redirectUri,
    }),
  });
  const json = (await res.json().catch(() => ({}))) as { access_token?: string };
  if (!res.ok || !json.access_token) throw new Error('Não foi possível autorizar a assinatura em nuvem.');
  return json.access_token;
}

/** Certificado do titular (e a cadeia) guardado na nuvem. */
export async function certificadosDaNuvem(
  cfg: ConfigCsc,
  token: string
): Promise<{ credentialId: string; cadeia: forge.pki.Certificate[] }> {
  const lista = await chamar<{ credentialIDs?: string[] }>(cfg, '/credentials/list', {}, token);
  const credentialId = lista.credentialIDs?.[0];
  if (!credentialId) throw new Error('Nenhum certificado encontrado nesta conta.');
  const info = await chamar<{ cert?: { certificates?: string[] } }>(
    cfg,
    '/credentials/info',
    { credentialID: credentialId, certificates: 'chain' },
    token
  );
  const base64 = info.cert?.certificates ?? [];
  if (base64.length === 0) throw new Error('O serviço não devolveu o certificado.');
  const cadeia = base64.map((c) =>
    forge.pki.certificateFromAsn1(forge.asn1.fromDer(Buffer.from(c, 'base64').toString('binary')))
  );
  return { credentialId, cadeia };
}

/** Pede ao serviço que assine o digest (o titular confirma pelo PIN/OTP ou aplicativo). */
export async function assinarNaNuvem(
  cfg: ConfigCsc,
  token: string,
  credentialId: string,
  digest: Buffer,
  otp?: string
): Promise<Buffer> {
  const hash = digest.toString('base64');
  const auth = await chamar<{ SAD?: string }>(
    cfg,
    '/credentials/authorize',
    { credentialID: credentialId, numSignatures: 1, hash: [hash], ...(otp ? { OTP: otp } : {}) },
    token
  );
  if (!auth.SAD) throw new Error('A assinatura não foi autorizada.');
  const r = await chamar<{ signatures?: string[] }>(
    cfg,
    '/signatures/signHash',
    { credentialID: credentialId, SAD: auth.SAD, hash: [hash], hashAlgo: OID_SHA256, signAlgo: OID_RSA_SHA256 },
    token
  );
  const assinatura = r.signatures?.[0];
  if (!assinatura) throw new Error('O serviço não devolveu a assinatura.');
  return Buffer.from(assinatura, 'base64');
}
