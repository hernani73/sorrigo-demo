'use client';

import { useState } from 'react';
import { Download, X } from 'lucide-react';
import { supabase, buscarTodos } from '@/lib/supabase';
import { moeda } from '@/lib/gestao';
import { extrairDadosProcedimento } from '@/lib/prontuario';
import type { OdontogramaRegistro } from '@/types/database';
import {
  type EtapaCrm,
  type NegociacaoCrm,
  dataBR,
  hojeISO,
  lerCsvLeads,
} from '@/lib/crm';
import { Modal } from '@/components/ui/Modal';

type Fonte = 'ORCAMENTOS' | 'RETORNO' | 'SITE' | 'PLANILHA';

const FONTES: { id: Fonte; rotulo: string; ajuda: string }[] = [
  {
    id: 'ORCAMENTOS',
    rotulo: 'Orçamentos em aberto',
    ajuda: 'Orçamentos em rascunho ou enviados que o paciente ainda não aprovou.',
  },
  {
    id: 'RETORNO',
    rotulo: 'Campanha de retorno',
    ajuda:
      'Pacientes cujo último atendimento (consulta na agenda ou procedimento realizado no odontograma) foi há meses e que não têm nada marcado.',
  },
  {
    id: 'SITE',
    rotulo: 'Fichas do site',
    ajuda: 'Cadastros feitos no site que ainda não viraram paciente no gerenciador.',
  },
  {
    id: 'PLANILHA',
    rotulo: 'Colar planilha',
    ajuda: 'Uma linha por lead: nome; telefone; e-mail; origem; procedimento; valor.',
  },
];

/** Linha prévia do que será importado. */
interface Candidato {
  chave: string;
  nome: string;
  detalhe: string;
  dados: Partial<NegociacaoCrm>;
}

interface ModalImportarLeadsProps {
  etapas: EtapaCrm[];
  negociacoes: NegociacaoCrm[];
  onFechar: () => void;
  onImportado: (quantidade: number) => void;
}

