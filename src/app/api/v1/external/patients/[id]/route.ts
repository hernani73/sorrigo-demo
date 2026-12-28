// GET   /api/v1/external/patients/{id} → um paciente
// PATCH /api/v1/external/patients/{id} → atualiza nome, telefone, e-mail, CPF ou nascimento
import {
  cpfFormatado,
  ErroValidacao,
  exigirCpf,
  exigirData,
  exigirTelefone,
  exigirUuid,
  pacienteParaApi,
  telefoneFormatado,
  textoOpcional,
} from '@/lib/api-externa/basico';
import { corpoJson, erroApi, okApi, opcoesCors, rotaExterna } from '@/lib/api-externa/servidor';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const OPTIONS = opcoesCors;

const naoEncontrado = () =>
  erroApi(404, 'patient_not_found', 'Paciente não encontrado nesta clínica.', 'Busque o paciente com GET /patients?phone=... para obter o id.');

export const GET = rotaExterna<{ id: string }>(async (ctx, _req, { id }) => {
  const pid = exigirUuid(id, 'id');
  const p = await ctx.dados.pacientePorId(pid);
  if (!p) return naoEncontrado();
  ctx.pacienteId = p.id;
  return okApi({ patient: pacienteParaApi(p) });
});

export const PATCH = rotaExterna<{ id: string }>(async (ctx, req, { id }) => {
  const pid = exigirUuid(id, 'id');
  const atual = await ctx.dados.pacientePorId(pid);
  if (!atual) return naoEncontrado();
  ctx.pacienteId = atual.id;

  const b = await corpoJson(req);
  const campos: Record<string, unknown> = {};
  if (b.name !== undefined) {
    const nome = textoOpcional(b.name, 'name', 150);
    if (!nome || nome.length < 3) throw new ErroValidacao('name', 'name precisa de pelo menos 3 letras.');
    campos.nome = nome;
  }
  if (b.phone !== undefined) {
    const tel = exigirTelefone(b.phone);
    const outro = (await ctx.dados.pacientesPorTelefone(tel)).find((p) => p.id !== pid);
    if (outro) {
      return erroApi(409, 'phone_in_use', 'Esse telefone já pertence a outro paciente.', undefined, { existing_patient_id: outro.id });
    }
    campos.telefone = telefoneFormatado(tel);
  }
  if (b.cpf !== undefined) {
    const cpf = exigirCpf(b.cpf);
    const outro = (await ctx.dados.pacientesPorCpf(cpf)).find((p) => p.id !== pid);
    if (outro) {
      return erroApi(409, 'cpf_in_use', 'Esse CPF já pertence a outro paciente.', undefined, { existing_patient_id: outro.id });
    }
    campos.cpf = cpfFormatado(cpf);
  }
  if (b.email !== undefined) {
    const email = textoOpcional(b.email, 'email', 200);
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new ErroValidacao('email', 'email inválido.');
    campos.email = email;
  }
  if (b.birth_date !== undefined) campos.data_nascimento = b.birth_date ? exigirData(b.birth_date, 'birth_date') : null;

  if (Object.keys(campos).length === 0) {
    throw new ErroValidacao('body', 'Nada para atualizar.', 'Campos aceitos: name, phone, cpf, email, birth_date.');
  }
  const p = await ctx.dados.atualizarPaciente(pid, campos);
  if (!p) return naoEncontrado();
  return okApi({ patient: pacienteParaApi(p) });
});
