import { NextResponse } from 'next/server';
import { clinicaExibida } from '@/lib/clinica-servidor';
import { supabaseServidor } from '@/lib/supabase-servidor';
import { hojeSaoPaulo } from '@/lib/formatar';
import { TOKEN_UUID } from '@/lib/publico';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Rota aberta (sem login) usada pela página /confirmar/<token>, enviada ao paciente.
// O token é aleatório e só dá acesso a este agendamento. Devolvemos o mínimo:
// primeiro nome, data, hora, profissional e unidade.

const CAMPOS = 'id, clinica_id, data, hora_inicio, paciente_nome, prestador, unidade, status';

interface LinhaAgendamento {
  id: string;
  clinica_id: string;
  data: string;
  hora_inicio: string;
  paciente_nome: string;
  prestador: string;
  unidade: string;
  status: string;
}

function resumo(ag: LinhaAgendamento) {
  return {
    primeiroNome: ag.paciente_nome.split(' ')[0],
    data: ag.data,
    hora: ag.hora_inicio.slice(0, 5),
    prestador: ag.prestador,
    unidade: ag.unidade,
    status: ag.status,
    // Depois do dia da consulta, ou se já foi atendida, o link não altera mais nada.
    podeAlterar: ag.data >= hojeSaoPaulo() && !['ATENDIDO', 'FALTOU'].includes(ag.status),
  };
}

async function buscar(token: string) {
  const supabase = supabaseServidor();
  if (!supabase) return { erro: NextResponse.json({ erro: 'servidor mal configurado' }, { status: 500 }) };
  if (!TOKEN_UUID.test(token)) return { erro: NextResponse.json({ erro: 'link inválido' }, { status: 404 }) };
  const { data } = await supabase
    .from('agendamentos')
    .select(CAMPOS)
    .eq('confirmacao_token', token)
    .maybeSingle();
  if (!data) return { erro: NextResponse.json({ erro: 'link inválido ou consulta removida' }, { status: 404 }) };
  return { supabase, ag: data as LinhaAgendamento };
}

export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const r = await buscar(token);
  if ('erro' in r) return r.erro;
  const { nome } = await clinicaExibida(r.supabase, r.ag.clinica_id);
  return NextResponse.json({ ...resumo(r.ag), clinica: nome }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const r = await buscar(token);
  if ('erro' in r) return r.erro;
  const { supabase, ag } = r;

  let acao: unknown;
  try {
    ({ acao } = await request.json());
  } catch {
    return NextResponse.json({ erro: 'JSON inválido' }, { status: 400 });
  }
  if (acao !== 'confirmar' && acao !== 'desmarcar') {
    return NextResponse.json({ erro: 'ação inválida' }, { status: 400 });
  }
  if (!resumo(ag).podeAlterar) {
    return NextResponse.json({ erro: 'esta consulta não pode mais ser alterada pelo link' }, { status: 409 });
  }

  const alteracoes =
    acao === 'confirmar'
      ? { status: 'CONFIRMADO', confirmado_em: new Date().toISOString(), confirmado_por: 'PACIENTE' }
      : { status: 'DESMARCADO', confirmado_em: null, confirmado_por: 'PACIENTE' };

  const { data, error } = await supabase
    .from('agendamentos')
    .update(alteracoes)
    .eq('id', ag.id)
    .eq('confirmacao_token', token)
    .eq('data', ag.data)
    .eq('hora_inicio', ag.hora_inicio)
    .eq('status', ag.status)
    .gte('data', hojeSaoPaulo())
    .not('status', 'in', '(ATENDIDO,FALTOU)')
    .select(CAMPOS)
    .maybeSingle();
  if (error) {
    console.error('confirmação pública: falha ao atualizar', error);
    return NextResponse.json({ erro: 'não foi possível registrar' }, { status: 500 });
  }
  if (!data) return NextResponse.json({ erro: 'a consulta foi alterada; atualize a página' }, { status: 409 });

  const { nome } = await clinicaExibida(supabase, ag.clinica_id);
  return NextResponse.json({ ...resumo(data as LinhaAgendamento), clinica: nome });
}
