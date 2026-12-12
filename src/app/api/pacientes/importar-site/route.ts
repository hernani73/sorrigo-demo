// Caminho no projeto: src/app/api/pacientes/importar-site/route.ts
import { NextResponse } from "next/server";
import { createHash } from "crypto";
import { segredosIguais, supabaseServidor } from "@/lib/supabase-servidor";

export const runtime = "nodejs";

type ProfileSite = {
  id: string;
  nome_completo: string | null;
  email: string | null;
  telefone: string | null;
  cpf: string | null;
  data_nascimento: string | null; // AAAA-MM-DD (ou DD/MM/AAAA)
  endereco: string | null;
  cidade: string | null;
  convenio: string | null;
  area_interesse: string | null;
  observacoes: string | null;
  consentimento_lgpd: boolean | null;
  consentimento_em: string | null;
};

type WebhookPayload = {
  type: "INSERT" | "UPDATE" | "DELETE";
  table: string;
  record: ProfileSite | null;
};

export const dynamic = "force-dynamic";

// O CPF da ficha do site é digitado pelo próprio paciente e ninguém confere.
// Por isso o vínculo entre ficha e paciente é pelo id da ficha (site_profile_id),
// e não pelo CPF: assim quem digitar o CPF de outra pessoa não consegue
// sobrescrever o cadastro dela no gerenciador.

// Converte DD/MM/AAAA e também AAAA-MM-DD (formato em que o site grava a data).
function converterData(texto: string | null): string | null {
  if (!texto) return null;
  const t = texto.trim();
  const br = t.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  const iso = t.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!br && !iso) return null;
  const [dd, mm, aaaa] = br ? [br[1], br[2], br[3]] : [iso![3], iso![2], iso![1]];
  const d = new Date(`${aaaa}-${mm}-${dd}T00:00:00Z`);
  const valida =
    d.getUTCFullYear() === Number(aaaa) &&
    d.getUTCMonth() + 1 === Number(mm) &&
    d.getUTCDate() === Number(dd);
  return valida ? `${aaaa}-${mm}-${dd}` : null;
}

