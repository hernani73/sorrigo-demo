import 'server-only';
import { enviarEmail } from '@/lib/enviar-email';
import { remetenteDoSistema } from '@/lib/remetente';
import { escaparHtml, remetentePaciente } from '@/lib/lembretes';

// Para quem vão os avisos de falha (cadastro, assinatura, pagamento).
// Configure AVISOS_SUPORTE_EMAIL na Vercel; sem ele, usa o e-mail do fundador.
function destino(): string {
  return process.env.AVISOS_SUPORTE_EMAIL?.trim() || 'hernanigs@hotmail.com';
}

/**
 * Manda um e-mail curto ao suporte quando algo falha para um dentista, para
 * que alguém entre em contato. Nunca lança: uma falha aqui não pode piorar a
 * resposta ao dentista. Não inclua senhas nem dados de pacientes em `detalhes`.
 */
export async function avisarSuporte(assunto: string, detalhes: Record<string, string | number | null | undefined>): Promise<void> {
  if (!process.env.RESEND_API_KEY) return;
  const linhas = Object.entries(detalhes)
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => `${k}: ${String(v)}`);
  const html = `
    <div style="font-family: Arial, sans-serif; font-size: 14px; color: #333; line-height: 1.6; max-width: 560px;">
      <p style="font-size: 16px; font-weight: bold; color: #b42318; margin: 0 0 12px;">SorriGo: ${escaparHtml(assunto)}</p>
      <ul>${linhas.map((l) => `<li>${escaparHtml(l)}</li>`).join('')}</ul>
      <p style="font-size: 12px; color: #777;">Aviso automático. Entre em contato com o dentista para ajudar.</p>
    </div>`;
  try {
    const { error } = await enviarEmail({
      from: remetenteDoSistema(remetentePaciente()),
      to: destino(),
      subject: `SorriGo: ${assunto}`,
      html,
      text: `${assunto}\n\n${linhas.join('\n')}`,
    });
    if (error) console.error('aviso-suporte: falha no envio', error.message);
  } catch (e) {
    console.error('aviso-suporte: falha no envio', e);
  }
}
