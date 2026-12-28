'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { MessageCircle } from 'lucide-react';
import { supabase, buscarTodos } from '@/lib/supabase';
import { formatarDataISO, formatarTelefoneWhatsApp } from '@/lib/agenda';
import { ModalMensagemIA } from '@/components/ia/ModalMensagemIA';
import { gerarMensagemIA } from '@/lib/ia/cliente';
import { moeda } from '@/lib/gestao';
import { mensagemRecuperacao, montarRecuperacao, type Oportunidade } from '@/lib/recuperacao';
import { useClinicaAtual } from '@/lib/useClinicaAtual';
import { Carregando } from '@/components/ui/Carregando';
import { urlWhatsApp } from '@/lib/demo';

type Contato = { nome: string; telefone: string | null };
type Item = Oportunidade & { paciente: Contato };

const GRUPOS: { motivo: Oportunidade['motivo']; titulo: string }[] = [
  { motivo: 'falta', titulo: 'Faltou ou desmarcou e não remarcou (60 dias)' },
  { motivo: 'orcamento', titulo: 'Orçamento sem resposta há mais de 7 dias' },
  { motivo: 'tratamento', titulo: 'Tratamento a realizar sem consulta marcada' },
];

const LOTE = 30;

async function carregar(hoje: string): Promise<Item[]> {
  const [planejados, agendamentos, orcamentos, pacientes] = await Promise.all([
    buscarTodos<{ paciente_id: string; valor: number | null }>((de, ate) =>
      supabase.from('odontograma_registros').select('paciente_id, valor').eq('status', 'PLANEJADO').order('id').range(de, ate)
    ),
    buscarTodos<{ paciente_id: string; data: string; status: string }>((de, ate) =>
      supabase.from('agendamentos').select('paciente_id, data, status').not('paciente_id', 'is', null).order('id').range(de, ate)
    ),
    buscarTodos<{ paciente_id: string; total: number; enviado_em: string | null; criado_em: string }>((de, ate) =>
      supabase.from('orcamentos').select('paciente_id, total, enviado_em, criado_em').eq('status', 'ENVIADO').order('id').range(de, ate)
    ),
    buscarTodos<Contato & { id: string }>((de, ate) =>
      supabase.from('pacientes').select('id, nome, telefone').is('arquivado_em', null).order('id').range(de, ate)
    ),
  ]);
  const erro = planejados.error ?? agendamentos.error ?? orcamentos.error ?? pacientes.error;
  if (erro) throw new Error(erro.message);

  const porId = new Map(pacientes.data.map((p) => [p.id, p]));
  return montarRecuperacao(
    {
      planejados: planejados.data,
      agendamentos: agendamentos.data,
      orcamentos: orcamentos.data.map((o) => ({ ...o, enviado_em: o.enviado_em ?? o.criado_em })),
    },
    hoje
  ).flatMap((o) => {
    // Paciente arquivado fica fora.
    const paciente = porId.get(o.paciente_id);
    return paciente ? [{ ...o, paciente }] : [];
  });
}

function detalhe(i: Item): string {
  const desde = i.desde ? new Date(`${i.desde}T12:00:00`).toLocaleDateString('pt-BR') : '';
  if (i.motivo === 'falta') return `Consulta de ${desde}`;
  if (i.motivo === 'orcamento') return `${i.quantidade} orçamento(s) • ${moeda(i.valor)} • enviado em ${desde}`;
  return `${i.quantidade} procedimento(s) a realizar • ${moeda(i.valor)}`;
}

export function RecuperarPacientes() {
  const [itens, setItens] = useState<Item[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [visiveis, setVisiveis] = useState<Record<string, number>>({});
  const [iaPara, setIaPara] = useState<{ id: string; telefone: string | null } | null>(null);
  const clinica = useClinicaAtual();

  useEffect(() => {
    let ativo = true;
    carregar(formatarDataISO(new Date()))
      .then((r) => ativo && setItens(r))
      .catch((e) => ativo && setErro(String(e?.message ?? e)));
    return () => {
      ativo = false;
    };
  }, []);

  if (erro) return <p className="text-xs text-rose-700">Não foi possível montar a lista: {erro}</p>;
  if (!itens) return <Carregando texto="Carregando..." className="text-sm text-slate-400" />;
  if (itens.length === 0) return <p className="text-sm text-slate-400">Ninguém parado no momento.</p>;

  return (
    <div className="space-y-5">
      {GRUPOS.map((g) => {
        const doGrupo = itens.filter((i) => i.motivo === g.motivo);
        if (doGrupo.length === 0) return null;
        const limite = visiveis[g.motivo] ?? LOTE;
        return (
          <section key={g.motivo} className="bg-white rounded-xl border border-slate-200">
            <h2 className="px-4 py-2.5 text-sm font-bold text-slate-800 border-b border-slate-100">
              {g.titulo} ({doGrupo.length})
            </h2>
            <ul className="divide-y divide-slate-100">
              {doGrupo.slice(0, limite).map((i) => {
                const telefone = formatarTelefoneWhatsApp(i.paciente.telefone ?? '');
                return (
                  <li key={i.paciente_id} className="px-4 py-3 flex flex-wrap items-center gap-3 text-xs text-slate-600">
                    <div className="flex-1 min-w-[200px]">
                      <Link href={`/pacientes/${i.paciente_id}`} className="text-sm font-bold text-slate-800 hover:underline">
                        {i.paciente.nome}
                      </Link>
                      <div>{detalhe(i)}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setIaPara({ id: i.paciente_id, telefone: i.paciente.telefone ?? null })}
                      title="Escrever a mensagem de retorno com IA"
                      className="inline-flex items-center gap-1 rounded-lg bg-violet-600 hover:bg-violet-700 px-2.5 py-1.5 font-bold text-white"
                    >
                      ✨ IA
                    </button>
                    {telefone && clinica && (
                      <a
                        href={urlWhatsApp(telefone, mensagemRecuperacao(i.motivo, i.paciente.nome, clinica.nome))}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 px-2.5 py-1.5 font-bold text-white"
                      >
                        <MessageCircle size={14} /> WhatsApp
                      </a>
                    )}
                  </li>
                );
              })}
            </ul>
            {doGrupo.length > limite && (
              <button
                type="button"
                onClick={() => setVisiveis((v) => ({ ...v, [g.motivo]: limite + LOTE }))}
                className="w-full border-t border-slate-100 py-2 text-xs font-bold text-marca-700 hover:bg-slate-50"
              >
                Mostrar mais
              </button>
            )}
          </section>
        );
      })}
      {iaPara && (
        <ModalMensagemIA
          titulo="Mensagem de retorno"
          telefone={iaPara.telefone}
          gerar={(tom) => gerarMensagemIA({ tipo: 'retorno', pacienteId: iaPara.id, tom })}
          onFechar={() => setIaPara(null)}
        />
      )}
    </div>
  );
}
