// GET /api/pacientes/[id]/exportar — cópia dos dados do paciente em JSON (LGPD art. 18, II e V).
// Só a equipe da clínica do paciente. As tabelas vêm do esquema ao vivo: toda tabela com
// clinica_id e paciente_id entra sozinha, sem precisar lembrar de atualizar uma lista.
import { NextResponse } from "next/server";
import { podeVerClinico, usuarioDaEquipe } from "@/lib/equipe";
import { supabaseServidor } from "@/lib/supabase-servidor";
import { lerEsquema } from "@/lib/backup";
import { montarExportacao } from "@/lib/exportar-paciente";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PAGINA = 1000;
// Trilha de acesso e de exclusão não são "dados do paciente" para entregar a ele.
const IGNORAR = ["exclusoes_pacientes", "acessos_prontuario"];

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: "id inválido" }, { status: 400 });

  const supabase = supabaseServidor();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const chave = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabase || !url || !chave) {
    return NextResponse.json({ error: "servidor mal configurado" }, { status: 500 });
  }

  const acesso = await usuarioDaEquipe(supabase, req);
  if ("erro" in acesso) return NextResponse.json({ error: acesso.erro }, { status: acesso.status });

  const { data: paciente } = await supabase.from("pacientes").select("*").eq("id", id).maybeSingle();
  if (!paciente) return NextResponse.json({ error: "paciente não encontrado" }, { status: 404 });

  // Isolamento multi-tenant: service_role ignora a RLS, então a clínica é conferida aqui.
  const { data: daClinica } = await supabase.rpc("is_membro", {
    _user_id: acesso.user.id,
    _clinica_id: paciente.clinica_id,
  });
  if (!daClinica) return NextResponse.json({ error: "paciente de outra clínica" }, { status: 403 });
  // A exportação leva anamnese e exames: só a área clínica (admin ou dentista).
  if (!(await podeVerClinico(supabase, acesso.user.id, paciente.clinica_id as string))) {
    return NextResponse.json({ error: "só admin ou dentista exportam o prontuário" }, { status: 403 });
  }

  try {
    const { porClinica } = await lerEsquema(url, chave);
    const tabelas: Record<string, Record<string, unknown>[]> = {};
    for (const t of porClinica) {
      if (!t.colunas.includes("paciente_id") || IGNORAR.includes(t.nome)) continue;
      const linhas: Record<string, unknown>[] = [];
      for (let inicio = 0; ; inicio += PAGINA) {
        const { data, error } = await supabase
          .from(t.nome)
          .select("*")
          .eq("clinica_id", paciente.clinica_id)
          .eq("paciente_id", id)
          .range(inicio, inicio + PAGINA - 1);
        if (error) throw new Error(`erro ao ler ${t.nome}: ${error.message}`);
        linhas.push(...((data ?? []) as Record<string, unknown>[]));
        if (!data || data.length < PAGINA) break;
      }
      tabelas[t.nome] = linhas;
    }

    const { data: clinica } = await supabase.from("clinicas").select("id, nome").eq("id", paciente.clinica_id).maybeSingle();
    const corpo = montarExportacao({
      geradoEm: new Date(),
      clinica: { id: paciente.clinica_id as string, nome: (clinica?.nome as string | undefined) ?? null },
      paciente,
      tabelas,
    });

    // Trilha de responsabilização (art. 6º, X): quem exportou o quê, sem dados de saúde no log.
    console.info("exportar-paciente", { paciente: id, clinica: paciente.clinica_id, usuario: acesso.user.id });
    // Registro permanente, que o admin da clínica consulta (o log da Vercel dura pouco).
    const { error: erroRegistro } = await supabase.from("acessos_prontuario").insert({
      clinica_id: paciente.clinica_id,
      paciente_id: id,
      usuario_id: acesso.user.id,
      usuario_email: acesso.user.email ?? null,
      acao: "exportacao",
    });
    // Tabela ausente (migração 20261229 ainda não aplicada) não impede a exportação.
    if (erroRegistro && erroRegistro.code !== "42P01" && erroRegistro.code !== "PGRST205") {
      throw new Error("não foi possível registrar a exportação: " + erroRegistro.message);
    }

    return new NextResponse(JSON.stringify(corpo, null, 2), {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="dados-paciente-${id}.json"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    console.error("exportar-paciente: falha", e);
    return NextResponse.json({ error: "não foi possível exportar os dados" }, { status: 500 });
  }
}
