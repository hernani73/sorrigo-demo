'use client';

import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { Carregando } from '@/components/ui/Carregando';

const LIMITE = 200;
const TABELA_AUSENTE = ['42P01', 'PGRST205'];

type Acesso = { id: number; usuario_email: string | null; acao: 'consulta' | 'exportacao'; em: string };

const ROTULO_ACAO: Record<Acesso['acao'], string> = {
  consulta: 'Abriu o prontuário',
  exportacao: 'Exportou os dados do paciente',
};

/**
 * Quem abriu ou exportou o prontuário e quando (só o admin da clínica vê; o banco
 * também só devolve para o admin). Repetições da mesma pessoa em 10 minutos contam uma vez.
 */
export function AcessosProntuario({ pacienteId }: { pacienteId: string }) {
  const [acessos, setAcessos] = useState<Acesso[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    let ativo = true;
    supabase
      .from('acessos_prontuario')
      .select('id, usuario_email, acao, em')
      .eq('paciente_id', pacienteId)
      .order('em', { ascending: false })
      .limit(LIMITE)
      .then(({ data, error }) => {
        if (!ativo) return;
        // Tabela ainda não criada (migração 20261229 não aplicada): nada registrado ainda.
        if (error && !TABELA_AUSENTE.includes(error.code)) {
          setErro('Não foi possível carregar os acessos: ' + error.message);
        } else if (error) setAcessos([]);
        else setAcessos((data ?? []) as Acesso[]);
        setCarregando(false);
      });
    return () => {
      ativo = false;
    };
  }, [pacienteId]);

  return (
    <div className="mt-4 bg-white p-4 md:p-6 rounded-lg border border-slate-200 space-y-3">
      <div>
        <h2 className="text-sm font-bold text-slate-800">Quem acessou este prontuário</h2>
        <p className="text-xs text-slate-500">
          Cada vez que alguém da equipe abre ou exporta o prontuário fica registrado, sem poder ser apagado.
          Só o administrador da clínica vê esta lista.
        </p>
      </div>
      {carregando ? (
        <Carregando texto="Carregando acessos..." className="text-xs text-slate-500" />
      ) : erro ? (
        <p className="text-sm text-red-600">{erro}</p>
      ) : acessos.length === 0 ? (
        <p className="text-sm text-slate-500">Nenhum acesso registrado ainda.</p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {acessos.map((a) => (
            <li key={a.id} className="py-1.5 flex flex-col sm:flex-row sm:justify-between gap-0.5 text-sm">
              <span className="text-slate-800">{ROTULO_ACAO[a.acao] ?? a.acao}</span>
              <span className="text-xs text-slate-500 whitespace-nowrap">
                {new Date(a.em).toLocaleString('pt-BR')} · {a.usuario_email || 'usuário removido'}
              </span>
            </li>
          ))}
        </ul>
      )}
      {acessos.length === LIMITE && <p className="text-xs text-slate-500">Mostrando os {LIMITE} acessos mais recentes.</p>}
    </div>
  );
}
