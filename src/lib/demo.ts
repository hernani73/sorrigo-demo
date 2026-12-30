// Modo demonstração (NEXT_PUBLIC_DEMO=true): mostra a faixa de aviso, preenche o
// login de demonstração e impede que o sistema contate pessoas reais. Nenhum
// e-mail é enviado e os links de WhatsApp abrem sem destinatário.

export const MODO_DEMO = process.env.NEXT_PUBLIC_DEMO === 'true';

/**
 * Primeira tela depois de entrar: a agenda. Na demo, sábado e domingo abrem no CRM,
 * porque os dados fictícios não têm consultas no fim de semana.
 */
export function rotaInicial(agora = new Date(), demo = MODO_DEMO): '/agenda' | '/crm' {
  const dia = new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'America/Sao_Paulo' }).format(agora);
  return demo && (dia === 'Sat' || dia === 'Sun') ? '/crm' : '/agenda';
}

export const DEMO_EMAIL = process.env.NEXT_PUBLIC_DEMO_EMAIL || 'demo@sorrigo.com.br';
export const DEMO_SENHA = process.env.NEXT_PUBLIC_DEMO_SENHA || '';

/**
 * A demo entra sozinha: o usuário e a senha são fictícios e fixos. O formulário só
 * aparece se a entrada automática falhar.
 */
export const ENTRADA_AUTOMATICA = MODO_DEMO && DEMO_SENHA !== '';

/** Para onde vai quem clica em "Sair" na demo. */
export const SITE_SORRIGO = 'https://www.sorrigo.com.br/';

/** Link do WhatsApp. Na demo, sem número: abre só a mensagem para escolher o contato. */
export function urlWhatsApp(numero: string, mensagem = ''): string {
  const destino = MODO_DEMO ? '' : numero;
  return `https://wa.me/${destino}${mensagem ? `?text=${encodeURIComponent(mensagem)}` : ''}`;
}

/**
 * Abre a conversa no WhatsApp. Na demo não abre nada: mostra a mensagem que seria
 * enviada, para o visitante ver o recurso sem contatar ninguém.
 */
export function abrirWhatsApp(url: string): void {
  if (MODO_DEMO) {
    let texto = '';
    try {
      texto = new URL(url).searchParams.get('text') ?? '';
    } catch {
      /* link inválido: mostra só o aviso */
    }
    window.alert(
      'Demonstração: nenhuma mensagem é enviada.\n\n' +
        (texto ? `No sistema real, o WhatsApp abriria com esta mensagem para o paciente:\n\n${texto}` : '')
    );
    return;
  }
  window.open(url, '_blank', 'noopener,noreferrer');
}

/** Link de avaliação no Google usado na demo (fictício). */
export const LINK_AVALIACAO_DEMO = 'https://exemplo.com.br/avalie-a-clinica';
