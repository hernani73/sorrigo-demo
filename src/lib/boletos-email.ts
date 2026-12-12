import { enviarEmail } from '@/lib/enviar-email';
import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { deveEnviarEmail, hojeSaoPaulo, type Pagador } from '@/lib/boletos';
import { moeda } from '@/lib/formatar';
import { configBoleto } from '@/lib/boletos-servidor';
import { escaparHtml, identidadeDoEmail } from '@/lib/lembretes';

/** Cron diário: envia ao pagador o boleto perto do vencimento (e a 2ª via assim que emitida). */
export async function enviarBoletosPorEmail(supabase: SupabaseClient) {
  const config = configBoleto();
  if (!config) return { enviados: 0, falhas: 0 };
  const { data, error } = await supabase
    .from('paciente_boletos')
    .select('*')
    .eq('clinica_id', config.clinicaId)
    .eq('status', 'pendente')
    .is('email_enviado_em', null)
    .not('link', 'is', null);
  if (error) throw error;

  const hoje = hojeSaoPaulo();
  const quem = await identidadeDoEmail(supabase, config.clinicaId);
  let enviados = 0;
  let falhas = 0;

  for (const b of (data ?? []).filter((x) => deveEnviarEmail(x, hoje))) {
    const pagador = b.pagador as Pagador;
    const valor = moeda(b.valor);
    const vencimento = String(b.vencimento).split('-').reverse().join('/');
    const aviso = b.segunda_via > 0 ? ' (2ª via com multa e juros; não pague o boleto anterior)' : '';
    const texto = `Olá ${pagador.nome.split(' ')[0]}, segue o seu boleto${aviso}. Parcela ${b.parcela}/${b.total_parcelas}: ${valor}, vencimento ${vencimento}.`;
    const codigo = b.linha_digitavel ? `Código de barras: ${b.linha_digitavel}` : '';
    const html = `
      <div style="font-family: Arial, sans-serif; font-size: 14px; color: #333; line-height: 1.6; max-width: 520px;">
        <p style="font-size: 16px; font-weight: bold; color: #4048d8; margin: 0 0 12px;">${escaparHtml(quem.nome)}</p>
        <p>${escaparHtml(texto)}</p>
        <p style="margin: 24px 0;">
          <a href="${escaparHtml(b.link)}" style="background: #4048d8; color: #fff; text-decoration: none; padding: 12px 20px; border-radius: 8px; font-weight: bold;">Abrir boleto</a>
        </p>
        <p style="word-break: break-all;">${escaparHtml(codigo)}</p>
        <p style="font-size: 12px; color: #777;">Se você já pagou, desconsidere esta mensagem.</p>
      </div>`;
    try {
      const { error: erroEnvio } = await enviarEmail({
        from: quem.from,
        replyTo: quem.replyTo,
        to: pagador.email,
        subject: `Boleto com vencimento em ${vencimento} - ${quem.nome}`,
        html,
        text: `${texto}\n\nBoleto: ${b.link}\n${codigo}\n\nSe você já pagou, desconsidere esta mensagem.`,
      });
      if (erroEnvio) throw new Error(erroEnvio.message);
      const { error: erroGravar } = await supabase
        .from('paciente_boletos')
        .update({ email_enviado_em: new Date().toISOString() })
        .eq('id', b.id);
      if (erroGravar) throw erroGravar;
      enviados++;
    } catch (erro) {
      console.error('boleto: falha no e-mail', b.id, erro);
      falhas++;
    }
  }
  return { enviados, falhas };
}
