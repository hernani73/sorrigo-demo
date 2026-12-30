'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { supabase, buscarTodos } from '@/lib/supabase';
import { type Agendamento, formatarDataISO, formatarTelefoneWhatsApp } from '@/lib/agenda';
import { fazAniversario, mensagemAniversario } from '@/lib/retornos';
import { carregarRetornos } from '@/lib/retornos-dados';
import { alertaProtese } from '@/lib/protese';
import { carregarProteses } from '@/lib/protese-dados';
import { useClinicaAtual } from '@/lib/useClinicaAtual';
import { limitesDoMes, moeda, type Profissional } from '@/lib/gestao';
import {
  AlertTriangle,
  Cake,
  CalendarCheck,
  CalendarClock,
  FileText,
  Package,
  RotateCw,
  TrendingDown,
  TrendingUp,
  UserPlus,
  Wallet,
} from 'lucide-react';
import { ProteseDentaria } from '@/components/icones/ProteseDentaria';
import { Carregando } from '@/components/ui/Carregando';
import { urlWhatsApp } from '@/lib/demo';

const MESES_CURTOS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

interface DadosPainel {
  hoje: Agendamento[];
  amanhaSemConfirmacao: number;
  receitaMes: number;
  despesaMes: number;
  aReceber: number;
  aPagar: number;
  aPagarVencido: number;
  producaoMes: number;
  producaoPorProf: { nome: string; cor: string; valor: number }[];
  orcCriados: number;
  orcAprovados: number;
  orcValorAprovado: number;
  orcAguardando: number;
  novosPacientes: number;
  inicioMes: string;
  estoqueBaixo: { nome: string; quantidade: number; unidade: string }[];
  serie: { rotulo: string; receita: number; despesa: number }[];
  aniversariantes: { id: string; nome: string; telefone: string | null }[];
  retornosAtrasados: number;
  protesesAtrasadas: number;
}

function chaveMes(iso: string) {
  return iso.slice(0, 7);
}

