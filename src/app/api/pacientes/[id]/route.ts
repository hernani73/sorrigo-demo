// Caminho no projeto: src/app/api/pacientes/[id]/route.ts
//
// PATCH arquiva ou reativa o paciente (o padrão): o Código de Ética Odontológica
// obriga a guardar o prontuário e a Lei 13.787/2018 fixa a guarda mínima em 20 anos.
// Arquivado, o paciente some das listas e da agenda, mas tudo continua guardado.
// DELETE apaga de vez (banco e arquivos). É uma escolha explícita da clínica, que só
// vale com a confirmação dupla: o nome do paciente digitado, conferido aqui no servidor.
import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createHash } from "crypto";
import { usuarioDaEquipe } from "@/lib/equipe";
import { supabaseServidor } from "@/lib/supabase-servidor";
import { ehClinicaPrincipal } from "@/lib/remetente";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MOTIVO_MAX = 500; // o banco também corta em 500

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  if (!UUID.test(id)) {
    return NextResponse.json({ error: "id inválido" }, { status: 400 });
  }

  const corpo = (await req.json().catch(() => null)) as
    | { arquivar?: unknown; motivo?: unknown }
    | null;
  if (!corpo || typeof corpo.arquivar !== "boolean") {
    return NextResponse.json({ error: "informe arquivar: true ou false" }, { status: 400 });
  }
  const arquivar = corpo.arquivar;
  const motivo =
    typeof corpo.motivo === "string" && corpo.motivo.trim()
      ? corpo.motivo.trim().slice(0, MOTIVO_MAX)
      : null;

  const supabase = supabaseServidor();
  if (!supabase) {
    console.error("arquivar-paciente: variáveis do Supabase não configuradas");
    return NextResponse.json({ error: "servidor mal configurado" }, { status: 500 });
  }

  // 1) Quem está pedindo? Precisa ser da equipe do gerenciador.
  const acesso = await usuarioDaEquipe(supabase, req);
  if ("erro" in acesso) {
    return NextResponse.json({ error: acesso.erro }, { status: acesso.status });
  }
  const sessao = acesso;

  // Opcional: restringe o arquivamento a e-mails específicos.
  // Na Vercel, crie ADMIN_EMAILS=email1@x.com,email2@x.com
  const admins = (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  // 2) O paciente existe?
  const { data: paciente, error: erroBusca } = await supabase
    .from("pacientes")
    .select("id, clinica_id")
    .eq("id", id)
    .maybeSingle();
  if (erroBusca) {
    console.error("arquivar-paciente: erro na busca", erroBusca);
    return NextResponse.json({ error: "erro ao buscar paciente" }, { status: 500 });
  }
  if (!paciente) {
    return NextResponse.json({ error: "paciente não encontrado" }, { status: 404 });
  }

  // Isolamento multi-tenant: o usuário precisa ser da MESMA clínica do paciente
  // (as rotas de servidor usam service_role e passam por cima da RLS).
  const { data: daClinica } = await supabase.rpc("is_membro", {
    _user_id: sessao.user.id,
    _clinica_id: paciente.clinica_id,
  });
  if (!daClinica) {
    return NextResponse.json({ error: "paciente de outra clínica" }, { status: 403 });
  }
  // ADMIN_EMAILS é uma lista da clínica principal: não pode travar as demais clínicas.
  if (
    admins.length > 0 &&
    ehClinicaPrincipal(paciente.clinica_id, process.env.CLINICA_PRINCIPAL_ID) &&
    !admins.includes((sessao.user.email ?? "").toLowerCase())
  ) {
    return NextResponse.json({ error: "sem permissão para arquivar" }, { status: 403 });
  }

  // 3) Arquiva ou reativa. A função do banco informa ao histórico quem fez.
  const { error: erroUpdate } = await supabase.rpc("arquivar_paciente", {
    p_id: id,
    p_arquivar: arquivar,
    p_motivo: motivo,
    p_usuario_id: sessao.user.id,
    p_usuario_email: sessao.user.email ?? null,
  });
  if (erroUpdate) {
    console.error("arquivar-paciente: erro ao gravar", erroUpdate);
    return NextResponse.json({ error: "erro ao arquivar paciente" }, { status: 500 });
  }

  return NextResponse.json({ ok: true, arquivado: arquivar });
}

const BUCKETS = ["fotos_pacientes", "exames"];

// Apaga do Storage tudo do paciente, no caminho antigo (<id>_ts.jpg na raiz ou pasta <id>/)
// e no novo (<clinica_id>/<id>_ts.jpg e <clinica_id>/<id>/arquivo).
async function apagarArquivos(
  supabase: SupabaseClient,
  bucket: string,
  id: string,
  clinicaId: string | null
) {
  const caminhos = new Set<string>();
  let ok = true;
  const prefixos = clinicaId ? ["", clinicaId] : [""];
  for (const prefixo of prefixos) {
    for (let offset = 0; ; offset += 1000) {
      const { data: soltos, error } = await supabase.storage
        .from(bucket)
        .list(prefixo, { search: id, limit: 1000, offset });
      if (error) {
        console.error(`excluir-paciente: erro ao listar ${bucket}`, error);
        ok = false;
        break;
      }
      for (const f of soltos ?? []) {
        if (f.id && f.name.includes(id)) caminhos.add(prefixo ? `${prefixo}/${f.name}` : f.name);
      }
      if (!soltos || soltos.length < 1000) break;
    }
  }
  const pastas = clinicaId ? [id, `${clinicaId}/${id}`] : [id];
  for (const pasta of pastas) {
    for (let offset = 0; ; offset += 1000) {
      const { data: itens, error } = await supabase.storage.from(bucket).list(pasta, { limit: 1000, offset });
      if (error) {
        console.error(`excluir-paciente: erro ao listar ${bucket}/${pasta}`, error);
        ok = false;
        break;
      }
      for (const f of itens ?? []) {
        if (f.id) caminhos.add(`${pasta}/${f.name}`);
      }
      if (!itens || itens.length < 1000) break;
    }
  }
  const lista = [...caminhos];
  for (let inicio = 0; inicio < lista.length; inicio += 100) {
    const { error } = await supabase.storage.from(bucket).remove(lista.slice(inicio, inicio + 100));
    if (error) {
      console.error(`excluir-paciente: erro ao apagar arquivos de ${bucket}`, error);
      ok = false;
    }
  }
  return ok;
}

