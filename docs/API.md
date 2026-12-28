# API externa v1 do SorriGo

API REST para assistentes de IA (OpenBot, Gemini, Claude, Codex) e automações (n8n, Make)
marcarem consultas sem automação de navegador.

- Base: `https://<seu-dominio>/api/v1/external`
- Especificação OpenAPI 3.0: `/api/v1/openapi.json` (pública)
- Funções prontas para function calling (Gemini e OpenAI): `/api/v1/tools.json` (pública)
- Servidor MCP (HTTP, JSON-RPC 2.0): `/api/v1/mcp`
- Skill do OpenBot (SKILL.md): `/api/v1/openbot/skill`
- Planos: Consultório e Sistema + site, com a assinatura em dia (teste grátis incluso).

## Acesso

1. O admin da clínica abre **Integrações** e cria uma chave (`sg_live_...`). Ela aparece uma única vez.
2. Toda chamada envia `Authorization: Bearer <chave>` (ou `X-API-Key: <chave>`).
3. Limite: 60 requisições por minuto por chave. Acima disso: `429` com `Retry-After`.

O banco guarda só o SHA-256 da chave. A chave pode ser revogada na hora, em Integrações.

## Isolamento e LGPD

- Cada chave pertence a uma clínica. Toda consulta da API passa pela classe `Dados`
  (`src/lib/api-externa/servidor.ts`), que sempre filtra por `clinica_id`; há teste
  automático garantindo isso para cada método.
- A API só alcança agenda e cadastro básico (nome, telefone, e-mail, nascimento, CPF parcial).
  Prontuário, anamnese, exames e financeiro ficam fora.
- Cada chamada fica em `api_acessos` (rota, status, paciente afetado), visível em Integrações.

## Endpoints

| Método | Caminho | Uso |
|---|---|---|
| GET | `/patients?phone=&cpf=&name=` | Buscar paciente (telefone é o ideal no WhatsApp) |
| POST | `/patients` | Cadastrar (`409 patient_exists` devolve o paciente existente) |
| GET | `/patients/{id}` | Ver paciente |
| PATCH | `/patients/{id}` | Atualizar nome, telefone, CPF, e-mail ou nascimento |
| GET | `/professionals` | Dentistas ativos |
| GET | `/availability?professional_id=&date=&duration_minutes=&days=` | Horários livres já calculados |
| GET | `/appointments?patient_id=&professional_id=&start_date=&end_date=` | Consultas do período |
| POST | `/appointments` | Marcar (`409 slot_unavailable` traz `available_slots`) |
| PATCH | `/appointments/{id}/status` | `confirmed`, `canceled`, `completed`, `no_show`, `scheduled` ou `rescheduled` |

Remarcar (`rescheduled`) exige `new_date` e `new_start_time`. A consulta antiga fica
desmarcada e a nova volta em `appointment`, com `rescheduled_from` apontando para a antiga.

### Horários livres

Calculados a partir dos **horários de atendimento** do dentista (Cadastros → Profissionais →
relógio), com até dois turnos por dia. Sem horários cadastrados, vale a grade padrão da agenda
(08:00 às 19:30, de 30 em 30 minutos). Consultas desmarcadas não ocupam horário, e horários
já passados não aparecem. A gravação usa uma trava no banco (`api_reservar_horario`): duas
marcações simultâneas no mesmo horário nunca passam.

### Erros

Sempre no formato:

```json
{ "error": { "code": "slot_unavailable", "message": "Esse horário já está ocupado.", "hint": "Ofereça ao paciente um dos horários em available_slots.", "available_slots": ["10:00", "10:30"] } }
```

| Status | Quando |
|---|---|
| 400 | Dados inválidos (`field` e `hint` dizem o que corrigir) |
| 401 | Chave ausente, inválida ou revogada |
| 403 | Plano sem API ou assinatura suspensa |
| 404 | Não existe nesta clínica |
| 409 | Conflito: horário ocupado, fora do expediente, paciente repetido ou arquivado |
| 429 | Limite por minuto |

## Webhooks

Configurados em Integrações. Eventos: `appointment.created`, `appointment.updated` e
`appointment.canceled`, inclusive quando a recepção mexe na agenda pela tela, porque o disparo
é um gatilho no banco (`pg_net`).

Cabeçalhos: `X-Sorrigo-Event`, `X-Sorrigo-Timestamp` e
`X-Sorrigo-Signature: sha256=<hex>`, que é o HMAC-SHA256 de `"<timestamp>.<corpo bruto>"`
com o segredo do webhook. Para conferir em Node.js:

```js
const esperado = 'sha256=' + crypto.createHmac('sha256', SEGREDO).update(`${req.headers['x-sorrigo-timestamp']}.${corpoBruto}`).digest('hex');
const valido = crypto.timingSafeEqual(Buffer.from(esperado), Buffer.from(req.headers['x-sorrigo-signature']));
```

Recuse avisos com timestamp mais velho que 5 minutos.

## OpenBot

O [OpenBot](https://github.com/nightly-labs/openbot) usa skills: pastas com `SKILL.md`.

1. Em Integrações, crie uma chave e clique em **Baixar skill do OpenBot**.
2. Crie a pasta `sorrigo-agenda` nas skills do OpenBot e coloque o `SKILL.md` dentro.
3. Defina a variável de ambiente `SORRIGO_API_KEY` com a chave.

Agentes com MCP (Claude, Codex) podem, em vez disso, conectar o servidor MCP em
`/api/v1/mcp` com o cabeçalho `Authorization: Bearer <chave>`.

## Banco

Migração `supabase/migrations/20261231_api_externa.sql` (rodar uma vez no SQL Editor).
