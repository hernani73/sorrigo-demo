// GET  /api/v1/external/patients?phone=&cpf=&name=  → busca pacientes da clínica
// POST /api/v1/external/patients                    → cadastra (recusa CPF ou telefone repetido)
import {
  cpfFormatado,
  ErroValidacao,
  exigirCpf,
  exigirData,
  exigirTelefone,
  pacienteParaApi,
  telefoneFormatado,
  textoOpcional,
  type PacienteBanco,
} from '@/lib/api-externa/basico';
import { corpoJson, erroApi, okApi, opcoesCors, rotaExterna } from '@/lib/api-externa/servidor';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const OPTIONS = opcoesCors;

export const GET = rotaExterna(async (ctx, req) => {
  const q = new URL(req.url).searchParams;
  const phone = q.get('phone')?.trim();
  const cpf = q.get('cpf')?.trim();
  const name = q.get('name')?.trim();
  const incluirArquivados = q.get('include_archived') === 'true';
  if (!phone && !cpf && !name) {
    throw new ErroValidacao('phone', 'Informe phone, cpf ou name.', 'No WhatsApp, busque pelo telefone de quem escreveu.');
  }

  let achados: PacienteBanco[];
  if (cpf) achados = await ctx.dados.pacientesPorCpf(exigirCpf(cpf));
  else if (phone) achados = await ctx.dados.pacientesPorTelefone(exigirTelefone(phone));
  else {
    if ((name ?? '').length < 3) throw new ErroValidacao('name', 'name precisa de pelo menos 3 letras.');
    achados = await ctx.dados.pacientesPorNome(name!);
  }
  if (!incluirArquivados) achados = achados.filter((p) => !p.arquivado_em);
  if (achados.length === 1) ctx.pacienteId = achados[0].id;
  return okApi({ count: achados.length, patients: achados.map(pacienteParaApi) });
});

export const POST = rotaExterna(async (ctx, req) => {
  const b = await corpoJson(req);
  const nome = textoOpcional(b.name, 'name', 150);
  if (!nome || nome.length < 3) {
    throw new ErroValidacao('name', 'name é obrigatório (nome completo do paciente).');
  }
  const tel = b.phone !== undefined && b.phone !== null ? exigirTelefone(b.phone) : null;
  const cpf = b.cpf !== undefined && b.cpf !== null && b.cpf !== '' ? exigirCpf(b.cpf) : null;
  if (!tel && !cpf) {
    throw new ErroValidacao('phone', 'Informe phone ou cpf.', 'O telefone (WhatsApp) basta para cadastrar.');
  }
  const email = textoOpcional(b.email, 'email', 200);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new ErroValidacao('email', 'email inválido.');
  const nascimento = b.birth_date ? exigirData(b.birth_date, 'birth_date') : null;

  // Duplicidade: devolve o id existente para a IA reaproveitar.
  const repetido = (cpf && (await ctx.dados.pacientesPorCpf(cpf))[0]) || (tel && (await ctx.dados.pacientesPorTelefone(tel))[0]);
  if (repetido) {
    ctx.pacienteId = repetido.id;
    return erroApi(409, 'patient_exists', 'Já existe paciente com esse CPF ou telefone.',
      'Use o paciente existente (existing_patient.id). Para corrigir dados, use PATCH /patients/{id}.',
      { existing_patient: pacienteParaApi(repetido) });
  }

  const novo = await ctx.dados.criarPaciente({
    nome,
    telefone: tel ? telefoneFormatado(tel) : null,
    cpf: cpf ? cpfFormatado(cpf) : null,
    email,
    data_nascimento: nascimento,
  });
  ctx.pacienteId = novo.id;
  return okApi({ patient: pacienteParaApi(novo) }, 201);
});
