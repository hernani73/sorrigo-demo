// Especificação OpenAPI 3.0 da API externa v1 e a mesma API como "ferramentas" (function
// calling) para agentes de IA. As descrições são o que o modelo lê para decidir o que chamar:
// mantenha-as claras, com o passo a passo esperado.

type Esquema = Record<string, unknown>;

const S = {
  uuid: { type: 'string', format: 'uuid' },
  data: { type: 'string', format: 'date', example: '2027-01-15' },
  hora: { type: 'string', pattern: '^([01]\\d|2[0-3]):[0-5]\\d$', example: '14:30' },
};

const erro: Esquema = {
  type: 'object',
  properties: {
    error: {
      type: 'object',
      properties: {
        code: { type: 'string', description: 'Código estável do erro (ex.: slot_unavailable).' },
        message: { type: 'string' },
        hint: { type: 'string', description: 'O que fazer para corrigir a chamada.' },
        field: { type: 'string' },
        available_slots: { type: 'array', items: { type: 'string' } },
      },
    },
  },
};

const paciente: Esquema = {
  type: 'object',
  properties: {
    id: S.uuid,
    name: { type: 'string' },
    phone: { type: 'string', nullable: true, description: 'Só dígitos, com DDD, sem o 55.' },
    email: { type: 'string', nullable: true },
    birth_date: { ...S.data, nullable: true },
    cpf_masked: { type: 'string', nullable: true, example: '***.456.***-09' },
    archived: { type: 'boolean' },
  },
};

const agendamento: Esquema = {
  type: 'object',
  properties: {
    id: S.uuid,
    patient_id: { ...S.uuid, nullable: true },
    patient_name: { type: 'string', nullable: true },
    professional_id: { ...S.uuid, nullable: true },
    professional_name: { type: 'string', nullable: true },
    date: S.data,
    start_time: S.hora,
    duration_minutes: { type: 'integer' },
    status: { type: 'string', enum: ['scheduled', 'confirmed', 'completed', 'no_show', 'canceled'] },
    procedure: { type: 'string', nullable: true },
    unit: { type: 'string', nullable: true },
    notes: { type: 'string', nullable: true },
    rescheduled_from: { ...S.uuid, nullable: true, description: 'Consulta anterior, quando esta veio de uma remarcação.' },
  },
};

const respostas = (ok: Esquema, codigos: number[] = [400, 401, 403, 404, 429]) => ({
  200: { description: 'OK', content: { 'application/json': { schema: ok } } },
  ...Object.fromEntries(
    codigos.map((c) => [
      c,
      {
        description: ({ 400: 'Dados inválidos (veja hint)', 401: 'Chave ausente, inválida ou revogada', 403: 'Plano sem API', 404: 'Não encontrado nesta clínica', 409: 'Conflito (veja code e hint)', 429: 'Limite de 60 requisições por minuto' } as Record<number, string>)[c],
        content: { 'application/json': { schema: erro } },
      },
    ])
  ),
});

const q = (name: string, description: string, schema: Esquema, required = false) => ({ name, in: 'query', required, description, schema });
const p = (name: string, description: string) => ({ name, in: 'path', required: true, description, schema: S.uuid });

