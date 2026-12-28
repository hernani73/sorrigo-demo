import type { Metadata } from 'next';
import { ContatoPrivacidade, PaginaLegal } from '@/components/legal/PaginaLegal';
import { CPF_RESPONSAVEL, ENDERECO_SORRIGO, RESPONSAVEL_SORRIGO } from '@/lib/legal';

export const metadata: Metadata = { title: 'Política de Privacidade — SorriGo' };

export default function PrivacidadePage() {
  return (
    <PaginaLegal titulo="Política de Privacidade">
      <section>
        <p>
          Esta política explica como o SorriGo (sistema de gestão para clínicas odontológicas) trata dados pessoais, em
          conformidade com a Lei Geral de Proteção de Dados (Lei nº 13.709/2018 — LGPD).
        </p>
      </section>

      <section>
        <h2>1. Quem é quem</h2>
        <p className="mb-2">
          SorriGo é o nome do serviço oferecido por {RESPONSAVEL_SORRIGO}, pessoa física, CPF {CPF_RESPONSAVEL},{' '}
          {ENDERECO_SORRIGO}. Contato: <ContatoPrivacidade />.
        </p>
        <ul>
          <li>
            <strong>A clínica</strong> que usa o SorriGo é a <strong>controladora</strong> dos dados dos seus pacientes
            (LGPD, art. 5º, VI): ela decide por que e como esses dados são usados e responde perante o paciente.
          </li>
          <li>
            <strong>O SorriGo</strong> é <strong>operador</strong> desses dados (art. 5º, VII e art. 39): trata os dados
            somente em nome da clínica, conforme as instruções dela e estes termos.
          </li>
          <li>
            Dos dados de cadastro da própria clínica e dos seus usuários (nome, e-mail, plano e cobrança), o SorriGo é{' '}
            <strong>controlador</strong>.
          </li>
        </ul>
      </section>

      <section>
        <h2>2. Dados tratados</h2>
        <ul>
          <li>
            <strong>Clínica e usuários:</strong> nome da clínica, nome e e-mail do responsável e da equipe, dados de
            acesso (a senha é guardada de forma protegida pelo provedor de autenticação), plano e situação da assinatura,
            data e versão do aceite destes termos.
          </li>
          <li>
            <strong>Pacientes (inseridos pela clínica):</strong> identificação e contato (nome, CPF, telefone, e-mail,
            endereço, data de nascimento), convênio, agenda, orçamentos, pagamentos e boletos.
          </li>
          <li>
            <strong>Dados de saúde (sensíveis, art. 5º, II):</strong> anamnese, alergias, odontograma, evolução e
            procedimentos, exames, radiografias e fotografias, prescrições e documentos assinados.
          </li>
          <li>
            <strong>Contatos interessados (CRM):</strong> nome, contato e histórico de atendimento de pessoas que
            procuraram a clínica e ainda não são pacientes, inseridos pela clínica.
          </li>
          <li>
            <strong>Registros técnicos:</strong> histórico de alterações do prontuário (quem, quando, antes e depois),
            ações de suporte e backup, e endereço IP no aceite de termos e na aprovação de orçamento pelo paciente.
          </li>
        </ul>
        <p className="mt-2">
          Dados de cartão de crédito não passam pelo SorriGo: a cobrança é feita pelo Mercado Pago.
        </p>
      </section>

      <section>
        <h2>3. Finalidades e bases legais</h2>
        <ul>
          <li>
            <strong>Atendimento odontológico e prontuário:</strong> tutela da saúde, em procedimento realizado por
            profissional de saúde, e cumprimento de obrigação legal e regulatória (art. 7º, II; art. 11, II, “a” e “f”).
            Por isso o atendimento <em>não depende de consentimento</em>; o paciente é informado sobre o tratamento.
          </li>
          <li>
            <strong>Execução do contrato com a clínica</strong> (art. 7º, V): conta, acesso, suporte, cobrança.
          </li>
          <li>
            <strong>Segurança e prevenção a fraudes</strong>, e <strong>exercício regular de direitos</strong> (art. 7º,
            VI e art. 11, II, “g”).
          </li>
          <li>
            <strong>Mensagens de lembrete e confirmação de consulta:</strong> enviadas pela clínica ao paciente, ligadas
            ao agendamento.
          </li>
        </ul>
        <p className="mt-2">Os dados não são vendidos nem usados para publicidade ou perfilamento.</p>
      </section>

      <section>
        <h2>4. Com quem os dados são compartilhados</h2>
        <p>Para funcionar, o SorriGo usa fornecedores (suboperadores), que só tratam os dados para prestar o serviço:</p>
        <ul>
          <li>Supabase — banco de dados, autenticação e armazenamento de arquivos, em servidores em São Paulo (Brasil);</li>
          <li>Vercel — hospedagem do sistema, com processamento em São Paulo (Brasil) e entrega das páginas pela rede global da Vercel;</li>
          <li>Resend — envio de e-mails (lembretes, orçamentos, avisos), com servidores nos Estados Unidos;</li>
          <li>
            Google (API Gemini) — recursos de inteligência artificial de apoio à equipe (resumo de anamnese, sugestão de
            evolução, mensagens ao paciente), com servidores no exterior. Antes do envio, o SorriGo retira CPF, telefone,
            e-mail e sobrenomes; as respostas são sugestões, revisadas por uma pessoa, e nenhuma decisão é tomada
            automaticamente;
          </li>
          <li>Mercado Pago — assinatura do plano e boletos;</li>
          <li>Memed — prescrição digital, quando a clínica ativa essa integração;</li>
          <li>Serviços de assinatura digital ICP-Brasil (certificado em nuvem), quando a clínica os utiliza.</li>
        </ul>
        <p className="mt-2">
          Integrações escolhidas pela clínica: quando a clínica cria uma chave de API ou configura um webhook para conectar
          assistentes de IA ou automações (por exemplo OpenBot, Gemini, n8n ou Make), essas ferramentas recebem os dados de
          agenda e o cadastro básico dos pacientes (nome, telefone, e-mail, data de nascimento e CPF parcial), nunca o
          prontuário. Elas são contratadas pela própria clínica, que responde por esse uso. Cada acesso pela API fica
          registrado e a chave pode ser revogada a qualquer momento.
        </p>
        <p className="mt-2">
          O banco de dados e os arquivos ficam guardados no Brasil. Há tratamento fora do país no envio de e-mails (Resend, Estados Unidos: nome do paciente, data da consulta e
          valores de orçamento), nos recursos de inteligência artificial (Google, com dados já sem identificadores diretos) e pode haver no suporte técnico dos fornecedores com sede no exterior. Essa
          transferência internacional (art. 33) ocorre para prestar o serviço contratado, conforme os termos de
          tratamento de dados de cada fornecedor. Também podem ser compartilhados dados com autoridades quando a lei
          exigir.
        </p>
      </section>

      <section>
        <h2>5. Por quanto tempo guardamos</h2>
        <ul>
          <li>
            <strong>Prontuário do paciente:</strong> no mínimo <strong>20 anos</strong> a partir do último registro (Lei
            nº 13.787/2018, art. 6º; Código de Ética Odontológica). Por isso o sistema <strong>arquiva</strong> o paciente
            em vez de apagar; a exclusão definitiva só ocorre por decisão expressa do administrador da clínica, com
            confirmação dupla, e é registrada. Mesmo na exclusão definitiva, uma cópia do prontuário fica guardada no
            histórico, fora das telas, até o fim do prazo legal de guarda.
          </li>
          <li>
            <strong>Demais dados:</strong> enquanto a conta da clínica existir e pelo tempo necessário ao cumprimento de
            obrigações legais; depois, são eliminados ou devolvidos à clínica, conforme os Termos de Uso.
          </li>
        </ul>
      </section>

      <section>
        <h2>6. Direitos do titular</h2>
        <p>
          Todo titular pode pedir (art. 18): confirmação de que seus dados são tratados; acesso; correção; anonimização,
          bloqueio ou eliminação de dados desnecessários ou tratados em desacordo com a lei; portabilidade; informação
          sobre com quem os dados foram compartilhados; e, quando houver consentimento, a revogação dele.
        </p>
        <ul>
          <li>
            <strong>Se você é paciente:</strong> faça o pedido à <strong>sua clínica</strong>, que é a controladora. O
            SorriGo oferece à clínica a exportação dos dados do paciente e o arquivamento, para atender você.
          </li>
          <li>
            A eliminação de dados do prontuário pode ser negada durante o prazo de guarda obrigatória (art. 16, I),
            explicando o motivo.
          </li>
          <li>
            <strong>Se você é usuário ou responsável por uma clínica:</strong> escreva para <ContatoPrivacidade />.
          </li>
        </ul>
        <p className="mt-2">Você também pode reclamar à Autoridade Nacional de Proteção de Dados (ANPD).</p>
      </section>

      <section>
        <h2>7. Segurança</h2>
        <ul>
          <li>Cada clínica só acessa os próprios dados (isolamento no banco de dados, por clínica).</li>
          <li>Conexão criptografada (HTTPS); fotos e exames em armazenamento privado, abertos por links temporários.</li>
          <li>Acesso com senha e código de um aplicativo autenticador no celular (segundo fator).</li>
          <li>
            Controle de acesso por perfil: a recepção não vê anamnese, exames nem prescrições; só o administrador da
            clínica pode excluir definitivamente um paciente.
          </li>
          <li>
            Histórico de alterações do prontuário, registro de quem abriu ou exportou cada prontuário e registro das ações
            de suporte e backup.
          </li>
          <li>
            Quem perder o celular do autenticador pede a redefinição pelo contato desta política; a identidade é
            confirmada antes.
          </li>
          <li>Saída automática depois de horas sem uso do sistema.</li>
          <li>Links públicos (orçamento, confirmação de consulta) usam códigos aleatórios e não são indexados por buscadores.</li>
        </ul>
        <p className="mt-2">
          <strong>Incidentes:</strong> ao tomar conhecimento de incidente de segurança que envolva dados da clínica, o
          SorriGo a avisa sem demora. Se o incidente puder causar risco ou dano relevante, a clínica comunica a ANPD e
          os titulares afetados em 3 dias úteis (art. 48 da LGPD e Resolução CD/ANPD nº 15/2024), prazo contado em
          dobro para agentes de pequeno porte nos casos da Resolução CD/ANPD nº 2/2022.
        </p>
      </section>

      <section>
        <h2>8. Encarregado (canal de privacidade)</h2>
        <p>
          Encarregado pelo SorriGo: {RESPONSAVEL_SORRIGO}. Dúvidas, pedidos e reclamações sobre dados pessoais:{' '}
          <ContatoPrivacidade />. Cada clínica também
          deve divulgar o seu próprio encarregado ou canal de contato aos pacientes.
        </p>
      </section>

      <section>
        <h2>9. Cookies e armazenamento no navegador</h2>
        <p>
          Usamos apenas o armazenamento do navegador estritamente necessário para manter sua sessão de login e, na
          assinatura digital, um cookie temporário de segurança. Não usamos cookies de publicidade nem ferramentas de
          rastreamento. Alguns recursos (como a detecção de rosto e de dentes na edição de imagens) carregam arquivos de
          serviços de terceiros (jsDelivr, Google e Hugging Face), sem enviar dados do paciente. O preenchimento de
          endereço pelo CEP consulta o serviço ViaCEP, que recebe apenas o CEP.
        </p>
      </section>

      <section>
        <h2>10. Mudanças</h2>
        <p>
          Podemos atualizar esta política. A versão e a data ficam no topo da página, e a versão aceita pela clínica fica
          registrada. Mudanças relevantes serão comunicadas à clínica.
        </p>
      </section>
    </PaginaLegal>
  );
}
