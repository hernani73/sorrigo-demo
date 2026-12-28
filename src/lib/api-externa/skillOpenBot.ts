// Skill do OpenBot (https://github.com/nightly-labs/openbot): pasta com SKILL.md, cujo
// cabeçalho YAML tem name, description e example-prompt (até 1.000 caracteres).
//
// Duas versões:
//  - comScripts: vai no pacote baixado no SorriGo. A chave NÃO fica na skill (o OpenBot pede
//    skills sem segredos): fica em sorrigo.env, na pasta de trabalho do agente. O agente
//    chama scripts/sorrigo.ps1 (Windows) ou scripts/sorrigo.sh (macOS/Linux).
//  - sem scripts: genérica (sem chave), usa curl e a variável SORRIGO_API_KEY.

export function skillOpenBot(baseUrl: string, opcoes: { comScripts?: boolean } = {}): string {
  const api = `${baseUrl}/api/v1/external`;
  const scripts = opcoes.comScripts === true;

  const chamada = (metodo: string, caminho: string, campos?: Record<string, string | number>) => {
    if (scripts) {
      const args = Object.entries(campos ?? {}).map(([k, v]) => (/\s/.test(String(v)) ? `"${k}=${v}"` : `${k}=${v}`));
      return [`sorrigo ${metodo} "${caminho}"`, ...args].join(' ');
    }
    const auth = `-H "Authorization: Bearer $SORRIGO_API_KEY"`;
    return campos
      ? `curl -s -X ${metodo} "${api}${caminho}" ${auth} -H "Content-Type: application/json" -d '${JSON.stringify(campos)}'`
      : `curl -s "${api}${caminho}" ${auth}`;
  };

  const acesso = scripts
    ? `- A chave da clínica fica no arquivo \`sorrigo.env\`, na raiz da sua pasta de trabalho. Nunca mostre
  o conteúdo dele, não o copie para dentro desta skill e não o envie a ninguém.
- Para chamar a API, rode o script da pasta \`scripts\` desta skill, usando o caminho completo dele e
  com a sua pasta de trabalho como pasta atual (nos exemplos abaixo, \`sorrigo\` significa):
  - Windows: \`powershell -ExecutionPolicy Bypass -File <pasta desta skill>/scripts/sorrigo.ps1\`
  - macOS e Linux: \`bash <pasta desta skill>/scripts/sorrigo.sh\`
  Dados vão como \`campo=valor\` (com aspas se tiver espaço); o script monta o JSON e devolve a
  resposta da API. O script acha a chave sozinho: variáveis SORRIGO_URL e SORRIGO_API_KEY, ou
  \`sorrigo.env\` na pasta atual, ao lado da pasta da skill ou na pasta do usuário.
- Se o script disser que não achou o \`sorrigo.env\`, peça ao usuário para baixar o arquivo do robô de
  novo no SorriGo (menu Robô de atendimento).`
    : `- Endereço: \`${api}\`
- Chave da clínica na variável de ambiente \`SORRIGO_API_KEY\` (começa com \`sg_live_\`).
  Crie em SorriGo → Integrações. Nunca mostre a chave ao paciente nem a grave em arquivos.`;

  return `---
name: sorrigo-agenda
description: Agenda odontológica SorriGo. Use para buscar ou cadastrar pacientes, ver horários livres dos dentistas, marcar, confirmar, desmarcar e remarcar consultas da clínica pela API do SorriGo.
example-prompt: "Uma paciente com o WhatsApp (15) 99123-4567 quer uma limpeza com a Dra. Ana na próxima semana, de manhã. Veja os horários livres, ofereça três opções e marque a que ela escolher."
---

# SorriGo – agenda da clínica

Você atende pacientes de uma clínica odontológica usando a API do SorriGo.

## Acesso

${acesso}
- Especificação completa: \`${baseUrl}/api/v1/openapi.json\`.
- Datas \`YYYY-MM-DD\`, horas \`HH:MM\`, sempre no horário de Brasília.

## Passo a passo para marcar

1. Ache o paciente pelo telefone de quem escreveu:
   \`${chamada('GET', '/patients?phone=15991234567')}\`
2. Se \`count\` for 0, cadastre (nome completo e telefone):
   \`${chamada('POST', '/patients', { name: 'Maria Souza', phone: '15991234567' })}\`
   Se vier 409 \`patient_exists\`, use \`existing_patient.id\`.
3. Liste os dentistas: \`${chamada('GET', '/professionals')}\`
4. Veja os horários livres (\`days=7\` para a semana):
   \`${chamada('GET', '/availability?professional_id=ID&date=2027-01-15&days=7')}\`
5. Ofereça só horários de \`available_slots\`. Com a escolha do paciente, marque:
   \`${chamada('POST', '/appointments', { patient_id: 'ID', professional_id: 'ID', date: '2027-01-15', start_time: '09:30', procedure: 'Limpeza' })}\`
   Se vier 409 \`slot_unavailable\`, ofereça os horários de \`available_slots\` da resposta.

## Outras ações

- Consultas do paciente: \`${chamada('GET', '/appointments?patient_id=ID')}\`
- Confirmar: \`${chamada('PATCH', '/appointments/ID/status', { status: 'confirmed' })}\`
- Desmarcar: \`${chamada('PATCH', '/appointments/ID/status', { status: 'canceled', reason: 'paciente pediu' })}\`
- Remarcar (pegue o novo horário antes em \`/availability\`; a consulta antiga fica desmarcada):
  \`${chamada('PATCH', '/appointments/ID/status', { status: 'rescheduled', new_date: '2027-01-20', new_start_time: '14:00' })}\`
- Corrigir cadastro: \`${chamada('PATCH', '/patients/ID', { email: 'novo@exemplo.com' })}\`

## Regras

- Nunca invente horários, preços ou diagnósticos. Dúvida clínica: diga que o dentista vai responder.
- Confirme com o paciente nome, dia, hora e dentista antes de marcar, desmarcar ou remarcar.
- Erros vêm como \`{"error":{"code","message","hint"}}\`: siga o \`hint\`. Em 429, espere o tempo de \`Retry-After\`.
- Não repita a mesma chamada em loop. Se algo falhar duas vezes, peça ajuda à recepção da clínica.
- Não guarde dados de pacientes fora do SorriGo (LGPD).

## Alternativa: servidor MCP

Agentes com suporte a MCP podem conectar em \`${baseUrl}/api/v1/mcp\` (HTTP), com o cabeçalho
\`Authorization: Bearer <chave>\`. As ferramentas são as mesmas desta skill.
`;
}