function normalizarNome(n: string) {
  return n.normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase();
}

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  if (!UUID.test(id)) {
    return NextResponse.json({ error: "id inválido" }, { status: 400 });
  }
  const corpo = (await req.json().catch(() => null)) as
    | { confirmacao?: unknown; entendiNaoDesfaz?: unknown }
    | null;

  const supabase = supabaseServidor();
  if (!supabase) {
    console.error("excluir-paciente: variáveis do Supabase não configuradas");
    return NextResponse.json({ error: "servidor mal configurado" }, { status: 500 });
  }

  const acesso = await usuarioDaEquipe(supabase, req);
  if ("erro" in acesso) {
    return NextResponse.json({ error: acesso.erro }, { status: acesso.status });
  }
  const sessao = acesso;

  const admins = (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);

  const { data: paciente, error: erroBusca } = await supabase
    .from("pacientes")
    .select("id, nome, cpf, origem, clinica_id")
    .eq("id", id)
    .maybeSingle();
  if (erroBusca) {
    console.error("excluir-paciente: erro na busca", erroBusca);
    return NextResponse.json({ error: "erro ao buscar paciente" }, { status: 500 });
  }
  if (!paciente) {
    return NextResponse.json({ error: "paciente não encontrado" }, { status: 404 });
  }

  const { data: daClinica } = await supabase.rpc("is_membro", {
    _user_id: sessao.user.id,
    _clinica_id: paciente.clinica_id,
  });
  if (!daClinica) {
    return NextResponse.json({ error: "paciente de outra clínica" }, { status: 403 });
  }

  // Exclusão definitiva é irreversível (LGPD art. 18): só o admin DA CLÍNICA do paciente.
  // ADMIN_EMAILS continua valendo como restrição extra, mas só na clínica principal.
  const { data: papel } = await supabase
    .from("clinica_usuarios")
    .select("papel")
    .eq("user_id", sessao.user.id)
    .eq("clinica_id", paciente.clinica_id)
    .eq("ativo", true)
    .maybeSingle();
  const listaDeAdmins =
    admins.length > 0 &&
    ehClinicaPrincipal(paciente.clinica_id, process.env.CLINICA_PRINCIPAL_ID) &&
    !admins.includes((sessao.user.email ?? "").toLowerCase());
  if (papel?.papel !== "admin" || listaDeAdmins) {
    return NextResponse.json({ error: "só o administrador da clínica pode excluir definitivamente" }, { status: 403 });
  }

  // Confirmação dupla, conferida no servidor: marcou que entendeu E digitou o nome.
  if (
    corpo?.entendiNaoDesfaz !== true ||
    typeof corpo.confirmacao !== "string" ||
    normalizarNome(corpo.confirmacao) !== normalizarNome(String(paciente.nome ?? ""))
  ) {
    return NextResponse.json({ error: "confirmação dupla incompleta" }, { status: 400 });
  }

  // Paciente vindo do site: guarda o hash do CPF para o webhook não recriá-lo.
  let cpfHash: string | null = null;
  if (paciente.origem === "site" && paciente.cpf) {
    cpfHash = createHash("sha256").update(String(paciente.cpf).replace(/\D/g, "")).digest("hex");
    const { error } = await supabase.from("pacientes_excluidos").upsert({ cpf_hash: cpfHash, clinica_id: paciente.clinica_id });
    if (error) {
      console.error("excluir-paciente: erro ao registrar exclusão", error);
      return NextResponse.json({ error: "erro ao registrar exclusão" }, { status: 500 });
    }
  }

  const { error: erroDelete } = await supabase.rpc("excluir_paciente", {
    p_id: id,
    p_usuario_id: sessao.user.id,
    p_usuario_email: sessao.user.email ?? null,
  });
  if (erroDelete) {
    console.error("excluir-paciente: erro ao apagar", erroDelete);
    if (cpfHash) await supabase.from("pacientes_excluidos").delete().eq("cpf_hash", cpfHash);
    return NextResponse.json({ error: "erro ao excluir paciente" }, { status: 500 });
  }

  let arquivosOk = true;
  const clinicaId = (paciente.clinica_id as string | null) ?? null;
  for (const bucket of BUCKETS) {
    if (!(await apagarArquivos(supabase, bucket, id, clinicaId))) arquivosOk = false;
  }
  return NextResponse.json({ ok: true, arquivosRemovidos: arquivosOk });
}