export function especificacaoOpenApi(baseUrl: string) {
  return {
    openapi: '3.0.3',
    info: {
      title: 'SorriGo API',
      version: '1.0.0',
      description:
        'API da agenda odontológica SorriGo para assistentes de IA (OpenBot, Gemini, n8n, Make). ' +
        'Fluxo típico no WhatsApp: (1) searchPatients pelo telefone de quem escreveu; se não achar, createPatient. ' +
        '(2) listProfessionals. (3) getAvailability para ver horários livres. (4) createAppointment com um horário devolvido por getAvailability. ' +
        'Nunca invente horários: use só os de available_slots. Datas em YYYY-MM-DD e horas em HH:MM, no horário de Brasília. ' +
        'Erros vêm como { error: { code, message, hint } }; siga o hint para corrigir a chamada.',
    },
    servers: [{ url: `${baseUrl}/api/v1/external` }],
    security: [{ bearerAuth: [] }, { apiKeyHeader: [] }],
    components: {
      securitySchemes: {
        bearerAuth: { type: 'http', scheme: 'bearer', description: 'Chave da clínica (sg_live_...), criada em Integrações.' },
        apiKeyHeader: { type: 'apiKey', in: 'header', name: 'X-API-Key' },
      },
      schemas: { Patient: paciente, Appointment: agendamento, Error: erro },
    },
    paths: {
      '/patients': {
        get: {
          operationId: 'searchPatients',
          summary: 'Buscar paciente',
          description: 'Busca pacientes da clínica por telefone (melhor para WhatsApp), CPF ou nome. Informe ao menos um. Telefone pode vir com +55, espaços ou traços.',
          parameters: [
            q('phone', 'Telefone com DDD. Ex.: 15991234567 ou +55 15 99123-4567.', { type: 'string' }),
            q('cpf', 'CPF, com ou sem pontuação.', { type: 'string' }),
            q('name', 'Parte do nome (mínimo 3 letras).', { type: 'string' }),
            q('include_archived', 'true para incluir pacientes arquivados.', { type: 'boolean' }),
          ],
          responses: respostas({ type: 'object', properties: { count: { type: 'integer' }, patients: { type: 'array', items: paciente } } }),
        },
        post: {
          operationId: 'createPatient',
          summary: 'Cadastrar paciente',
          description: 'Cadastra um paciente novo. Exige name e phone (ou cpf). Se já existir paciente com o mesmo telefone ou CPF, responde 409 com existing_patient: use esse id.',
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['name'],
                  properties: {
                    name: { type: 'string', description: 'Nome completo.' },
                    phone: { type: 'string', description: 'Telefone com DDD.' },
                    cpf: { type: 'string' },
                    email: { type: 'string' },
                    birth_date: S.data,
                  },
                },
              },
            },
          },
          responses: { ...respostas({ type: 'object', properties: { patient: paciente } }, [400, 401, 403, 409, 429]), 201: { description: 'Criado', content: { 'application/json': { schema: { type: 'object', properties: { patient: paciente } } } } } },
        },
      },
      '/patients/{id}': {
        get: {
          operationId: 'getPatient',
          summary: 'Ver paciente',
          description: 'Dados de um paciente pelo id.',
          parameters: [p('id', 'id do paciente')],
          responses: respostas({ type: 'object', properties: { patient: paciente } }),
        },
        patch: {
          operationId: 'updatePatient',
          summary: 'Atualizar paciente',
          description: 'Atualiza nome, telefone, CPF, e-mail ou data de nascimento. Envie só os campos que mudam.',
          parameters: [p('id', 'id do paciente')],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: { name: { type: 'string' }, phone: { type: 'string' }, cpf: { type: 'string' }, email: { type: 'string' }, birth_date: S.data },
                },
              },
            },
          },
          responses: respostas({ type: 'object', properties: { patient: paciente } }, [400, 401, 403, 404, 409, 429]),
        },
      },
      '/professionals': {
        get: {
          operationId: 'listProfessionals',
          summary: 'Listar dentistas',
          description: 'Dentistas ativos da clínica, com especialidade. Use o id em getAvailability e createAppointment.',
          responses: respostas({
            type: 'object',
            properties: {
              count: { type: 'integer' },
              professionals: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: { id: S.uuid, name: { type: 'string' }, full_name: { type: 'string', nullable: true }, specialty: { type: 'string', nullable: true }, has_custom_schedule: { type: 'boolean' } },
                },
              },
            },
          }),
        },
      },
      '/availability': {
        get: {
          operationId: 'getAvailability',
          summary: 'Horários livres',
          description: 'Horários de início livres de um dentista, já descontando consultas, intervalos e horários passados. Para achar o próximo horário, use days=7. Ofereça ao paciente SOMENTE horários desta lista.',
          parameters: [
            q('professional_id', 'id do dentista (listProfessionals).', S.uuid, true),
            q('date', 'Primeiro dia (YYYY-MM-DD), de hoje em diante.', S.data, true),
            q('duration_minutes', 'Duração da consulta. Padrão 30.', { type: 'integer', default: 30 }),
            q('days', 'Quantos dias a partir de date (1 a 14). Padrão 1.', { type: 'integer', default: 1, minimum: 1, maximum: 14 }),
          ],
          responses: respostas({
            type: 'object',
            properties: {
              professional_id: S.uuid,
              professional_name: { type: 'string' },
              duration_minutes: { type: 'integer' },
              timezone: { type: 'string' },
              days: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    date: S.data,
                    working_hours: { type: 'array', items: { type: 'object', properties: { start: S.hora, end: S.hora } } },
                    available_slots: { type: 'array', items: S.hora },
                  },
                },
              },
            },
          }),
        },
      },
      '/appointments': {
        get: {
          operationId: 'listAppointments',
          summary: 'Listar consultas',
          description: 'Consultas por período (padrão: hoje + 30 dias, máximo 92), filtrando por paciente ou dentista. Use para o paciente saber quando é a consulta dele.',
          parameters: [
            q('patient_id', 'Filtra por paciente.', S.uuid),
            q('professional_id', 'Filtra por dentista.', S.uuid),
            q('start_date', 'Início (padrão: hoje).', S.data),
            q('end_date', 'Fim (padrão: start_date + 30 dias).', S.data),
          ],
          responses: respostas({ type: 'object', properties: { start_date: S.data, end_date: S.data, count: { type: 'integer' }, appointments: { type: 'array', items: agendamento } } }),
        },
        post: {
          operationId: 'createAppointment',
          summary: 'Marcar consulta',
          description: 'Marca consulta. Antes, chame getAvailability e use um horário de available_slots. Se o horário não estiver livre, responde 409 (slot_unavailable) com available_slots para oferecer outro.',
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['patient_id', 'professional_id', 'date', 'start_time'],
                  properties: {
                    patient_id: S.uuid,
                    professional_id: S.uuid,
                    date: S.data,
                    start_time: S.hora,
                    duration_minutes: { type: 'integer', default: 30 },
                    procedure: { type: 'string', description: 'Ex.: Avaliação / Consulta, Limpeza, Retorno.' },
                    notes: { type: 'string', description: 'Observação curta (sem dados clínicos sensíveis).' },
                  },
                },
              },
            },
          },
          responses: { ...respostas({ type: 'object', properties: { appointment: agendamento } }, [400, 401, 403, 404, 409, 429]), 201: { description: 'Criado', content: { 'application/json': { schema: { type: 'object', properties: { appointment: agendamento } } } } } },
        },
      },
      '/appointments/{id}/status': {
        patch: {
          operationId: 'updateAppointmentStatus',
          summary: 'Confirmar, desmarcar ou remarcar',
          description:
            'Muda o status da consulta: confirmed (paciente confirmou), canceled (desmarcou), completed, no_show, scheduled. ' +
            'rescheduled remarca: exige new_date e new_start_time (pegue em getAvailability); a consulta antiga fica desmarcada e a nova é devolvida em appointment.',
          parameters: [p('id', 'id da consulta')],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['status'],
                  properties: {
                    status: { type: 'string', enum: ['confirmed', 'canceled', 'completed', 'no_show', 'scheduled', 'rescheduled'] },
                    reason: { type: 'string', description: 'Motivo (opcional).' },
                    new_date: S.data,
                    new_start_time: S.hora,
                    new_duration_minutes: { type: 'integer' },
                    new_professional_id: S.uuid,
                  },
                },
              },
            },
          },
          responses: respostas(
            { type: 'object', properties: { appointment: agendamento, previous_appointment: { ...agendamento, nullable: true } } },
            [400, 401, 403, 404, 409, 429]
          ),
        },
      },
    },
  };
}