async function carregarPainel(): Promise<DadosPainel> {
  const agora = new Date();
  const hojeISO = formatarDataISO(agora);
  const amanha = new Date(agora);
  amanha.setDate(amanha.getDate() + 1);
  const amanhaISO = formatarDataISO(amanha);
  const { inicio, fim } = limitesDoMes(agora);
  const inicioSerie = limitesDoMes(new Date(agora.getFullYear(), agora.getMonth() - 5, 1)).inicio;
  const fimMaisUm = formatarDataISO(new Date(agora.getFullYear(), agora.getMonth() + 1, 1));

  const [
    resHoje,
    resAmanha,
    resPagamentos,
    resLancamentos,
    resPendentes,
    resProducao,
    resProfissionais,
    resOrcamentos,
    resAguardando,
    resNovos,
    resEstoque,
    resNascimentos,
    resRetornos,
    resProteses,
  ] = await Promise.all([
    supabase.from('agendamentos').select('*, pacientes ( telefone, foto_url, email )').eq('data', hojeISO).order('hora_inicio'),
    supabase.from('agendamentos').select('id, procedimento').eq('data', amanhaISO).eq('status', 'AGENDADO'),
    buscarTodos<{ valor: number; data_pagamento: string }>((de, ate) =>
      supabase.from('paciente_pagamentos').select('valor, data_pagamento').gte('data_pagamento', inicioSerie).lte('data_pagamento', fim).order('id').range(de, ate)
    ),
    buscarTodos<{ tipo: string; valor: number; data_vencimento: string }>((de, ate) =>
      supabase.from('financeiro_lancamentos').select('tipo, valor, data_vencimento').eq('status', 'PAGO').gte('data_vencimento', inicioSerie).lte('data_vencimento', fim).order('id').range(de, ate)
    ),
    buscarTodos<{ tipo: string; valor: number; data_vencimento: string }>((de, ate) =>
      supabase.from('financeiro_lancamentos').select('tipo, valor, data_vencimento').eq('status', 'PENDENTE').order('id').range(de, ate)
    ),
    buscarTodos<{ valor: number; profissional_id: string | null }>((de, ate) =>
      supabase.from('odontograma_registros').select('valor, profissional_id').eq('status', 'REALIZADO')
        .gte('realizado_em', `${inicio}T00:00:00-03:00`).lt('realizado_em', `${fimMaisUm}T00:00:00-03:00`).order('id').range(de, ate)
    ),
    supabase.from('profissionais').select('id, nome, cor, padrao'),
    supabase.from('orcamentos').select('status, total').gte('criado_em', `${inicio}T00:00:00-03:00`).lt('criado_em', `${fimMaisUm}T00:00:00-03:00`),
    supabase.from('orcamentos').select('id', { count: 'exact', head: true }).eq('status', 'ENVIADO'),
    supabase.from('pacientes').select('id', { count: 'exact', head: true }).is('id_easydental', null).gte('criado_em', `${inicio}T00:00:00-03:00`),
    supabase.from('estoque_itens').select('nome, quantidade, quantidade_minima, unidade').eq('ativo', true),
    buscarTodos<{ id: string; nome: string; telefone: string | null; data_nascimento: string }>((de, ate) =>
      supabase.from('pacientes').select('id, nome, telefone, data_nascimento').not('data_nascimento', 'is', null).is('arquivado_em', null).order('id').range(de, ate)
    ),
    // Sem a migration dos retornos a lista volta vazia e o aviso simplesmente não aparece.
    carregarRetornos(hojeISO),
    carregarProteses(hojeISO, hojeISO),
  ]);

  // Série dos últimos 6 meses.
  const serieMapa = new Map<string, { receita: number; despesa: number }>();
  for (let i = 5; i >= 0; i--) {
    const d = new Date(agora.getFullYear(), agora.getMonth() - i, 1);
    serieMapa.set(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`, { receita: 0, despesa: 0 });
  }
  for (const p of resPagamentos.data) {
    const s = serieMapa.get(chaveMes(p.data_pagamento));
    if (s) s.receita += Number(p.valor || 0);
  }
  for (const l of resLancamentos.data) {
    const s = serieMapa.get(chaveMes(l.data_vencimento));
    if (!s) continue;
    if (l.tipo === 'RECEITA') s.receita += Number(l.valor || 0);
    else s.despesa += Number(l.valor || 0);
  }
  const serie = [...serieMapa.entries()].map(([k, v]) => ({
    rotulo: `${MESES_CURTOS[Number(k.slice(5, 7)) - 1]}/${k.slice(2, 4)}`,
    ...v,
  }));
  const mesAtual = serie.at(-1) ?? { receita: 0, despesa: 0 };

  const profissionais = (resProfissionais.data as Pick<Profissional, 'id' | 'nome' | 'cor' | 'padrao'>[] | null) ?? [];
  const padrao = profissionais.find((p) => p.padrao);
  const porProf = new Map<string, { nome: string; cor: string; valor: number }>();
  let producaoMes = 0;
  for (const r of resProducao.data) {
    const prof = profissionais.find((p) => p.id === r.profissional_id) ?? padrao;
    const chave = prof?.id ?? 'sem';
    const atual = porProf.get(chave) ?? { nome: prof?.nome ?? 'Sem profissional', cor: prof?.cor ?? '#cbd5e1', valor: 0 };
    atual.valor += Number(r.valor || 0);
    producaoMes += Number(r.valor || 0);
    porProf.set(chave, atual);
  }

  const orc = (resOrcamentos.data as { status: string; total: number }[] | null) ?? [];
  const aprovados = orc.filter((o) => o.status === 'APROVADO');

  const estoque = (resEstoque.data as { nome: string; quantidade: number; quantidade_minima: number; unidade: string }[] | null) ?? [];

  return {
    hoje: (resHoje.data as Agendamento[] | null) ?? [],
    amanhaSemConfirmacao: ((resAmanha.data as { procedimento: string }[] | null) ?? []).filter(
      (a) => !(a.procedimento ?? '').startsWith('COMPROMISSO')
    ).length,
    receitaMes: mesAtual.receita,
    despesaMes: mesAtual.despesa,
    aReceber: resPendentes.data.filter((l) => l.tipo === 'RECEITA' && l.data_vencimento >= inicio).reduce((s, l) => s + Number(l.valor || 0), 0),
    aPagar: resPendentes.data.filter((l) => l.tipo === 'DESPESA' && l.data_vencimento >= inicio).reduce((s, l) => s + Number(l.valor || 0), 0),
    aPagarVencido: resPendentes.data
      .filter((l) => l.tipo === 'DESPESA' && l.data_vencimento < hojeISO)
      .reduce((s, l) => s + Number(l.valor || 0), 0),
    producaoMes,
    producaoPorProf: [...porProf.values()].sort((a, b) => b.valor - a.valor),
    orcCriados: orc.length,
    orcAprovados: aprovados.length,
    orcValorAprovado: aprovados.reduce((s, o) => s + Number(o.total || 0), 0),
    orcAguardando: resAguardando.count ?? 0,
    novosPacientes: resNovos.count ?? 0,
    inicioMes: inicio,
    estoqueBaixo: estoque
      .filter((i) => Number(i.quantidade_minima) > 0 && Number(i.quantidade) <= Number(i.quantidade_minima))
      .map((i) => ({ nome: i.nome, quantidade: Number(i.quantidade), unidade: i.unidade })),
    serie,
    aniversariantes: resNascimentos.data
      .filter((p) => fazAniversario(p.data_nascimento, hojeISO))
      .sort((a, b) => a.nome.localeCompare(b.nome)),
    retornosAtrasados: resRetornos.itens.filter((r) => r.grupo === 'atrasado').length,
    protesesAtrasadas: resProteses.itens.filter((t) => alertaProtese(t, hojeISO) === 'atrasado').length,
  };
}

function Cartao({
  titulo,
  valor,
  detalhe,
  icone: Icone,
  cor,
  href,
}: {
  titulo: string;
  valor: string;
  detalhe?: React.ReactNode;
  icone: typeof Wallet;
  cor: string;
  href?: string;
}) {
  const conteudo = (
    <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-start justify-between gap-3 h-full hover:border-slate-300 transition">
      <div className="min-w-0">
        <div className="text-[13px] font-bold uppercase tracking-wide text-slate-400">{titulo}</div>
        <div className="text-xl font-extrabold text-slate-800 mt-0.5 truncate">{valor}</div>
        {detalhe && <div className="text-[13px] text-slate-500 mt-0.5">{detalhe}</div>}
      </div>
      <div className={`p-2.5 rounded-lg shrink-0 ${cor}`}>
        <Icone size={24} />
      </div>
    </div>
  );
  return href ? <Link href={href}>{conteudo}</Link> : conteudo;
}

export default function PainelPage() {
  const [dados, setDados] = useState<DadosPainel | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const clinica = useClinicaAtual();

  useEffect(() => {
    let ativo = true;
    carregarPainel()
      .then((d) => ativo && setDados(d))
      .catch((e) => ativo && setErro(String(e?.message ?? e)));
    return () => {
      ativo = false;
    };
  }, []);

  if (erro) return <div className="p-6 text-sm text-rose-700">Erro ao carregar o painel: {erro}</div>;
  if (!dados) return <Carregando texto="Carregando painel..." className="p-6 text-sm text-slate-400" />;

  const consultasHoje = dados.hoje.filter((a) => !(a.procedimento ?? '').startsWith('COMPROMISSO'));
  const confirmadasHoje = consultasHoje.filter((a) => a.status === 'CONFIRMADO' || a.status === 'ATENDIDO').length;
  const pendentesHoje = consultasHoje.filter((a) => a.status === 'AGENDADO').length;
  const desmarcadasHoje = consultasHoje.filter((a) => a.status === 'DESMARCADO').length;
  const saldoMes = dados.receitaMes - dados.despesaMes;
  const maxSerie = Math.max(1, ...dados.serie.flatMap((s) => [s.receita, s.despesa]));
  const maxProf = Math.max(1, ...dados.producaoPorProf.map((p) => p.valor));
  const conversao = dados.orcCriados ? Math.round((dados.orcAprovados / dados.orcCriados) * 100) : 0;
  const hojeTexto = new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });

  return (
    <div className="p-4 md:p-6 space-y-5 max-w-7xl">
      <div>
        <h1 className="text-xl font-bold text-slate-800">Painel</h1>
        <p className="text-xs text-slate-500 capitalize">{hojeTexto}</p>
      </div>

      {/* Pendências */}
      {(pendentesHoje > 0 || dados.amanhaSemConfirmacao > 0 || dados.aPagarVencido > 0 || dados.estoqueBaixo.length > 0 || dados.retornosAtrasados > 0 || dados.protesesAtrasadas > 0) && (
        <div className="flex flex-wrap gap-2 text-xs font-semibold">
          {pendentesHoje > 0 && (
            <Link href="/agenda" className="inline-flex items-center gap-1.5 bg-amber-50 border border-amber-300 text-amber-800 px-3 py-1.5 rounded-lg">
              <AlertTriangle size={18} /> {pendentesHoje} consulta(s) de hoje sem confirmação
            </Link>
          )}
          {dados.amanhaSemConfirmacao > 0 && (
            <Link href="/agenda" className="inline-flex items-center gap-1.5 bg-amber-50 border border-amber-300 text-amber-800 px-3 py-1.5 rounded-lg">
              <CalendarClock size={18} /> {dados.amanhaSemConfirmacao} de amanhã aguardando confirmação
            </Link>
          )}
          {dados.retornosAtrasados > 0 && (
            <Link href="/retornos" className="inline-flex items-center gap-1.5 bg-amber-50 border border-amber-300 text-amber-800 px-3 py-1.5 rounded-lg">
              <RotateCw size={18} /> {dados.retornosAtrasados} retorno(s) atrasado(s)
            </Link>
          )}
          {dados.protesesAtrasadas > 0 && (
            <Link href="/protese" className="inline-flex items-center gap-1.5 bg-rose-50 border border-rose-300 text-rose-800 px-3 py-1.5 rounded-lg">
              <ProteseDentaria size={18} /> {dados.protesesAtrasadas} prótese(s) atrasada(s) no laboratório
            </Link>
          )}
          {dados.aPagarVencido > 0 && (
            <Link href="/financeiro" className="inline-flex items-center gap-1.5 bg-rose-50 border border-rose-300 text-rose-800 px-3 py-1.5 rounded-lg">
              <AlertTriangle size={18} /> {moeda(dados.aPagarVencido)} em contas vencidas
            </Link>
          )}
          {dados.estoqueBaixo.length > 0 && (
            <Link href="/estoque" className="inline-flex items-center gap-1.5 bg-orange-50 border border-orange-300 text-orange-800 px-3 py-1.5 rounded-lg">
              <Package size={18} /> {dados.estoqueBaixo.length} material(is) abaixo do mínimo
            </Link>
          )}
        </div>
      )}

      {dados.aniversariantes.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex flex-wrap items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 font-bold text-slate-800">
            <Cake size={18} className="text-marca-600" /> Aniversariantes de hoje
          </span>
          {dados.aniversariantes.map((p) => {
            const telefone = formatarTelefoneWhatsApp(p.telefone ?? '');
            return (
              <span key={p.id} className="inline-flex items-center gap-2 rounded-full border border-slate-200 px-3 py-1">
                <Link href={`/pacientes/${p.id}`} className="font-semibold text-slate-700 hover:underline">{p.nome}</Link>
                {telefone && clinica && (
                  <a
                    href={urlWhatsApp(telefone, mensagemAniversario(p.nome, clinica.nome))}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-bold text-emerald-700 hover:underline"
                  >
                    Parabenizar
                  </a>
                )}
              </span>
            );
          })}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <Cartao
          titulo="Consultas hoje"
          valor={String(consultasHoje.length)}
          detalhe={`${confirmadasHoje} confirmada(s) • ${pendentesHoje} pendente(s)${desmarcadasHoje ? ` • ${desmarcadasHoje} desmarcada(s)` : ''}`}
          icone={CalendarCheck}
          cor="bg-marca-50 text-marca-600"
          href="/agenda"
        />
        <Cartao
          titulo="Recebido no mês"
          valor={moeda(dados.receitaMes)}
          detalhe={`Saldo do mês ${moeda(saldoMes)}`}
          icone={TrendingUp}
          cor="bg-emerald-50 text-emerald-600"
          href="/financeiro"
        />
        <Cartao
          titulo="Despesas no mês"
          valor={moeda(dados.despesaMes)}
          detalhe={`A pagar ${moeda(dados.aPagar)} • a receber ${moeda(dados.aReceber)}`}
          icone={TrendingDown}
          cor="bg-rose-50 text-rose-600"
          href="/financeiro"
        />
        <Cartao
          titulo="Produção realizada"
          valor={moeda(dados.producaoMes)}
          detalhe="Procedimentos concluídos no mês"
          icone={Wallet}
          cor="bg-sky-50 text-sky-600"
          href="/comissoes"
        />
        <Cartao
          titulo="Orçamentos do mês"
          valor={`${dados.orcAprovados}/${dados.orcCriados} aprovados`}
          detalhe={`${conversao}% de conversão • ${moeda(dados.orcValorAprovado)}`}
          icone={FileText}
          cor="bg-violet-50 text-violet-600"
          href={`/orcamentos?mes=${dados.inicioMes}`}
        />
        <Cartao
          titulo="Aguardando resposta"
          valor={String(dados.orcAguardando)}
          detalhe="Orçamentos enviados e não respondidos"
          icone={FileText}
          cor="bg-amber-50 text-amber-600"
        />
        <Cartao
          titulo="Pacientes novos"
          valor={String(dados.novosPacientes)}
          detalhe="Cadastrados neste mês"
          icone={UserPlus}
          cor="bg-marca-50 text-marca-600"
          href={`/pacientes?novos=${dados.inicioMes}`}
        />
        <Cartao
          titulo="Estoque"
          valor={dados.estoqueBaixo.length ? `${dados.estoqueBaixo.length} em falta` : 'OK'}
          detalhe={dados.estoqueBaixo.slice(0, 2).map((i) => i.nome).join(', ') || 'Nenhum item abaixo do mínimo'}
          icone={Package}
          cor="bg-orange-50 text-orange-600"
          href="/estoque"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-bold text-slate-800">Receitas e despesas — últimos 6 meses</h2>
            <div className="flex items-center gap-3 text-[13px] text-slate-500">
              <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-emerald-500" /> Receitas</span>
              <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-rose-400" /> Despesas</span>
            </div>
          </div>
          <div className="flex items-end gap-2 sm:gap-4 h-48">
            {dados.serie.map((s) => (
              <div key={s.rotulo} className="flex-1 flex flex-col items-center gap-1 h-full">
                <div className="flex-1 w-full flex items-end justify-center gap-1">
                  <div
                    className="w-1/2 max-w-6 bg-emerald-500 rounded-t"
                    style={{ height: `${(s.receita / maxSerie) * 100}%` }}
                    title={`Receitas ${s.rotulo}: ${moeda(s.receita)}`}
                  />
                  <div
                    className="w-1/2 max-w-6 bg-rose-400 rounded-t"
                    style={{ height: `${(s.despesa / maxSerie) * 100}%` }}
                    title={`Despesas ${s.rotulo}: ${moeda(s.despesa)}`}
                  />
                </div>
                <span className="text-[12px] text-slate-500">{s.rotulo}</span>
              </div>
            ))}
          </div>
          <p className="text-[12px] text-slate-400 mt-2">
            Receitas = pagamentos de pacientes + receitas pagas do Financeiro. Despesas = despesas pagas.
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <h2 className="text-sm font-bold text-slate-800 mb-3">Produção por profissional (mês)</h2>
          {dados.producaoPorProf.length === 0 ? (
            <p className="text-xs text-slate-400">Nenhum procedimento realizado neste mês.</p>
          ) : (
            <ul className="space-y-2.5">
              {dados.producaoPorProf.map((p) => (
                <li key={p.nome} className="text-xs">
                  <div className="flex justify-between mb-0.5">
                    <span className="font-semibold text-slate-700">{p.nome}</span>
                    <span className="text-slate-600">{moeda(p.valor)}</span>
                  </div>
                  <div className="h-2 bg-slate-100 rounded">
                    <div className="h-2 rounded" style={{ width: `${(p.valor / maxProf) * 100}%`, backgroundColor: p.cor }} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl">
        <div className="px-4 py-3 border-b flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-800">Agenda de hoje</h2>
          <Link href="/agenda" className="text-xs font-bold text-marca-700 hover:underline">Abrir agenda</Link>
        </div>
        {dados.hoje.length === 0 ? (
          <p className="p-4 text-xs text-slate-400">Nenhum agendamento para hoje.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {dados.hoje.map((a) => (
              <li key={a.id} className="px-4 py-2.5 flex flex-wrap items-center gap-3 text-xs">
                <span className="font-extrabold text-slate-800 w-12">{a.hora_inicio.slice(0, 5)}</span>
                <span className={`font-semibold flex-1 min-w-[140px] ${a.status === 'DESMARCADO' ? 'line-through text-slate-400' : 'text-slate-700'}`}>
                  {a.paciente_id ? (
                    <Link href={`/pacientes/${a.paciente_id}`} className="hover:underline">{a.paciente_nome}</Link>
                  ) : (
                    a.paciente_nome
                  )}
                </span>
                <span className="text-slate-500">{(a.procedimento ?? '').replace('COMPROMISSO • ', '')}</span>
                <span className="text-slate-500">{a.prestador}</span>
                <span
                  className={`font-bold px-1.5 py-0.5 rounded border text-[12px] ${
                    a.status === 'CONFIRMADO'
                      ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                      : a.status === 'DESMARCADO'
                      ? 'bg-rose-50 border-rose-300 text-rose-800'
                      : a.status === 'ATENDIDO'
                      ? 'bg-sky-50 border-sky-300 text-sky-800'
                      : a.status === 'FALTOU'
                      ? 'bg-slate-700 border-slate-700 text-white'
                      : 'bg-amber-50 border-amber-300 text-amber-800'
                  }`}
                >
                  {a.status === 'AGENDADO' ? 'Sem confirmação' : a.status.charAt(0) + a.status.slice(1).toLowerCase()}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
