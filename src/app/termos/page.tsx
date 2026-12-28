import type { Metadata } from 'next';
import { ContatoPrivacidade, PaginaLegal } from '@/components/legal/PaginaLegal';
import { CPF_RESPONSAVEL, ENDERECO_SORRIGO, RESPONSAVEL_SORRIGO } from '@/lib/legal';

export const metadata: Metadata = { title: 'Termos de Uso — SorriGo' };

export default function TermosPage() {
  return (
    <PaginaLegal titulo="Termos de Uso">
      <section>
        <p>
          Estes termos regem o uso do SorriGo por clínicas e profissionais de odontologia. Ao cadastrar a clínica você
          declara que leu e aceita estes termos e a <a href="/privacidade">Política de Privacidade</a>.
        </p>
        <p className="mt-2">
          <strong>Quem oferece o serviço:</strong> SorriGo é o nome do serviço oferecido por {RESPONSAVEL_SORRIGO},
          pessoa física, CPF {CPF_RESPONSAVEL}, {ENDERECO_SORRIGO}. Contato: <ContatoPrivacidade />.
        </p>
      </section>

      <section>
        <h2>1. O serviço</h2>
        <p>
          O SorriGo é um sistema online de gestão de clínica: agenda, prontuário, odontograma, orçamentos, financeiro e
          recursos relacionados, conforme o plano contratado. É uma ferramenta de apoio; as decisões clínicas e a
          responsabilidade técnica pelo atendimento são sempre do cirurgião-dentista.
        </p>
      </section>

      <section>
        <h2>2. Cadastro e conta</h2>
        <ul>
          <li>Quem cadastra a clínica declara ter poderes para isso e informa dados verdadeiros.</li>
          <li>
            Por padrão, o acesso exige senha e um código de aplicativo autenticador no celular (segundo fator). Cada
            pessoa usa o próprio login e não deve compartilhar senha nem código.
          </li>
          <li>A clínica responde por seus usuários, pela guarda das senhas e por tudo que for feito com a sua conta.</li>
          <li>O administrador da clínica define quem tem acesso; o acesso deve ser retirado de quem sair da equipe.</li>
        </ul>
      </section>

      <section>
        <h2>3. Dados dos pacientes: papéis (LGPD)</h2>
        <p>
          A clínica é a <strong>controladora</strong> dos dados dos pacientes e o SorriGo é <strong>operador</strong> (Lei
          nº 13.709/2018, arts. 5º e 39). Esta cláusula funciona como o contrato entre controlador e operador.
        </p>
        <p className="mt-2">
          <strong>A clínica se compromete a:</strong>
        </p>
        <ul>
          <li>
            ter base legal para tratar os dados que insere (no atendimento de saúde, a tutela da saúde e a obrigação
            legal de manter prontuário) e informar os pacientes sobre o tratamento dos seus dados;
          </li>
          <li>atender os pedidos dos pacientes (art. 18) e indicar um canal de contato/encarregado aos pacientes;</li>
          <li>
            comunicar à ANPD e aos titulares os incidentes de segurança que possam causar risco ou dano relevante, no
            prazo de 3 dias úteis do conhecimento (Resolução CD/ANPD nº 15/2024), contado em dobro para agentes de
            pequeno porte nos casos previstos na Resolução CD/ANPD nº 2/2022;
          </li>
          <li>
            ao conectar ferramentas externas pela API ou pelo servidor MCP (por exemplo OpenBot, Gemini, n8n ou Make),
            escolher e contratar essas ferramentas, guardar as chaves de acesso em sigilo, revogá-las quando deixarem de
            ser usadas e informar os pacientes sobre esse uso. Essas ferramentas são contratadas pela clínica e não são
            suboperadores do SorriGo;
          </li>
          <li>
            guardar o prontuário pelo prazo legal (mínimo de 20 anos — Lei nº 13.787/2018) e não excluir dados que
            devam ser mantidos.
          </li>
        </ul>
        <p className="mt-2">
          <strong>O SorriGo se compromete a:</strong>
        </p>
        <ul>
          <li>tratar os dados somente para prestar o serviço e conforme as instruções da clínica;</li>
          <li>manter sigilo e exigir o mesmo de quem acessa os dados em seu nome;</li>
          <li>adotar medidas técnicas e administrativas de segurança (art. 46), incluindo isolamento entre clínicas;</li>
          <li>
            usar suboperadores listados na Política de Privacidade e manter a clínica informada sobre mudanças relevantes;
          </li>
          <li>auxiliar a clínica nos pedidos dos titulares, por exemplo com a exportação dos dados do paciente;</li>
          <li>avisar a clínica sem demora ao tomar conhecimento de incidente que envolva os seus dados;</li>
          <li>ao fim do contrato, devolver (exportar) ou eliminar os dados, ressalvadas as guardas exigidas por lei.</li>
        </ul>
      </section>

      <section>
        <h2>4. Acesso de suporte</h2>
        <p>
          O responsável técnico pelo SorriGo pode acessar dados da clínica somente para suporte, correção de falhas,
          backup e segurança, de forma restrita. As ações feitas pelo painel de suporte do SorriGo ficam registradas; o
          acesso administrativo direto ao banco de dados e à hospedagem, usado para manutenção, não gera registro dentro
          do sistema. Os dados não são usados para outra finalidade.
        </p>
      </section>

      <section>
        <h2>5. Planos, teste grátis e cobrança</h2>
        <ul>
          <li>O cadastro inicia um período de teste de 14 dias, sem cartão e sem fidelidade.</li>
          <li>
            Os recursos de cada plano são liberados conforme a assinatura <strong>confirmada</strong> pelo meio de
            pagamento (Mercado Pago). O valor do plano é cobrado mensalmente.
          </li>
          <li>
            Sem assinatura em dia, o acesso aos dados pode ser suspenso até a regularização. Os dados não são apagados
            por causa da suspensão.
          </li>
        </ul>
      </section>

      <section>
        <h2>6. Cancelamento e saída</h2>
        <p>
          A clínica pode cancelar a qualquer momento e pedir a exportação dos seus dados. Os dados serão eliminados ou
          devolvidos após o cancelamento, respeitados os prazos legais de guarda; cabe à clínica guardar o prontuário
          exportado pelo prazo exigido por lei.
        </p>
      </section>

      <section>
        <h2>7. Uso adequado</h2>
        <p>
          É proibido usar o sistema para fins ilícitos, tentar acessar dados de outra clínica, burlar limites do plano ou
          comprometer a segurança do serviço. O descumprimento pode levar à suspensão da conta.
        </p>
      </section>

      <section>
        <h2>8. Disponibilidade e responsabilidade</h2>
        <p>
          Empregamos esforços razoáveis para manter o serviço disponível e os dados protegidos, mas não há garantia de
          funcionamento ininterrupto nem de cópia de segurança automática. A clínica deve manter seus próprios registros de forma que
          possa atender suas obrigações legais, inclusive exportando periodicamente os dados.
        </p>
      </section>

      <section>
        <h2>9. Alterações e contato</h2>
        <p>
          Estes termos podem ser atualizados; a versão e a data constam no topo e a versão aceita fica registrada.
          Dúvidas: <ContatoPrivacidade />. Lei aplicável: a legislação brasileira.
        </p>
      </section>
    </PaginaLegal>
  );
}
