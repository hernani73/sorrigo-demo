import { NextResponse } from 'next/server';
import { supabaseServidor } from '@/lib/supabase-servidor';
import { exigirDesenvolvedor } from '@/lib/desenvolvedor';
import { gerarBackup, lerEsquema } from '@/lib/backup';
import { TOKEN_UUID } from '@/lib/publico';
import { gerarSenha } from '@/lib/zip';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

// Baixa o ZIP (protegido por senha) com todos os dados e arquivos de uma clínica. Só para o desenvolvedor.
export async function GET(request: Request, { params }: { params: Promise<{ clinicaId: string }> }) {
  const supabase = supabaseServidor();
  if (!supabase) return NextResponse.json({ erro: 'servidor mal configurado' }, { status: 500 });

  const acesso = await exigirDesenvolvedor(supabase, request);
  if ('erro' in acesso) return NextResponse.json({ erro: acesso.erro }, { status: acesso.status });

  const clinicaId = (await params).clinicaId.toLowerCase();
  if (!TOKEN_UUID.test(clinicaId)) {
    return NextResponse.json({ erro: 'clínica inválida' }, { status: 400 });
  }
  const { data: clinica, error } = await supabase
    .from('clinicas')
    .select('*')
    .eq('id', clinicaId)
    .maybeSingle();
  if (error) return NextResponse.json({ erro: 'erro ao ler a clínica' }, { status: 500 });
  if (!clinica) return NextResponse.json({ erro: 'clínica não encontrada' }, { status: 404 });

  // Registro permanente (a clínica consegue ver): sem registro, não há backup.
  const { error: erroRegistro } = await supabase
    .from('backups_desenvolvedor')
    .insert({ clinica_id: clinicaId, usuario_id: acesso.user.id });
  if (erroRegistro) {
    console.error('Erro ao registrar o backup', erroRegistro);
    return NextResponse.json({ erro: 'erro ao registrar o backup' }, { status: 500 });
  }

  try {
    const esquema = await lerEsquema(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    );
    // Senha nova a cada backup. Vai só na resposta (HTTPS): não é gravada nem registrada.
    const senha = gerarSenha();
    const fluxo = await gerarBackup(supabase, clinica, esquema, senha);
    console.info(`Backup da clínica ${clinicaId} solicitado pelo usuário ${acesso.user.id}`);

    // Com hora no nome, para saber qual senha é de qual arquivo.
    const momento = new Date().toISOString().slice(0, 19).replace('T', '_').replace(/:/g, '');
    const slug = String(clinica.slug).replace(/[^a-z0-9-]/gi, '_');
    return new Response(fluxo, {
      headers: {
        'Content-Type': 'application/zip',
        'Content-Disposition': `attachment; filename="backup-${slug}-${momento}.zip"`,
        'X-Backup-Senha': senha,
        'Cache-Control': 'no-store',
      },
    });
  } catch (erro) {
    console.error('Erro ao gerar backup', erro);
    return NextResponse.json({ erro: 'erro ao gerar o backup' }, { status: 500 });
  }
}
