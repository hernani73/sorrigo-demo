'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Download } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { Carregando } from '@/components/ui/Carregando';

// Tela do desenvolvedor. A permissão é conferida no servidor (rotas de API):
// quem não for o desenvolvedor só vê a recusa, sem nenhum dado.

interface Clinica {
  id: string;
  nome: string;
  slug: string;
  status: string;
  plano: string;
}

async function pedir(caminho: string): Promise<Response> {
  const { data } = await supabase.auth.getSession();
  const resposta = await fetch(caminho, {
    headers: data.session ? { Authorization: `Bearer ${data.session.access_token}` } : {},
  });
  if (!resposta.ok) {
    const corpo = await resposta.json().catch(() => null);
    throw new Error(corpo?.erro ?? `erro ${resposta.status}`);
  }
  return resposta;
}

export default function PaginaBackup() {
  const [clinicas, setClinicas] = useState<Clinica[] | null>(null);
  const [erro, setErro] = useState('');
  const [gerando, setGerando] = useState<string | null>(null);
  // Senhas dos backups desta visita. Ficam só na memória da página.
  const [senhas, setSenhas] = useState<{ arquivo: string; senha: string }[]>([]);

  useEffect(() => {
    if (!senhas.length) return;
    const avisar = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', avisar);
    return () => window.removeEventListener('beforeunload', avisar);
  }, [senhas.length]);

  useEffect(() => {
    pedir('/api/desenvolvedor/backup')
      .then((r) => r.json())
      .then((corpo) => setClinicas(corpo.clinicas))
      .catch((e: Error) => setErro(e.message));
  }, []);

  async function baixar(clinica: Clinica) {
    setErro('');
    setGerando(clinica.id);
    try {
      const resposta = await pedir(`/api/desenvolvedor/backup/${clinica.id}`);
      const nome =
        resposta.headers.get('content-disposition')?.match(/filename="([^"]+)"/)?.[1] ??
        `backup-${clinica.slug}.zip`;
      const senha = resposta.headers.get('x-backup-senha') ?? '';
      const url = URL.createObjectURL(await resposta.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = nome;
      link.click();
      setSenhas((atuais) => [{ arquivo: nome, senha }, ...atuais]);
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (e) {
      setErro(`Não foi possível gerar o backup de ${clinica.nome}: ${(e as Error).message}`);
    } finally {
      setGerando(null);
    }
  }

  return (
    <main className="min-h-screen bg-background text-slate-700 p-6">
      <div className="max-w-2xl mx-auto space-y-4">
        <div className="flex items-center justify-between">
          <h1 className="text-lg font-bold text-slate-800">Backup por clínica</h1>
          <Link href="/agenda" className="text-xs text-marca-700 hover:underline">
            Voltar ao sistema
          </Link>
        </div>
        <p className="text-xs text-slate-500">
          Cada arquivo ZIP traz os dados (JSON e Excel), as fotos e os exames de uma única clínica, criptografados
          (AES-256) com uma senha gerada na hora. Abra com 7-Zip ou WinRAR.
        </p>

        {erro && <p role="alert" className="text-sm text-red-600">{erro}</p>}
        {!clinicas && !erro && <Carregando texto="Carregando..." className="text-sm text-slate-500" />}

        {senhas.length > 0 && (
          <section className="rounded-xl border border-amber-300 bg-amber-50 p-3 space-y-2">
            <p className="text-xs font-semibold text-amber-800">
              Guarde a senha agora: ela não fica salva em lugar nenhum e some ao sair desta página.
            </p>
            {senhas.map((s) => (
              <div key={s.arquivo} className="text-xs">
                <p className="text-slate-500 break-all">{s.arquivo}</p>
                <div className="flex flex-wrap items-center gap-2">
                  <code className="text-sm font-semibold text-slate-800 select-all break-all">{s.senha}</code>
                  <button
                    type="button"
                    onClick={() => navigator.clipboard.writeText(s.senha)}
                    className="text-marca-700 hover:underline"
                  >
                    Copiar
                  </button>
                </div>
              </div>
            ))}
          </section>
        )}

        {clinicas && (
          <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
            {clinicas.map((c) => (
              <li key={c.id} className="flex items-center justify-between gap-3 p-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-800 truncate">{c.nome}</p>
                  <p className="text-xs text-slate-400 truncate">
                    {c.slug} · {c.plano} · {c.status}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => baixar(c)}
                  disabled={gerando !== null}
                  className="inline-flex items-center gap-1.5 bg-marca-600 hover:bg-marca-700 disabled:opacity-50 text-white text-xs font-semibold px-3 py-2 rounded-lg shrink-0"
                >
                  <Download size={14} />
                  {gerando === c.id ? 'Gerando...' : 'Baixar backup'}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </main>
  );
}
