import { NextResponse } from 'next/server';
import { usuarioDaEquipe } from '@/lib/equipe';
import { supabaseServidor } from '@/lib/supabase-servidor';
import { dadosDoCnpj } from '@/lib/cnpj';
import { somenteDigitos, validarCNPJ } from '@/lib/fornecedores';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const SEM_CACHE = { 'Cache-Control': 'no-store' };

// Consulta pública de CNPJ (BrasilAPI) para preencher o cadastro de fornecedor.
// Só a equipe; só CNPJ válido; nada do paciente é enviado.
export async function GET(request: Request) {
  const supabase = supabaseServidor();
  if (!supabase) return NextResponse.json({ erro: 'servidor mal configurado' }, { status: 500 });
  const acesso = await usuarioDaEquipe(supabase, request);
  if ('erro' in acesso) return NextResponse.json({ erro: acesso.erro }, { status: acesso.status });

  const cnpj = somenteDigitos(new URL(request.url).searchParams.get('cnpj'));
  if (!validarCNPJ(cnpj)) {
    return NextResponse.json({ erro: 'CNPJ inválido. Confira os números.' }, { status: 400, headers: SEM_CACHE });
  }

  try {
    const r = await fetch(`https://brasilapi.com.br/api/cnpj/v1/${cnpj}`, {
      signal: AbortSignal.timeout(8000),
      headers: { Accept: 'application/json' },
    });
    if (r.status === 404) {
      return NextResponse.json({ erro: 'CNPJ não encontrado na Receita.' }, { status: 404, headers: SEM_CACHE });
    }
    if (!r.ok) throw new Error(`BrasilAPI ${r.status}`);
    const dados = dadosDoCnpj(await r.json());
    if (!dados) throw new Error('resposta sem razão social');
    return NextResponse.json({ dados }, { headers: SEM_CACHE });
  } catch (e) {
    console.error('Consulta de CNPJ falhou', e);
    return NextResponse.json(
      { erro: 'Não foi possível consultar o CNPJ agora. Preencha os dados à mão.' },
      { status: 502, headers: SEM_CACHE }
    );
  }
}
