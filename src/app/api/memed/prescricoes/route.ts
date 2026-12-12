import { NextResponse } from 'next/server';
import { podeVerClinico, usuarioDaEquipe } from '@/lib/equipe';
import { supabaseServidor } from '@/lib/supabase-servidor';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TAMANHO_MAX = 500_000; // bytes do JSON da prescrição

// Guarda a prescrição emitida na Memed (evento prescricaoImpressa) no prontuário do paciente.
export async function POST(req: Request) {
  const supabase = supabaseServidor();
  if (!supabase) return NextResponse.json({ error: 'servidor mal configurado' }, { status: 500 });
  const acesso = await usuarioDaEquipe(supabase, req);
  if ('erro' in acesso) return NextResponse.json({ error: acesso.erro }, { status: acesso.status });

  const texto = await req.text();
  if (texto.length > TAMANHO_MAX) return NextResponse.json({ error: 'prescrição grande demais' }, { status: 413 });
  let corpo: { pacienteId?: unknown; profissionalId?: unknown; memedId?: unknown; dados?: unknown };
  try {
    corpo = JSON.parse(texto);
  } catch {
    return NextResponse.json({ error: 'JSON inválido' }, { status: 400 });
  }
  const { pacienteId, profissionalId, memedId, dados } = corpo;
  if (typeof pacienteId !== 'string' || !UUID.test(pacienteId) || (memedId == null) || typeof dados !== 'object' || dados === null) {
    return NextResponse.json({ error: 'dados inválidos' }, { status: 400 });
  }

  const { data: paciente } = await supabase.from('pacientes').select('id, clinica_id').eq('id', pacienteId).maybeSingle();
  if (!paciente) return NextResponse.json({ error: 'paciente não encontrado' }, { status: 404 });
  const daClinica = await podeVerClinico(supabase, acesso.user.id, paciente.clinica_id);
  if (!daClinica) return NextResponse.json({ error: 'paciente de outra clínica ou sem acesso à área clínica' }, { status: 403 });

  let profissionalSalvo: string | null = null;
  if (typeof profissionalId === 'string' && UUID.test(profissionalId)) {
    const { data: profissional, error: erroProfissional } = await supabase
      .from('profissionais')
      .select('id, clinica_id')
      .eq('id', profissionalId)
      .maybeSingle();
    if (erroProfissional) {
      console.error('memed: erro ao verificar profissional', erroProfissional);
      return NextResponse.json({ error: 'não foi possível verificar o profissional' }, { status: 500 });
    }
    if (!profissional || profissional.clinica_id !== paciente.clinica_id) {
      return NextResponse.json({ error: 'profissional inválido para esta clínica' }, { status: 400 });
    }
    profissionalSalvo = profissional.id;
  }

  const { error } = await supabase.from('prescricoes_memed').upsert(
    {
      clinica_id: paciente.clinica_id,
      paciente_id: pacienteId,
      profissional_id: profissionalSalvo,
      memed_id: String(memedId),
      dados,
      excluida_em: null,
    },
    { onConflict: 'clinica_id,memed_id' }
  );
  if (error) {
    console.error('memed: erro ao guardar prescrição', error);
    return NextResponse.json({ error: 'não foi possível guardar a prescrição' }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}

// Marca como excluída a prescrição que o prescritor excluiu na Memed (evento prescricaoExcluida).
// Continua guardada para fins legais, apenas sinalizada.
export async function DELETE(req: Request) {
  const supabase = supabaseServidor();
  if (!supabase) return NextResponse.json({ error: 'servidor mal configurado' }, { status: 500 });
  const acesso = await usuarioDaEquipe(supabase, req);
  if ('erro' in acesso) return NextResponse.json({ error: acesso.erro }, { status: acesso.status });

  const memedId = new URL(req.url).searchParams.get('memedId');
  if (!memedId || memedId.length > 100) return NextResponse.json({ error: 'memedId inválido' }, { status: 400 });

  const { data: linhas, error: erroBusca } = await supabase
    .from('prescricoes_memed')
    .select('id, clinica_id')
    .eq('memed_id', memedId);
  if (erroBusca) {
    console.error('memed: erro ao buscar prescrição para exclusão', erroBusca);
    return NextResponse.json({ error: 'não foi possível excluir a prescrição' }, { status: 500 });
  }
  for (const l of linhas ?? []) {
    if (!(await podeVerClinico(supabase, acesso.user.id, l.clinica_id))) continue;
    const { error } = await supabase
      .from('prescricoes_memed')
      .update({ excluida_em: new Date().toISOString() })
      .eq('id', l.id);
    if (error) {
      console.error('memed: erro ao marcar prescrição como excluída', error);
      return NextResponse.json({ error: 'não foi possível excluir a prescrição' }, { status: 500 });
    }
  }
  return NextResponse.json({ ok: true });
}