/** Importação de leads do próprio sistema (orçamentos, retorno, site) e de planilhas. */
export function ModalImportarLeads({ etapas, negociacoes, onFechar, onImportado }: ModalImportarLeadsProps) {
  const [fonte, setFonte] = useState<Fonte>('ORCAMENTOS');
  const [meses, setMeses] = useState(6);
  const [textoPlanilha, setTextoPlanilha] = useState('');
  const [origemPlanilha, setOrigemPlanilha] = useState('Campanha');
  const [candidatos, setCandidatos] = useState<Candidato[] | null>(null);
  const [marcados, setMarcados] = useState<Set<string>>(new Set());
  const [buscando, setBuscando] = useState(false);
  const [importando, setImportando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const ordenadas = [...etapas].sort((a, b) => a.ordem - b.ordem);
  const primeiraAberta = ordenadas.find((e) => e.tipo === 'ABERTA');
  const etapaPorNome = (re: RegExp) =>
    ordenadas.find((e) => e.tipo === 'ABERTA' && re.test(e.nome)) ?? primeiraAberta;

  function trocarFonte(f: Fonte) {
    setFonte(f);
    setCandidatos(null);
    setErro(null);
  }

  function mostrar(lista: Candidato[]) {
    setCandidatos(lista);
    setMarcados(new Set(lista.map((c) => c.chave)));
  }

  async function buscarOrcamentos(): Promise<Candidato[]> {
    const jaImportados = new Set(negociacoes.map((n) => n.orcamento_id).filter(Boolean));
    const { data, error } = await supabase
      .from('orcamentos')
      .select('id, numero, paciente_id, profissional_id, total, itens, status, criado_em, pacientes ( nome, telefone, email )')
      .in('status', ['RASCUNHO', 'ENVIADO'])
      .order('criado_em', { ascending: false });
    if (error) throw new Error(error.message);
    const etapa = etapaPorNome(/or[çc]amento/i);
    type Linha = {
      id: string;
      numero: number;
      paciente_id: string;
      profissional_id: string | null;
      total: number;
      itens: { procedimento: string }[];
      status: string;
      criado_em: string;
      pacientes: { nome: string; telefone: string | null; email: string | null } | null;
    };
    return ((data ?? []) as unknown as Linha[])
      .filter((o) => !jaImportados.has(o.id))
      .map((o) => {
        const procedimentos = (o.itens ?? []).map((i) => i.procedimento).filter(Boolean);
        const resumo =
          procedimentos.slice(0, 3).join(', ') + (procedimentos.length > 3 ? ` e mais ${procedimentos.length - 3}` : '');
        return {
          chave: o.id,
          nome: o.pacientes?.nome ?? 'Paciente',
          detalhe: `Orçamento nº ${o.numero} · ${moeda(o.total)} · ${o.status === 'ENVIADO' ? 'enviado' : 'rascunho'} em ${dataBR(o.criado_em)}`,
          dados: {
            etapa_id: etapa?.id,
            nome: o.pacientes?.nome ?? 'Paciente',
            telefone: o.pacientes?.telefone ?? null,
            email: o.pacientes?.email ?? null,
            origem: 'Orçamento',
            paciente_id: o.paciente_id,
            orcamento_id: o.id,
            responsavel_id: o.profissional_id,
            procedimento_interesse: resumo || null,
            valor_estimado: Number(o.total) || 0,
            proxima_acao: 'Retomar contato sobre o orçamento',
            proxima_acao_em: hojeISO(),
          },
        };
      });
  }

  async function buscarRetorno(): Promise<Candidato[]> {
    const hoje = hojeISO();
    const corte = new Date();
    corte.setMonth(corte.getMonth() - meses);
    const corteISO = corte.toLocaleDateString('en-CA');

    const { data: ags, error } = await buscarTodos<{ paciente_id: string; data: string; status: string }>(
      (de, ate) =>
        supabase
          .from('agendamentos')
          .select('paciente_id, data, status')
          .not('paciente_id', 'is', null)
          .order('id')
          .range(de, ate)
    );
    if (error) throw new Error(error.message);

    // Procedimentos realizados (inclui o histórico importado do Easy Dental).
    type Realizado = Pick<OdontogramaRegistro, 'id' | 'paciente_id' | 'procedimento' | 'status' | 'realizado_em' | 'criado_em'>;
    const { data: realizados, error: erroOdonto } = await buscarTodos<Realizado>((de, ate) =>
      supabase
        .from('odontograma_registros')
        .select('id, paciente_id, procedimento, status, realizado_em, criado_em')
        .eq('status', 'REALIZADO')
        .order('id')
        .range(de, ate)
    );
    if (erroOdonto) throw new Error(erroOdonto.message);

    const ultima = new Map<string, string>();
    const comFutura = new Set<string>();
    const registrar = (paciente: string, data: string) => {
      if (data && data <= hoje && (ultima.get(paciente) ?? '') < data) ultima.set(paciente, data);
    };
    for (const a of ags) {
      if (a.status === 'DESMARCADO') continue;
      if (a.data > hoje) comFutura.add(a.paciente_id);
      else if (a.status !== 'FALTOU') registrar(a.paciente_id, a.data);
    }
    for (const r of realizados) {
      let data = r.realizado_em?.slice(0, 10) ?? '';
      if (!data) {
        const { dataFormatada } = extrairDadosProcedimento(r as OdontogramaRegistro);
        const [d, m, a] = dataFormatada.split('/');
        data = a && m && d ? `${a}-${m}-${d}` : '';
      }
      registrar(r.paciente_id, data);
    }
    const abertas = new Set(
      negociacoes
        .filter((n) => n.paciente_id && etapas.find((e) => e.id === n.etapa_id)?.tipo === 'ABERTA')
        .map((n) => n.paciente_id as string)
    );
    const ids = [...ultima.entries()]
      .filter(([id, data]) => data < corteISO && !comFutura.has(id) && !abertas.has(id))
      .map(([id]) => id);
    if (ids.length === 0) return [];

    const { data: pacientes, error: erroPac } = await buscarTodos<{
      id: string;
      nome: string;
      telefone: string | null;
      email: string | null;
    }>((de, ate) => supabase.from('pacientes').select('id, nome, telefone, email').order('nome').range(de, ate));
    if (erroPac) throw new Error(erroPac.message);

    const campanha = `Retorno ${hoje.slice(0, 7)}`;
    const etapa = primeiraAberta;
    const alvo = new Set(ids);
    return pacientes
      .filter((p) => alvo.has(p.id))
      .map((p) => ({
        chave: p.id,
        nome: p.nome,
        detalhe: `Último atendimento em ${dataBR(ultima.get(p.id))}`,
        dados: {
          etapa_id: etapa?.id,
          nome: p.nome,
          telefone: p.telefone,
          email: p.email,
          origem: 'Retorno',
          campanha,
          paciente_id: p.id,
          procedimento_interesse: 'Consulta de retorno / revisão',
          proxima_acao: 'Ligar para agendar o retorno',
          proxima_acao_em: hoje,
        },
      }));
  }

  async function buscarSite(): Promise<Candidato[]> {
    const { data: fichas, error } = await supabase
      .from('profiles')
      .select('id, nome_completo, email, telefone, area_interesse, observacoes, created_at')
      .order('created_at', { ascending: false });
    if (error) throw new Error(`Não foi possível ler as fichas do site: ${error.message}`);
    const { data: vinculados } = await supabase
      .from('pacientes')
      .select('site_profile_id')
      .not('site_profile_id', 'is', null);
    const ignorar = new Set<string>([
      ...((vinculados ?? []) as { site_profile_id: string }[]).map((v) => v.site_profile_id),
      ...negociacoes.map((n) => n.site_profile_id).filter((v): v is string => Boolean(v)),
    ]);
    const etapa = primeiraAberta;
    type Ficha = {
      id: string;
      nome_completo: string | null;
      email: string | null;
      telefone: string | null;
      area_interesse: string | null;
      observacoes: string | null;
      created_at: string;
    };
    return ((fichas ?? []) as Ficha[])
      .filter((f) => !ignorar.has(f.id) && (f.nome_completo || f.email))
      .map((f) => ({
        chave: f.id,
        nome: f.nome_completo || f.email || 'Ficha do site',
        detalhe: `Cadastro no site em ${dataBR(f.created_at)}${f.area_interesse ? ` · ${f.area_interesse}` : ''}`,
        dados: {
          etapa_id: etapa?.id,
          nome: f.nome_completo || f.email || 'Ficha do site',
          telefone: f.telefone,
          email: f.email,
          origem: 'Site',
          site_profile_id: f.id,
          procedimento_interesse: f.area_interesse,
          observacoes: f.observacoes,
          proxima_acao: 'Primeiro contato',
          proxima_acao_em: hojeISO(),
        },
      }));
  }

  function lerPlanilha(): Candidato[] {
    const etapa = primeiraAberta;
    return lerCsvLeads(textoPlanilha).map((l, i) => ({
      chave: `linha-${i}`,
      nome: l.nome,
      detalhe: [l.telefone, l.email, l.procedimento, l.valor ? moeda(l.valor) : ''].filter(Boolean).join(' · '),
      dados: {
        etapa_id: etapa?.id,
        nome: l.nome,
        telefone: l.telefone || null,
        email: l.email || null,
        origem: l.origem || origemPlanilha || null,
        procedimento_interesse: l.procedimento || null,
        valor_estimado: l.valor,
        proxima_acao: 'Primeiro contato',
        proxima_acao_em: hojeISO(),
      },
    }));
  }

  async function buscar() {
    setErro(null);
    if (!primeiraAberta) return setErro('Crie ao menos uma etapa "Em andamento" no funil.');
    setBuscando(true);
    try {
      if (fonte === 'ORCAMENTOS') mostrar(await buscarOrcamentos());
      else if (fonte === 'RETORNO') mostrar(await buscarRetorno());
      else if (fonte === 'SITE') mostrar(await buscarSite());
      else mostrar(lerPlanilha());
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
    }
    setBuscando(false);
  }

  async function importar() {
    if (!candidatos) return;
    const lista = candidatos.filter((c) => marcados.has(c.chave)).map((c) => c.dados);
    if (lista.length === 0) return;
    setErro(null);
    setImportando(true);
    for (let i = 0; i < lista.length; i += 200) {
      const { error } = await supabase.from('crm_negociacoes').insert(lista.slice(i, i + 200));
      if (error) {
        setImportando(false);
        setErro(
          `Importados ${i} de ${lista.length}. Erro: ${error.message}` +
            (/duplicate|unique/i.test(error.message) ? ' (algum item já estava no CRM; busque de novo).' : '')
        );
        if (i > 0) onImportado(i);
        return;
      }
    }
    setImportando(false);
    onImportado(lista.length);
  }

  const ajuda = FONTES.find((f) => f.id === fonte)?.ajuda;
  const todosMarcados = candidatos !== null && candidatos.length > 0 && marcados.size === candidatos.length;

  return (
    <Modal onFechar={onFechar} rotulo="Importar leads" onClick={onFechar} className="fixed inset-0 bg-black/40 flex items-center justify-center p-2 sm:p-4 z-50">
      <div onClick={(e) => e.stopPropagation()} className="bg-white rounded-xl border border-slate-200 shadow-lg w-full max-w-3xl max-h-[92vh] flex flex-col text-xs">
        <div className="bg-marca-600 text-white px-4 py-2.5 flex items-center justify-between rounded-t-xl">
          <span className="font-bold text-sm flex items-center gap-1.5"><Download size={19} /> Importar leads</span>
          <button type="button" onClick={onFechar} className="p-1 hover:bg-white/15 rounded"><X size={20} /></button>
        </div>

        <div className="px-4 pt-3 flex flex-wrap gap-1.5">
          {FONTES.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => trocarFonte(f.id)}
              className={`px-3 py-1.5 rounded border font-bold ${fonte === f.id ? 'bg-marca-600 border-marca-600 text-white' : 'border-slate-300 text-slate-600 hover:bg-slate-50'}`}
            >
              {f.rotulo}
            </button>
          ))}
        </div>

        <div className="px-4 py-3 space-y-2 border-b border-slate-200">
          <p className="text-slate-600">{ajuda}</p>
          {fonte === 'RETORNO' && (
            <label className="flex items-center gap-2 font-semibold text-slate-700">
              Sem consulta há mais de
              <input type="number" min={1} max={60} value={meses} onChange={(e) => setMeses(Math.max(1, Number(e.target.value) || 1))} className="w-16 border border-slate-300 rounded px-2 py-1" />
              meses
            </label>
          )}
          {fonte === 'PLANILHA' && (
            <>
              <textarea
                value={textoPlanilha}
                onChange={(e) => setTextoPlanilha(e.target.value)}
                placeholder={'Maria Silva; (15) 99999-0000; maria@email.com; Instagram; Clareamento; 900\nJoão Souza; (15) 98888-1111'}
                className="w-full border border-slate-300 rounded px-2.5 py-1.5 min-h-[110px] font-mono text-[13px] focus:outline-none focus:border-marca-600"
              />
              <label className="flex items-center gap-2 font-semibold text-slate-700">
                Origem quando a linha não informar:
                <input value={origemPlanilha} onChange={(e) => setOrigemPlanilha(e.target.value)} className="border border-slate-300 rounded px-2 py-1" />
              </label>
            </>
          )}
          <button type="button" onClick={buscar} disabled={buscando} className="bg-marca-600 hover:bg-marca-700 text-white font-bold px-3 py-1.5 rounded disabled:opacity-50">
            {buscando ? 'Buscando...' : fonte === 'PLANILHA' ? 'Ler planilha' : 'Buscar leads'}
          </button>
        </div>

        <div className="flex-1 overflow-auto px-4 py-2">
          {candidatos === null ? (
            <p className="text-slate-400 py-6 text-center">Clique em buscar para ver o que será importado.</p>
          ) : candidatos.length === 0 ? (
            <p className="text-slate-500 py-6 text-center">Nada novo para importar desta fonte.</p>
          ) : (
            <table className="w-full">
              <thead className="sticky top-0 bg-white">
                <tr className="border-b border-slate-200 text-left text-slate-600">
                  <th className="py-1.5 w-6">
                    <input type="checkbox" checked={todosMarcados} onChange={() => setMarcados(todosMarcados ? new Set() : new Set(candidatos.map((c) => c.chave)))} />
                  </th>
                  <th className="py-1.5">Lead</th>
                  <th className="py-1.5">Detalhe</th>
                </tr>
              </thead>
              <tbody>
                {candidatos.map((c) => (
                  <tr key={c.chave} className="border-b border-slate-100">
                    <td className="py-1">
                      <input
                        type="checkbox"
                        checked={marcados.has(c.chave)}
                        onChange={() =>
                          setMarcados((m) => {
                            const n = new Set(m);
                            if (n.has(c.chave)) n.delete(c.chave);
                            else n.add(c.chave);
                            return n;
                          })
                        }
                      />
                    </td>
                    <td className="py-1 font-semibold text-slate-800">{c.nome}</td>
                    <td className="py-1 text-slate-600">{c.detalhe}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {erro && <p className="my-2 text-red-600 bg-red-50 border border-red-200 rounded px-3 py-2">{erro}</p>}
        </div>

        <div className="border-t border-slate-200 px-4 py-2.5 flex items-center justify-between gap-2">
          <span className="text-slate-500">{candidatos ? `${marcados.size} de ${candidatos.length} selecionado(s)` : ''}</span>
          <div className="flex gap-2">
            <button type="button" onClick={onFechar} className="px-4 py-2 font-bold text-slate-600 hover:bg-slate-100 rounded-lg">Fechar</button>
            <button type="button" onClick={importar} disabled={importando || marcados.size === 0 || !candidatos} className="bg-marca-600 hover:bg-marca-700 text-white px-4 py-2 rounded-lg font-bold disabled:opacity-50">
              {importando ? 'Importando...' : `Importar ${marcados.size || ''}`}
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