function vazioParaNull(v: string | null | undefined): string | null {
  const t = typeof v === "string" ? v.trim() : "";
  return t ? t : null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const CAMPOS = [
  "nome",
  "cpf",
  "telefone",
  "endereco",
  "data_nascimento",
  "email",
  "convenio",
  "area_interesse",
  "observacoes_site",
  "consentimento_lgpd",
  "consentimento_em",
] as const;

type Dados = Record<(typeof CAMPOS)[number], string | boolean | null>;

// Campos que uma ficha não vinculada pode completar num paciente existente.
// Consentimento LGPD fica de fora: só vale se vier do próprio paciente.
const COMPLETAVEIS = CAMPOS.filter(
  (c) => c !== "cpf" && c !== "consentimento_lgpd" && c !== "consentimento_em"
);

export async function POST(req: Request) {
  if (!segredosIguais(req.headers.get("x-webhook-secret"), process.env.SITE_WEBHOOK_SECRET)) {
    return NextResponse.json({ error: "não autorizado" }, { status: 401 });
  }

  let payload: WebhookPayload;
  try {
    payload = await req.json();
  } catch {
    return NextResponse.json({ error: "JSON inválido" }, { status: 400 });
  }

  if (payload?.table !== "profiles" || payload.type === "DELETE" || !payload.record) {
    return NextResponse.json({ ignorado: true });
  }

  const p = payload.record;
  if (typeof p.id !== "string" || !UUID.test(p.id)) {
    return NextResponse.json({ error: "ficha sem id válido" }, { status: 400 });
  }

  const nome = vazioParaNull(p.nome_completo);
  const cpf = (vazioParaNull(p.cpf) ?? "").replace(/\D/g, "");

  // Só sincroniza quando a ficha tem o mínimo preenchido
  if (!nome || cpf.length !== 11) {
    return NextResponse.json({ ignorado: "ficha incompleta" });
  }

  const endereco =
    [vazioParaNull(p.endereco), vazioParaNull(p.cidade)].filter(Boolean).join(" - ") || null;

  const dados: Dados = {
    nome,
    cpf,
    telefone: vazioParaNull(p.telefone),
    endereco,
    data_nascimento: converterData(p.data_nascimento),
    email: vazioParaNull(p.email),
    convenio: vazioParaNull(p.convenio),
    area_interesse: vazioParaNull(p.area_interesse),
    observacoes_site: vazioParaNull(p.observacoes),
    consentimento_lgpd: p.consentimento_lgpd === true,
    consentimento_em: vazioParaNull(p.consentimento_em),
  };

  const supabase = supabaseServidor();
  if (!supabase) {
    console.error("importar-site: variáveis do Supabase não configuradas");
    return NextResponse.json({ error: "servidor mal configurado" }, { status: 500 });
  }

  // As fichas do site pertencem a UMA clínica (a principal). Sem isso, a busca por CPF
  // alcançaria pacientes de outras clínicas e o insert cairia na primeira por acaso.
  let clinicaSite = process.env.CLINICA_PRINCIPAL_ID?.trim().toLowerCase() || null;
  if (!clinicaSite) {
    const { data: primeira } = await supabase.from("clinicas").select("id").order("criado_em").limit(1).maybeSingle();
    clinicaSite = (primeira?.id as string | undefined) ?? null;
  }
  if (!clinicaSite) {
    console.error("importar-site: nenhuma clínica para receber a ficha");
    return NextResponse.json({ error: "servidor mal configurado" }, { status: 500 });
  }

  // Paciente do site que foi excluído no gerenciador não deve ser recriado
  const cpfHash = createHash("sha256").update(cpf).digest("hex");
  const { data: excluido } = await supabase
    .from("pacientes_excluidos")
    .select("cpf_hash")
    .eq("cpf_hash", cpfHash)
    .eq("clinica_id", clinicaSite)
    .maybeSingle();
  if (excluido) {
    return NextResponse.json({ ignorado: "paciente excluído no gerenciador" });
  }

  const colunas = ["id", "site_profile_id", ...CAMPOS].join(", ");

  // 1) Ficha já vinculada a um paciente: é o próprio paciente atualizando a ficha.
  const { data: vinculado, error: erroVinculo } = await supabase
    .from("pacientes")
    .select("id, cpf")
    .eq("site_profile_id", p.id)
    .eq("clinica_id", clinicaSite)
    .maybeSingle();
  if (erroVinculo) {
    console.error("importar-site: erro na busca por vínculo", erroVinculo);
    return NextResponse.json({ error: "erro ao buscar paciente" }, { status: 500 });
  }

  if (vinculado) {
    const atualizacao: Partial<Dados> = { ...dados };
    if (vinculado.cpf !== cpf) {
      // Trocou o CPF na ficha: só aceita se nenhum outro paciente já usa esse CPF.
      const { data: outro } = await supabase
        .from("pacientes")
        .select("id")
        .eq("cpf", cpf)
        .eq("clinica_id", clinicaSite)
        .neq("id", vinculado.id)
        .limit(1)
        .maybeSingle();
      if (outro) delete atualizacao.cpf;
    }
    const { error } = await supabase.from("pacientes").update(atualizacao).eq("id", vinculado.id);
    if (error) {
      console.error("importar-site: erro no update", error);
      return NextResponse.json({ error: "erro ao atualizar" }, { status: 500 });
    }
    return NextResponse.json({ ok: true, acao: "atualizado" });
  }

  // 2) Ficha nova. Já existe paciente com esse CPF (cadastrado pela clínica ou
  //    por outra ficha)? Como o CPF não é conferido, não dá para saber se é
  //    a mesma pessoa: só completa campos que estão vazios, sem apagar nada
  //    nem vincular a ficha.
  const { data: existente, error: erroBusca } = await supabase
    .from("pacientes")
    .select(colunas)
    .eq("cpf", cpf)
    .eq("clinica_id", clinicaSite)
    .limit(1)
    .maybeSingle<Record<string, unknown>>();
  if (erroBusca) {
    console.error("importar-site: erro na busca por CPF", erroBusca);
    return NextResponse.json({ error: "erro ao buscar paciente" }, { status: 500 });
  }

  if (existente) {
    const complemento: Partial<Dados> = {};
    for (const campo of COMPLETAVEIS) {
      const atual = existente[campo];
      const novo = dados[campo];
      const vazio = atual === null || atual === undefined || atual === "";
      if (vazio && novo !== null) complemento[campo] = novo;
    }
    if (Object.keys(complemento).length === 0) {
      return NextResponse.json({ ok: true, acao: "sem alterações" });
    }
    const { error } = await supabase.from("pacientes").update(complemento).eq("id", existente.id);
    if (error) {
      console.error("importar-site: erro ao completar cadastro", error);
      return NextResponse.json({ error: "erro ao atualizar" }, { status: 500 });
    }
    return NextResponse.json({ ok: true, acao: "completado" });
  }

  // 3) Paciente novo vindo do site, já vinculado à ficha.
  const { error } = await supabase
    .from("pacientes")
    .insert({ ...dados, origem: "site", site_profile_id: p.id, clinica_id: clinicaSite });
  if (error) {
    console.error("importar-site: erro no insert", error);
    return NextResponse.json({ error: "erro ao inserir" }, { status: 500 });
  }
  return NextResponse.json({ ok: true, acao: "criado" });
}
