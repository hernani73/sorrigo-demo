// Visão de suporte SOMENTE LEITURA de uma clínica, só para o desenvolvedor (2FA).
// Mostra agenda e números gerais. Não traz prontuário, anamnese, exames, prescrições, contato nem
// financeiro do paciente (LGPD). Exige um motivo, e cada abertura vai para acoes_desenvolvedor.
import { NextResponse } from 'next/server';
import { supabaseServidor } from '@/lib/supabase-servidor';
import { exigirDesenvolvedor } from '@/lib/desenvolvedor';
import { idValido, validarMotivoSuporte } from '@/lib/adminClinicas';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const DIA = 24 * 60 * 60 * 1000;
const dia = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = supabaseServidor();
  if (!supabase) return NextResponse.json({ erro: 'servidor mal configurado' }, { status: 500 });
  const acesso = await exigirDesenvolvedor(supabase, request);
  if ('erro' in acesso) return NextResponse.json({ erro: acesso.erro }, { status: acesso.status });
  if (!idValido(id)) return NextResponse.json({ erro: 'clínica inválida' }, { status: 400 });

  const motivo = validarMotivoSuporte(((await request.json().catch(() => null)) as { motivo?: unknown } | null)?.motivo);
  if ('erro' in motivo) return NextResponse.json({ erro: motivo.erro }, { status: 400 });

  const { data: clinica } = await supabase.from('clinicas').select('id, nome').eq('id', id).maybeSingle();
  if (!clinica) return NextResponse.json({ erro: 'clínica não encontrada' }, { status: 404 });

  // Registra ANTES de devolver qualquer dado: se o registro falhar, nada é mostrado.
  const { error: erroLog } = await supabase.from('acoes_desenvolvedor').insert({
    clinica_id: id,
    acao: 'suporte_visao',
    detalhes: { motivo: motivo.ok },
    usuario_id: acesso.user.id,
    usuario_email: acesso.user.email ?? null,
  });
  if (erroLog) return NextResponse.json({ erro: 'não foi possível registrar o acesso' }, { status: 500 });

  const agora = Date.now();
  const [agenda, ativos, arquivados, profissionais] = await Promise.all([
    supabase
      .from('agendamentos')
      .select('data, hora_inicio, duracao_minutos, paciente_nome, procedimento, prestador, unidade, status')
      .eq('clinica_id', id)
      .gte('data', dia(agora - 7 * DIA))
      .lte('data', dia(agora + 14 * DIA))
      .order('data')
      .order('hora_inicio')
      .limit(300),
    supabase.from('pacientes').select('id', { count: 'exact', head: true }).eq('clinica_id', id).is('arquivado_em', null),
    supabase.from('pacientes').select('id', { count: 'exact', head: true }).eq('clinica_id', id).not('arquivado_em', 'is', null),
    supabase.from('profissionais').select('id', { count: 'exact', head: true }).eq('clinica_id', id),
  ]);

  const consultas = agenda.data ?? [];
  const porStatus: Record<string, number> = {};
  for (const c of consultas) porStatus[c.status as string] = (porStatus[c.status as string] ?? 0) + 1;

  return NextResponse.json(
    {
      clinica: clinica.nome,
      pacientes: { ativos: ativos.count ?? 0, arquivados: arquivados.count ?? 0 },
      profissionais: profissionais.count ?? 0,
      agenda: { janela: '7 dias atrás até 14 dias à frente', porStatus, consultas },
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
