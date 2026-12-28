// Ajuda: perguntas frequentes e regras do formulário de contato (/ajuda).
// Ao mudar o nome de um botão ou tela, atualize as respostas.

export const TIPOS_MENSAGEM = ['Dúvida', 'Comentário', 'Crítica'] as const;
export type TipoMensagem = (typeof TIPOS_MENSAGEM)[number];

export const MENSAGEM_MIN = 10;
export const MENSAGEM_MAX = 3000;

export function validarMensagem(
  tipo: unknown,
  mensagem: unknown
): { tipo: TipoMensagem; mensagem: string } | { erro: string } {
  if (typeof tipo !== 'string' || !(TIPOS_MENSAGEM as readonly string[]).includes(tipo)) {
    return { erro: 'escolha o tipo da mensagem' };
  }
  const texto = typeof mensagem === 'string' ? mensagem.trim() : '';
  if (texto.length < MENSAGEM_MIN) return { erro: `escreva pelo menos ${MENSAGEM_MIN} caracteres` };
  if (texto.length > MENSAGEM_MAX) return { erro: `a mensagem passa de ${MENSAGEM_MAX} caracteres` };
  return { tipo: tipo as TipoMensagem, mensagem: texto };
}

export const PERGUNTAS: { p: string; r: string }[] = [
  { p: 'Como cadastro um paciente?', r: 'Toque em Novo e depois em Novo paciente. Informe o telefone para poder usar o WhatsApp.' },
  { p: 'Como marco uma consulta?', r: 'Toque em Novo e depois em Novo agendamento.' },
  { p: 'Como envio o lembrete ao paciente?', r: 'Na agenda, use o botão do WhatsApp no horário marcado. A mensagem vai com o link de confirmação.' },
  { p: 'Esqueci a senha. E agora?', r: 'Na tela de entrada, toque em “Esqueci a senha” e siga o e-mail recebido.' },
  { p: 'Perdi o celular com o aplicativo autenticador.', r: 'Escreva pelo formulário abaixo ou para o e-mail no fim desta página. Sua identidade é confirmada antes da redefinição.' },
  { p: 'Como dou acesso à recepção ou a outro dentista?', r: 'O administrador cria um login para cada pessoa em Cadastros → Equipe e acessos.' },
  { p: 'O que o perfil Recepção não vê?', r: 'Anamnese, exames e imagens, prescrições e o histórico do prontuário. O odontograma aparece só para consulta.' },
  { p: 'Posso excluir um paciente?', r: 'O padrão é arquivar, porque o prontuário precisa ser guardado por pelo menos 20 anos. A exclusão definitiva é só do administrador.' },
  { p: 'Existe cópia de segurança automática?', r: 'Não há garantia de cópia automática. Exporte seus dados periodicamente e guarde-os em local protegido.' },
  { p: 'Onde vejo meu plano e a cobrança?', r: 'No menu da sua conta (suas iniciais), em Assinatura e plano.' },
  { p: 'O sistema parece fora do ar.', r: 'Abra a página Status, pelo menu da sua conta, para ver se há falha.' },
];