// ---------------------------------------------------------------- ferramentas (function calling)

type Operacao = {
  operationId: string;
  description: string;
  parameters?: { name: string; in: string; required?: boolean; description: string; schema: Esquema }[];
  requestBody?: { content: { 'application/json': { schema: { properties?: Record<string, Esquema>; required?: string[] } } } };
};

/** Tipos aceitos pelo Gemini nas declarações de função (sem format/nullable/example). */
function limpar(s: Esquema): Esquema {
  const { format, nullable, example, default: _d, pattern, ...resto } = s as Record<string, unknown>;
  void format; void nullable; void example; void _d; void pattern;
  if (resto.items) resto.items = limpar(resto.items as Esquema);
  if (resto.properties) {
    resto.properties = Object.fromEntries(Object.entries(resto.properties as Record<string, Esquema>).map(([k, v]) => [k, limpar(v)]));
  }
  return resto;
}

export function ferramentas(baseUrl: string) {
  const spec = especificacaoOpenApi(baseUrl);
  const lista: { name: string; description: string; method: string; path: string; parameters: Esquema }[] = [];
  for (const [path, metodos] of Object.entries(spec.paths)) {
    for (const [metodo, op] of Object.entries(metodos as Record<string, Operacao>)) {
      const props: Record<string, Esquema> = {};
      const required: string[] = [];
      for (const par of op.parameters ?? []) {
        props[par.name] = { ...limpar(par.schema), description: par.description };
        if (par.required) required.push(par.name);
      }
      const corpo = op.requestBody?.content['application/json'].schema;
      for (const [k, v] of Object.entries(corpo?.properties ?? {})) props[k] = limpar(v);
      required.push(...(corpo?.required ?? []));
      lista.push({
        name: op.operationId,
        description: op.description,
        method: metodo.toUpperCase(),
        path,
        parameters: { type: 'object', properties: props, required },
      });
    }
  }
  return {
    base_url: `${baseUrl}/api/v1/external`,
    authentication: 'Cabeçalho "Authorization: Bearer <chave sg_live_...>". Parâmetros de path ({id}) vão no caminho; em GET os demais vão na query string; em POST/PATCH, no corpo JSON.',
    instructions: spec.info.description,
    tools: lista,
    gemini: { function_declarations: lista.map(({ name, description, parameters }) => ({ name, description, parameters })) },
    openai: lista.map(({ name, description, parameters }) => ({ type: 'function', function: { name, description, parameters } })),
  };
}
