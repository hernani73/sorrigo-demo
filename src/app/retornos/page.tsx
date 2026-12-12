'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { CalendarCheck, Check, Clock, MessageCircle, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { formatarDataISO, formatarTelefoneWhatsApp } from '@/lib/agenda';
import { diasAte, mensagemRetorno, somarMeses, type GrupoRetorno } from '@/lib/retornos';
import { carregarRetornos, type RetornoNaLista } from '@/lib/retornos-dados';
import { useClinicaAtual } from '@/lib/useClinicaAtual';
import { RecuperarPacientes } from '@/components/retornos/RecuperarPacientes';
import { dataBR } from '@/lib/formatar';
import { avisar } from '@/lib/avisos';
import { Carregando } from '@/components/ui/Carregando';
import { urlWhatsApp } from '@/lib/demo';

const GRUPOS: { id: GrupoRetorno; titulo: string; cor: string }[] = [
  { id: 'atrasado', titulo: 'Atrasados', cor: 'border-rose-300 text-rose-700' },
  { id: 'proximo', titulo: 'Próximos 30 dias', cor: 'border-amber-300 text-amber-700' },
  { id: 'agendado', titulo: 'Já com consulta marcada', cor: 'border-emerald-300 text-emerald-700' },
  { id: 'futuro', titulo: 'Mais adiante', cor: 'border-slate-300 text-slate-600' },
];


function prazoTexto(previstoPara: string, hoje: string): string {
  const dias = diasAte(previstoPara, hoje);
  if (dias === 0) return 'hoje';
  return dias < 0 ? `há ${-dias} dia(s)` : `em ${dias} dia(s)`;
}

export default function RetornosPage() {
  const [itens, setItens] = useState<RetornoNaLista[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [aba, setAba] = useState<'programados' | 'recuperar'>('programados');
  const clinica = useClinicaAtual();
  const hoje = formatarDataISO(new Date());

  const recarregar = useCallback(async () => {
    const r = await carregarRetornos(hoje);
    setItens(r.itens);
    setErro(r.erro);
  }, [hoje]);

  useEffect(() => {
    let ativo = true;
    carregarRetornos(hoje).then((r) => {
      if (!ativo) return;
      setItens(r.itens);
      setErro(r.erro);
    });
    return () => {
      ativo = false;
    };
  }, [hoje]);

  async function atualizar(id: string, campos: Record<string, string>) {
    const { error } = await supabase.from('retornos').update(campos).eq('id', id);
    if (error) {
      avisar.erro('Não foi possível atualizar o retorno: ' + error.message);
      return;
    }
    await recarregar();
  }

  const botao = 'inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 font-bold text-slate-600 hover:bg-slate-50';

  return (
    <div className="p-4 md:p-6 space-y-5 max-w-5xl">
      <div>
        <h1 className="text-xl font-bold text-slate-800">Retornos</h1>
        <p className="text-xs text-slate-500">
          Quem precisa voltar e ainda não tem horário. Para programar um retorno, abra o prontuário do
          paciente e use &quot;Retorno&quot; no topo.
        </p>
      </div>

      <div className="flex gap-6 border-b border-slate-200 text-sm font-semibold">
        {([['programados', 'Programados'], ['recuperar', 'Recuperar pacientes']] as const).map(([id, rotulo]) => (
          <button
            key={id}
            type="button"
            onClick={() => setAba(id)}
            className={`pb-2 border-b-2 ${aba === id ? 'border-marca-600 text-marca-600' : 'border-transparent text-slate-500'}`}
          >
            {rotulo}
          </button>
        ))}
      </div>

      {aba === 'recuperar' ? <RecuperarPacientes /> : (
      <>
      {erro && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
          Não foi possível carregar os retornos: {erro}. Se esta é a primeira vez, rode a migration
          20261218_retornos.sql no Supabase.
        </div>
      )}
      {itens === null && <Carregando texto="Carregando..." className="text-sm text-slate-400" />}
      {itens?.length === 0 && !erro && <p className="text-sm text-slate-400">Nenhum retorno programado.</p>}

      {GRUPOS.map((g) => {
        const doGrupo = itens?.filter((i) => i.grupo === g.id) ?? [];
        if (doGrupo.length === 0) return null;
        return (
          <section key={g.id} className={`bg-white rounded-xl border border-slate-200 border-l-4 ${g.cor}`}>
            <h2 className="px-4 py-2.5 text-sm font-bold border-b border-slate-100">
              {g.titulo} ({doGrupo.length})
            </h2>
            <ul className="divide-y divide-slate-100">
              {doGrupo.map((r) => {
                const telefone = formatarTelefoneWhatsApp(r.paciente.telefone ?? '');
                return (
                  <li key={r.id} className="px-4 py-3 flex flex-wrap items-center gap-3 text-xs text-slate-600">
                    <div className="flex-1 min-w-[200px]">
                      <Link href={`/pacientes/${r.paciente_id}`} className="text-sm font-bold text-slate-800 hover:underline">
                        {r.paciente.nome}
                      </Link>
                      <div>
                        {r.motivo} • previsto para {dataBR(r.previsto_para)} ({prazoTexto(r.previsto_para, hoje)})
                      </div>
                      {r.consultaEm && (
                        <div className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                          <CalendarCheck size={14} /> Consulta em {dataBR(r.consultaEm)}
                        </div>
                      )}
                      {r.contatado_em && !r.consultaEm && (
                        <div className="text-slate-400">Chamado em {dataBR(formatarDataISO(new Date(r.contatado_em)))}</div>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {telefone && clinica && !r.consultaEm && (
                        <a
                          href={urlWhatsApp(telefone, mensagemRetorno(r.paciente.nome, clinica.nome, r.motivo))}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => atualizar(r.id, { contatado_em: new Date().toISOString() })}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 px-2.5 py-1.5 font-bold text-white"
                        >
                          <MessageCircle size={14} /> WhatsApp
                        </a>
                      )}
                      <button type="button" className={botao} onClick={() => atualizar(r.id, { status: 'CONCLUIDO' })}>
                        <Check size={14} /> Concluir
                      </button>
                      <button
                        type="button"
                        className={botao}
                        onClick={() => atualizar(r.id, { previsto_para: somarMeses(r.previsto_para > hoje ? r.previsto_para : hoje, 1) })}
                      >
                        <Clock size={14} /> Adiar 1 mês
                      </button>
                      <button type="button" className={botao} onClick={() => atualizar(r.id, { status: 'DISPENSADO' })}>
                        <X size={14} /> Dispensar
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
      </>
      )}
    </div>
  );
}
