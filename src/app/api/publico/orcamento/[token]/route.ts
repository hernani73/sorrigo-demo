import { NextResponse } from 'next/server';
import { clinicaExibida } from '@/lib/clinica-servidor';
import { supabaseServidor } from '@/lib/supabase-servidor';
import { type OrcamentoPublico, lerOrcamento, podeAprovar } from '@/lib/orcamentos-servidor';
import { hojeSaoPaulo } from '@/lib/formatar';
import { TOKEN_UUID } from '@/lib/publico';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Rota aberta (sem login) da página /orcamento/<token>. O token é aleatório e só
// dá acesso a este orçamento. Não devolve e-mail nem CPF completos do paciente.

function paraPaciente(o: OrcamentoPublico) {
  const cpf = o.paciente?.cpf?.replace(/\D/g, '') ?? '';
  return {
    numero: o.numero,
    status: o.status,
    tipo: o.tipo,
    itens: o.itens.map((i) => ({ procedimento: i.procedimento, dente: i.dente ?? null, face: i.face ?? null, valor: i.valor })),
    subtotal: o.subtotal,
    desconto: o.desconto,
    total: o.total,
    entrada: o.entrada,
    parcelas: o.parcelas,
    forma_pagamento: o.forma_pagamento,
    validade: o.validade,
    observacoes: o.observacoes,
    criado_em: o.criado_em,
    aprovado_em: o.aprovado_em,
    aprovado_pelo_paciente: o.aprovado_pelo_paciente,
    assinatura: o.assinatura_paciente,
    assinado_em: o.assinado_em,
    paciente: o.paciente?.nome ?? '',
    cpfFinal: cpf.length >= 4 ? cpf.slice(-4) : null,
    profissional: o.profissional
      ? { nome: o.profissional.nome_completo || o.profissional.nome, cro: o.profissional.cro }
      : null,
    convenio: o.convenio?.nome ?? null,
    podeAprovar: podeAprovar(o),
  };
}

async function carregar(token: string) {
  const supabase = supabaseServidor();
  if (!supabase) return { erro: NextResponse.json({ erro: 'servidor mal configurado' }, { status: 500 }) };
  if (!TOKEN_UUID.test(token)) return { erro: NextResponse.json({ erro: 'link inválido' }, { status: 404 }) };
  const o = await lerOrcamento(supabase, { token });
  if (!o) return { erro: NextResponse.json({ erro: 'orçamento não encontrado' }, { status: 404 }) };
  return { supabase, o };
}

export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const r = await carregar(token);
  if ('erro' in r) return r.erro;
  const { nome } = await clinicaExibida(r.supabase, r.o.clinica_id);
  return NextResponse.json({ ...paraPaciente(r.o), clinica: nome }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const r = await carregar(token);
  if ('erro' in r) return r.erro;
  const { supabase, o } = r;

  let acao: unknown;
  let assinatura: unknown;
  try {
    ({ acao, assinatura } = await request.json());
  } catch {
    return NextResponse.json({ erro: 'JSON inválido' }, { status: 400 });
  }
  if (acao !== 'aprovar') return NextResponse.json({ erro: 'ação inválida' }, { status: 400 });
  if (!podeAprovar(o)) {
    return NextResponse.json({ erro: 'este orçamento não pode mais ser aprovado pelo link' }, { status: 409 });
  }

  // Assinatura desenhada (opcional): PNG em data URL, com limite de tamanho.
  let assinaturaPng: string | null = null;
  if (typeof assinatura === 'string' && assinatura) {
    if (!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(assinatura) || assinatura.length > 400_000) {
      return NextResponse.json({ erro: 'assinatura inválida' }, { status: 400 });
    }
    assinaturaPng = assinatura;
  }
  const agora = new Date().toISOString();
  const hoje = hojeSaoPaulo();
  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? null;

  const { data: aprovado, error } = await supabase
    .from('orcamentos')
    .update({
      status: 'APROVADO',
      aprovado_em: agora,
      aprovado_pelo_paciente: true,
      ...(assinaturaPng ? { assinatura_paciente: assinaturaPng, assinado_em: agora, assinatura_ip: ip } : {}),
    })
    .eq('id', o.id)
    .in('status', ['RASCUNHO', 'ENVIADO'])
    .or(`validade.is.null,validade.gte.${hoje}`)
    .select('id')
    .maybeSingle();
  if (error) {
    console.error('orçamento público: falha ao aprovar', error);
    return NextResponse.json({ erro: 'não foi possível registrar' }, { status: 500 });
  }
  if (!aprovado) return NextResponse.json({ erro: 'o orçamento foi alterado; atualize a página' }, { status: 409 });
  const atualizado = await lerOrcamento(supabase, { id: o.id });
  const { nome } = await clinicaExibida(supabase, o.clinica_id);
  return NextResponse.json({ ...paraPaciente(atualizado ?? o), clinica: nome });
}
