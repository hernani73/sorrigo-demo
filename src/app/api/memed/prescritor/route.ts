import { NextResponse } from 'next/server';
import { podeVerClinico, usuarioDaEquipe } from '@/lib/equipe';
import { supabaseServidor } from '@/lib/supabase-servidor';
import { URL_MEMED, ambienteMemed, corpoCadastroPrescritor, faltasDoPrescritor, memedConfigurada } from '@/lib/memed';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CABECALHOS = { Accept: 'application/vnd.api+json', 'Content-Type': 'application/json', 'Cache-Control': 'no-cache' };

type RespostaUsuario = { data?: { attributes?: { token?: string } }; errors?: { detail?: string }[] };

// A tela consulta se a Memed já está configurada (só diz sim/não; as chaves nunca saem do servidor).
export async function GET(req: Request) {
  const supabase = supabaseServidor();
  if (!supabase) return NextResponse.json({ error: 'servidor mal configurado' }, { status: 500 });
  const acesso = await usuarioDaEquipe(supabase, req);
  if ('erro' in acesso) return NextResponse.json({ error: acesso.erro }, { status: acesso.status });
  return NextResponse.json({ configurada: memedConfigurada() });
}

// Devolve o token VÁLIDO do prescritor na Memed (o token muda: é consultado a cada atendimento)
// e o endereço do script. Cadastra o prescritor na primeira vez. As chaves ficam só aqui.
export async function POST(req: Request) {
  const apiKey = process.env.MEMED_API_KEY;
  const secretKey = process.env.MEMED_SECRET_KEY;
  if (!memedConfigurada() || !apiKey || !secretKey) {
    return NextResponse.json({ error: 'A Memed ainda não foi configurada neste sistema.' }, { status: 501 });
  }

  const supabase = supabaseServidor();
  if (!supabase) return NextResponse.json({ error: 'servidor mal configurado' }, { status: 500 });
  const acesso = await usuarioDaEquipe(supabase, req);
  if ('erro' in acesso) return NextResponse.json({ error: acesso.erro }, { status: acesso.status });

  const corpo = (await req.json().catch(() => null)) as { profissionalId?: unknown } | null;
  const id = corpo?.profissionalId;
  if (typeof id !== 'string' || !UUID.test(id)) return NextResponse.json({ error: 'profissional inválido' }, { status: 400 });

  const { data: prof } = await supabase
    .from('profissionais')
    .select('id, nome, nome_completo, cpf, data_nascimento, email, telefone, uf, cro, clinica_id')
    .eq('id', id)
    .maybeSingle();
  if (!prof) return NextResponse.json({ error: 'profissional não encontrado' }, { status: 404 });

  // Isolamento entre clínicas (esta rota usa service_role e ignora a RLS).
  // Prescrever é da área clínica (admin ou dentista).
  const daClinica = await podeVerClinico(supabase, acesso.user.id, prof.clinica_id);
  if (!daClinica) return NextResponse.json({ error: 'profissional de outra clínica ou sem acesso à área clínica' }, { status: 403 });

  const ambiente = ambienteMemed();
  const api = URL_MEMED[ambiente].api;
  const chaves = new URLSearchParams({ 'api-key': apiKey, 'secret-key': secretKey });
  const resposta = { scriptUrl: URL_MEMED[ambiente].script, ambiente };

  try {
    // 1) Já cadastrado? Então só busca o token atual.
    const existente = await fetch(`${api}/sinapse-prescricao/usuarios/${encodeURIComponent(id)}?${chaves}`, { headers: CABECALHOS });
    if (existente.ok) {
      const token = ((await existente.json().catch(() => ({}))) as RespostaUsuario).data?.attributes?.token;
      if (token) return NextResponse.json({ token, ...resposta });
    }

    // 2) Primeira vez: cadastra o prescritor (exige todos os dados).
    const faltas = faltasDoPrescritor(prof);
    if (faltas.length > 0) {
      return NextResponse.json(
        { error: `Complete o cadastro do profissional (Cadastros > Profissionais): ${faltas.join(', ')}.` },
        { status: 422 }
      );
    }
    const res = await fetch(`${api}/sinapse-prescricao/usuarios?${chaves}`, {
      method: 'POST',
      headers: CABECALHOS,
      body: JSON.stringify(corpoCadastroPrescritor(prof)),
    });
    const json = (await res.json().catch(() => ({}))) as RespostaUsuario;
    const token = json.data?.attributes?.token;
    if (!res.ok || !token) {
      console.error('memed: falha ao cadastrar prescritor', res.status, json.errors?.[0]?.detail);
      const detalhe = json.errors?.[0]?.detail;
      return NextResponse.json(
        { error: `A Memed recusou o cadastro do prescritor${detalhe ? `: ${detalhe}` : '. Confira os dados do profissional.'}` },
        { status: 502 }
      );
    }
    return NextResponse.json({ token, ...resposta });
  } catch (e) {
    console.error('memed: erro de rede', e);
    return NextResponse.json({ error: 'Não foi possível falar com a Memed. Tente de novo.' }, { status: 502 });
  }
}
