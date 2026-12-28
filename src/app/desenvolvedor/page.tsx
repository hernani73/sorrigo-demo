'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Download, RefreshCw, Search, Trash2, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import {
  PLANOS_CLINICA,
  ROTULO_PLANO,
  ROTULO_STATUS,
  STATUS_CLINICA,
  bloqueioExclusao,
} from '@/lib/adminClinicas';
import { NOMES_PAPEL, PAPEIS, papelDoBanco } from '@/lib/papeis';
import { avisar } from '@/lib/avisos';
import { Modal } from '@/components/ui/Modal';
import { acionavelPorTeclado } from '@/lib/teclado';
import { Carregando } from '@/components/ui/Carregando';
import { moeda } from '@/lib/formatar';
import { paraCsv } from '@/lib/ferramentas';
import { AbaFerramentas, AbaSistema, type Sistema } from './AbasSistema';

// Painel do desenvolvedor. A permissão é conferida no servidor (rotas de API): quem não
// for o desenvolvedor só vê a recusa. A lista vem do banco, então toda clínica nova
// aparece aqui sem precisar mudar nada.

interface Resumo {
  usuarios: number;
  usuarios_ativos: number;
  admins: string[] | null;
  ultimo_acesso: string | null;
  pacientes: number;
  pacientes_arquivados: number;
  agendamentos_30d: number;
  ultimo_backup: string | null;
}
interface ClinicaLinha {
  id: string;
  nome: string;
  slug: string;
  plano: string;
  status: string;
  trial_ends_at: string | null;
  criado_em: string;
  tem_assinatura: boolean;
  resumo: Resumo | null;
}
interface Totais {
  total: number;
  porStatus: Record<string, number>;
  pagantes: number;
  receitaMensal: number;
  testesVencendo: number;
}
interface Detalhe {
  clinica: { id: string; nome: string; slug: string; plano: string; status: string; trial_ends_at: string | null; criado_em: string };
  assinatura: { id: string; status_mp: string } | null;
  equipe: { user_id: string; papel: string; ativo: boolean; email: string | null; ultimo_acesso: string | null }[];
  acoes: { acao: string; detalhes: Record<string, unknown>; usuario_email: string | null; em: string }[];
  ultimo_backup: string | null;
  endereco: Record<string, string | null> | null;
  ia: {
    configurada: boolean;
    ativa: boolean;
    limite_diario: number | null;
    uso: {
      ultimas24h: { ok: number; erros: number };
      ultimos30dias: { ok: number; erros: number; tokensEntrada: number; tokensSaida: number };
      porFuncao: Record<string, number>;
    };
  };
}

async function chamar(caminho: string, opcoes: { metodo?: string; corpo?: unknown } = {}): Promise<Response> {
  const { data } = await supabase.auth.getSession();
  const cabecalhos: Record<string, string> = {};
  if (data.session) cabecalhos.Authorization = `Bearer ${data.session.access_token}`;
  if (opcoes.corpo !== undefined) cabecalhos['Content-Type'] = 'application/json';
  const resposta = await fetch(caminho, {
    method: opcoes.metodo ?? 'GET',
    headers: cabecalhos,
    body: opcoes.corpo !== undefined ? JSON.stringify(opcoes.corpo) : undefined,
  });
  if (!resposta.ok) {
    const corpo = await resposta.json().catch(() => null);
    throw new Error(corpo?.erro ?? `erro ${resposta.status}`);
  }
  return resposta;
}

const data = (v: string | null) => (v ? new Date(v).toLocaleDateString('pt-BR') : '—');
const dataHora = (v: string | null) => (v ? new Date(v).toLocaleString('pt-BR') : '—');

const ABAS = [['clinicas', 'Clínicas'], ['sistema', 'Sistema'], ['ferramentas', 'Ferramentas']] as const;

const COR_STATUS: Record<string, string> = {
  trial: 'bg-sky-100 text-sky-700',
  ativa: 'bg-emerald-100 text-emerald-700',
  atrasada: 'bg-amber-100 text-amber-700',
  suspensa: 'bg-orange-100 text-orange-700',
  cancelada: 'bg-slate-200 text-slate-600',
};

export default function PainelDesenvolvedor() {
  const [lista, setLista] = useState<ClinicaLinha[] | null>(null);
  const [totais, setTotais] = useState<Totais | null>(null);
  const [erro, setErro] = useState('');
  const [busca, setBusca] = useState('');
  const [filtro, setFiltro] = useState('');
  const [aberta, setAberta] = useState<string | null>(null);
  const [aba, setAba] = useState<(typeof ABAS)[number][0]>('clinicas');
  const [sistema, setSistema] = useState<Sistema | null>(null);
  const [erroSistema, setErroSistema] = useState('');

  const carregarSistema = useCallback(async () => {
    try {
      setSistema(await (await chamar('/api/desenvolvedor/sistema')).json());
      setErroSistema('');
    } catch (e) {
      setErroSistema((e as Error).message);
    }
  }, []);

  const carregar = useCallback(async () => {
    try {
      const corpo = await (await chamar('/api/desenvolvedor/clinicas')).json();
      setLista(corpo.clinicas);
      setTotais(corpo.totais);
      setErro('');
    } catch (e) {
      setErro((e as Error).message);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    carregar();
    carregarSistema();
  }, [carregar, carregarSistema]);

  const visiveis = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    return (lista ?? []).filter(
      (c) =>
        (!filtro || c.status === filtro) &&
        (!termo ||
          c.nome.toLowerCase().includes(termo) ||
          c.slug.toLowerCase().includes(termo) ||
          (c.resumo?.admins ?? []).some((e) => e.toLowerCase().includes(termo)))
    );
  }, [lista, busca, filtro]);

  function exportar() {
    const linhas = [
      ['Clínica', 'Administrador', 'Situação', 'Plano', 'Usuários ativos', 'Pacientes', 'Último acesso', 'Cadastro'],
      ...visiveis.map((c) => [
        c.nome,
        c.resumo?.admins?.join(', ') ?? '',
        ROTULO_STATUS[c.status] ?? c.status,
        ROTULO_PLANO[c.plano] ?? c.plano,
        String(c.resumo?.usuarios_ativos ?? 0),
        String(c.resumo?.pacientes ?? 0),
        data(c.resumo?.ultimo_acesso ?? null),
        data(c.criado_em),
      ]),
    ];
    const url = URL.createObjectURL(new Blob([paraCsv(linhas)], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'clinicas.csv';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }

  return (
    <main className="min-h-screen bg-background text-slate-700 p-4 sm:p-6">
      <div className="max-w-6xl mx-auto space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <h1 className="text-lg font-bold text-slate-800">Painel do desenvolvedor</h1>
          <div className="flex items-center gap-3 text-xs">
            <button type="button" onClick={() => { carregar(); carregarSistema(); }} className="inline-flex items-center gap-1 text-marca-700 hover:underline">
              <RefreshCw size={13} /> Atualizar
            </button>
            <Link href="/desenvolvedor/backup" className="text-marca-700 hover:underline">Backups</Link>
            <Link href="/integracoes" className="text-marca-700 hover:underline">Integrações</Link>
            <Link href="/agenda" className="text-marca-700 hover:underline">Voltar ao sistema</Link>
          </div>
        </div>

        {erro && <p role="alert" className="text-sm text-red-600">{erro}</p>}
        {!lista && !erro && <Carregando texto="Carregando..." className="text-sm text-slate-500" />}

        {lista && (
          <nav className="flex gap-1 border-b border-slate-200" aria-label="Seções do painel">
            {ABAS.map(([id, rotulo]) => (
              <button
                key={id}
                type="button"
                onClick={() => setAba(id)}
                aria-current={aba === id ? 'page' : undefined}
                className={`px-3 py-2 text-sm font-semibold border-b-2 -mb-px ${aba === id ? 'border-marca-600 text-marca-700' : 'border-transparent text-slate-500 hover:text-slate-800'}`}
              >
                {rotulo}
              </button>
            ))}
          </nav>
        )}

        {lista && aba !== 'clinicas' && (
          <>
            {erroSistema && <p role="alert" className="text-sm text-red-600">{erroSistema}</p>}
            {!sistema && !erroSistema && <Carregando texto="Carregando..." className="text-sm text-slate-500" />}
            {sistema && (aba === 'sistema' ? <AbaSistema s={sistema} /> : <AbaFerramentas s={sistema} />)}
          </>
        )}

        {totais && aba === 'clinicas' && (
          <section className="grid grid-cols-2 lg:grid-cols-5 gap-2">
            <Cartao titulo="Clínicas" valor={String(totais.total)} />
            <Cartao titulo="Pagantes" valor={String(totais.pagantes)} />
            <Cartao titulo="Em teste" valor={String(totais.porStatus.trial ?? 0)} destaque={totais.testesVencendo ? `${totais.testesVencendo} vencem em 3 dias` : undefined} />
            <Cartao titulo="Atrasadas / suspensas" valor={String((totais.porStatus.atrasada ?? 0) + (totais.porStatus.suspensa ?? 0))} />
            <Cartao titulo="Receita mensal estimada" valor={moeda(totais.receitaMensal)} />
          </section>
        )}

        {lista && aba === 'clinicas' && (
          <>
            <div className="flex flex-wrap gap-2">
              <label className="relative flex-1 min-w-48">
                <Search size={14} className="absolute left-2.5 top-2.5 text-slate-400" />
                <input
                  value={busca}
                  onChange={(e) => setBusca(e.target.value)}
                  placeholder="Buscar por nome, endereço ou e-mail do administrador"
                  className="w-full rounded-lg border border-slate-200 bg-white pl-8 pr-3 py-2 text-sm"
                />
              </label>
              <select
                value={filtro}
                onChange={(e) => setFiltro(e.target.value)}
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                aria-label="Filtrar por situação"
              >
                <option value="">Todas as situações</option>
                {STATUS_CLINICA.map((s) => (
                  <option key={s} value={s}>{ROTULO_STATUS[s]}</option>
                ))}
              </select>
              <button type="button" onClick={exportar} disabled={!visiveis.length} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-marca-700 disabled:opacity-50">
                <Download size={14} /> Exportar planilha
              </button>
            </div>

            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-slate-500 bg-slate-50">
                  <tr>
                    <th className="p-3">Clínica</th>
                    <th className="p-3">Situação</th>
                    <th className="p-3">Plano</th>
                    <th className="p-3 text-right">Usuários</th>
                    <th className="p-3 text-right">Pacientes</th>
                    <th className="p-3">Último acesso</th>
                    <th className="p-3">Cadastro</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visiveis.map((c) => (
                    <tr key={c.id} onClick={() => setAberta(c.id)} {...acionavelPorTeclado(() => setAberta(c.id), null)} className="cursor-pointer hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-marca-500">
                      <td className="p-3">
                        <p className="font-semibold text-slate-800">{c.nome}</p>
                        <p className="text-xs text-slate-400">{c.resumo?.admins?.[0] ?? c.slug}</p>
                      </td>
                      <td className="p-3">
                        <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${COR_STATUS[c.status] ?? ''}`}>
                          {ROTULO_STATUS[c.status] ?? c.status}
                        </span>
                        {c.status === 'trial' && <p className="text-xs text-slate-400 mt-0.5">até {data(c.trial_ends_at)}</p>}
                      </td>
                      <td className="p-3">{ROTULO_PLANO[c.plano] ?? c.plano}</td>
                      <td className="p-3 text-right">{c.resumo?.usuarios_ativos ?? 0}</td>
                      <td className="p-3 text-right">{c.resumo?.pacientes ?? 0}</td>
                      <td className="p-3 text-xs">{data(c.resumo?.ultimo_acesso ?? null)}</td>
                      <td className="p-3 text-xs">{data(c.criado_em)}</td>
                    </tr>
                  ))}
                  {!visiveis.length && (
                    <tr><td colSpan={7} className="p-6 text-center text-slate-400">Nenhuma clínica encontrada.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {aberta && (
        <PainelClinica
          id={aberta}
          fechar={() => setAberta(null)}
          aoMudar={carregar}
        />
      )}
    </main>
  );
}

function Cartao({ titulo, valor, destaque }: { titulo: string; valor: string; destaque?: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3">
      <p className="text-xs text-slate-500">{titulo}</p>
      <p className="text-xl font-bold text-slate-800">{valor}</p>
      {destaque && <p className="text-xs text-amber-600">{destaque}</p>}
    </div>
  );
}

function PainelClinica({ id, fechar, aoMudar }: { id: string; fechar: () => void; aoMudar: () => void }) {
  const [d, setD] = useState<Detalhe | null>(null);
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [nome, setNome] = useState('');
  const [dias, setDias] = useState('7');
  const [limiteIA, setLimiteIA] = useState('');
  const [motivo, setMotivo] = useState('');
  const [visao, setVisao] = useState<null | {
    clinica: string;
    pacientes: { ativos: number; arquivados: number };
    profissionais: number;
    agenda: { janela: string; porStatus: Record<string, number>; consultas: { data: string; hora_inicio: string; paciente_nome: string; procedimento: string; prestador: string; status: string }[] };
  }>(null);
  const [end, setEnd] = useState<Record<string, string>>({});
  const [novo, setNovo] = useState({ nome: '', email: '', papel: 'dentista', senha: '' });
  const [novaSenha, setNovaSenha] = useState<{ userId: string; senha: string } | null>(null);
  const [confirmacao, setConfirmacao] = useState('');
  const [senha, setSenha] = useState<{ arquivo: string; senha: string } | null>(null);

  const carregar = useCallback(async () => {
    try {
      const corpo = (await (await chamar(`/api/desenvolvedor/clinicas/${id}`)).json()) as Detalhe;
      setD(corpo);
      setNome(corpo.clinica.nome);
      setEnd(Object.fromEntries(Object.entries(corpo.endereco ?? {}).map(([k, v]) => [k, (v as string | null) ?? ''])));
      setLimiteIA(corpo.ia?.limite_diario != null ? String(corpo.ia.limite_diario) : '');
    } catch (e) {
      setErro((e as Error).message);
    }
  }, [id]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    carregar();
  }, [carregar]);

  async function alterar(corpo: Record<string, unknown>, mensagem: string) {
    setOcupado(true);
    setErro('');
    setAviso('');
    try {
      await chamar(`/api/desenvolvedor/clinicas/${id}`, { metodo: 'PATCH', corpo });
      setAviso(mensagem);
      await carregar();
      aoMudar();
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setOcupado(false);
    }
  }

  async function equipeAcao(corpo: Record<string, unknown>, mensagem: string) {
    setOcupado(true);
    setErro('');
    setAviso('');
    try {
      await chamar(`/api/desenvolvedor/clinicas/${id}/equipe`, { metodo: 'POST', corpo });
      setAviso(mensagem);
      setNovaSenha(null);
      if (corpo.acao === 'criar') setNovo({ nome: '', email: '', papel: 'dentista', senha: '' });
      await carregar();
      aoMudar();
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setOcupado(false);
    }
  }

  async function abrirSuporte() {
    setOcupado(true);
    setErro('');
    try {
      const r = await chamar(`/api/desenvolvedor/clinicas/${id}/suporte`, { metodo: 'POST', corpo: { motivo } });
      setVisao(await r.json());
      await carregar();
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setOcupado(false);
    }
  }

  async function baixarBackup() {
    if (!d) return;
    setOcupado(true);
    setErro('');
    try {
      const resposta = await chamar(`/api/desenvolvedor/backup/${id}`);
      const arquivo =
        resposta.headers.get('content-disposition')?.match(/filename="([^"]+)"/)?.[1] ?? `backup-${d.clinica.slug}.zip`;
      setSenha({ arquivo, senha: resposta.headers.get('x-backup-senha') ?? '' });
      const url = URL.createObjectURL(await resposta.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = arquivo;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      await carregar();
    } catch (e) {
      setErro(`Não foi possível gerar o backup: ${(e as Error).message}`);
    } finally {
      setOcupado(false);
    }
  }

  async function excluir() {
    setOcupado(true);
    setErro('');
    try {
      const r = await (await chamar(`/api/desenvolvedor/clinicas/${id}`, { metodo: 'DELETE', corpo: { confirmacao } })).json();
      aoMudar();
      if (r.pendencias?.length) {
        avisar.info(`Clínica excluída. Limpeza pendente: ${r.pendencias.join(', ')}.`);
      }
      fechar();
    } catch (e) {
      setErro((e as Error).message);
      setOcupado(false);
    }
  }

  const c = d?.clinica;
  const bloqueio = c ? bloqueioExclusao(c, d?.ultimo_backup ?? null) : null;
  const campo = 'rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm';
  const botao = 'bg-marca-600 hover:bg-marca-700 disabled:opacity-50 text-white text-xs font-semibold px-3 py-2 rounded-lg';

  return (
    <Modal onFechar={fechar} rotulo="Detalhes da clínica" className="fixed inset-0 z-50 flex justify-end bg-slate-900/40" onClick={fechar}>
      <aside
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl h-full overflow-y-auto bg-background p-4 space-y-4 shadow-xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-base font-bold text-slate-800 truncate">{c?.nome ?? 'Clínica'}</h2>
            {c && <p className="text-xs text-slate-400">{c.slug} · cadastrada em {data(c.criado_em)}</p>}
          </div>
          <button type="button" onClick={fechar} aria-label="Fechar" className="p-1 text-slate-500 hover:text-slate-800">
            <X size={18} />
          </button>
        </div>

        {erro && <p role="alert" className="text-sm text-red-600">{erro}</p>}
        {aviso && <p role="status" className="text-sm text-emerald-700">{aviso}</p>}
        {!d && !erro && <Carregando texto="Carregando..." className="text-sm text-slate-500" />}

        {d && c && (
          <>
            <Secao titulo="Dados">
              <div className="flex gap-2">
                <input value={nome} onChange={(e) => setNome(e.target.value)} className={`${campo} flex-1`} aria-label="Nome da clínica" />
                <button type="button" disabled={ocupado || nome.trim() === c.nome} onClick={() => alterar({ acao: 'nome', nome }, 'Nome atualizado.')} className={botao}>
                  Salvar
                </button>
              </div>
            </Secao>

            <Secao titulo="Endereço">
              {d.endereco === null ? (
                <p className="text-xs text-amber-700">Colunas de endereço ainda não existem neste banco.</p>
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-2">
                    {([['cep', 'CEP'], ['endereco', 'Rua'], ['numero', 'Número'], ['complemento', 'Complemento'], ['bairro', 'Bairro'], ['cidade', 'Cidade'], ['uf', 'UF']] as const).map(([k, rotulo]) => (
                      <label key={k} className="text-xs text-slate-500">
                        {rotulo}
                        <input value={end[k] ?? ''} onChange={(e) => setEnd({ ...end, [k]: e.target.value })} className={`${campo} w-full mt-1`} />
                      </label>
                    ))}
                  </div>
                  <button type="button" disabled={ocupado} onClick={() => alterar({ acao: 'dados', dados: end }, 'Endereço atualizado.')} className={botao}>
                    Salvar endereço
                  </button>
                </>
              )}
            </Secao>

            <Secao titulo="Plano e situação">
              <div className="grid grid-cols-2 gap-2">
                <label className="text-xs text-slate-500">
                  Plano
                  <select
                    value={c.plano}
                    disabled={ocupado}
                    onChange={(e) => alterar({ acao: 'plano', plano: e.target.value }, 'Plano atualizado.')}
                    className={`${campo} w-full mt-1`}
                  >
                    {PLANOS_CLINICA.map((p) => <option key={p} value={p}>{ROTULO_PLANO[p]}</option>)}
                  </select>
                </label>
                <label className="text-xs text-slate-500">
                  Situação
                  <select
                    value={c.status}
                    disabled={ocupado}
                    onChange={(e) => alterar({ acao: 'status', status: e.target.value }, 'Situação atualizada.')}
                    className={`${campo} w-full mt-1`}
                  >
                    {STATUS_CLINICA.map((s) => <option key={s} value={s}>{ROTULO_STATUS[s]}</option>)}
                  </select>
                </label>
              </div>
              <p className="text-xs text-slate-500">
                Teste até {data(c.trial_ends_at)} ·{' '}
                {d.assinatura ? `assinatura no Mercado Pago: ${d.assinatura.status_mp}` : 'sem assinatura no Mercado Pago'}
              </p>
              <div className="flex items-center gap-2">
                <input type="number" min={1} max={365} value={dias} onChange={(e) => setDias(e.target.value)} className={`${campo} w-20`} aria-label="Dias de teste" />
                <button type="button" disabled={ocupado} onClick={() => alterar({ acao: 'teste', dias: Number(dias) }, 'Teste estendido.')} className={botao}>
                  Estender teste (dias)
                </button>
              </div>
            </Secao>

            <Secao titulo="Inteligência artificial">
              {!d.ia.configurada && (
                <p className="text-xs text-amber-700">Aplique a migration 20270102_ia_controle_clinica.sql no Supabase para ligar/desligar e limitar.</p>
              )}
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={d.ia.ativa}
                  disabled={ocupado || !d.ia.configurada}
                  onChange={(e) => alterar({ acao: 'ia', ativa: e.target.checked }, e.target.checked ? 'IA ligada.' : 'IA desligada.')}
                />
                IA liberada para esta clínica
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={0}
                  max={100000}
                  placeholder="padrão (500)"
                  value={limiteIA}
                  onChange={(e) => setLimiteIA(e.target.value)}
                  className={`${campo} w-28`}
                  aria-label="Limite de chamadas de IA por dia"
                />
                <button
                  type="button"
                  disabled={ocupado || !d.ia.configurada}
                  onClick={() => alterar({ acao: 'ia', limite: limiteIA.trim() === '' ? null : Number(limiteIA) }, 'Limite atualizado.')}
                  className={botao}
                >
                  Salvar limite por dia
                </button>
              </div>
              <p className="text-xs text-slate-500">
                Últimas 24 h: {d.ia.uso.ultimas24h.ok} chamadas ok, {d.ia.uso.ultimas24h.erros} com erro · 30 dias: {d.ia.uso.ultimos30dias.ok} ok,{' '}
                {d.ia.uso.ultimos30dias.erros} erros, {d.ia.uso.ultimos30dias.tokensEntrada + d.ia.uso.ultimos30dias.tokensSaida} tokens
              </p>
              {Object.keys(d.ia.uso.porFuncao).length > 0 && (
                <p className="text-xs text-slate-400">
                  {Object.entries(d.ia.uso.porFuncao).map(([f, n]) => `${f.replace(/_/g, ' ')}: ${n}`).join(' · ')}
                </p>
              )}
            </Secao>

            <Secao titulo={`Equipe (${d.equipe.length})`}>
              <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
                {d.equipe.map((m) => (
                  <li key={m.user_id} className="p-2.5 flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm text-slate-800 truncate">{m.email ?? m.user_id}</p>
                      <p className="text-xs text-slate-400">último acesso {data(m.ultimo_acesso)}</p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <select
                        value={m.papel === 'equipe' ? 'dentista' : m.papel}
                        disabled={ocupado}
                        onChange={(e) => alterar({ acao: 'membro', userId: m.user_id, papel: e.target.value }, 'Papel atualizado.')}
                        className="rounded border border-slate-200 text-xs px-1.5 py-1"
                        aria-label="Papel"
                      >
                        {PAPEIS.map((p) => (
                          <option key={p} value={p}>
                            {NOMES_PAPEL[p]}
                          </option>
                        ))}
                        {!papelDoBanco(m.papel) && <option value={m.papel}>{m.papel}</option>}
                      </select>
                      <button
                        type="button"
                        disabled={ocupado}
                        onClick={() => alterar({ acao: 'membro', userId: m.user_id, ativo: !m.ativo }, m.ativo ? 'Acesso bloqueado.' : 'Acesso liberado.')}
                        className={`text-xs font-semibold ${m.ativo ? 'text-red-600' : 'text-emerald-700'} hover:underline`}
                      >
                        {m.ativo ? 'Bloquear' : 'Liberar'}
                      </button>
                    </div>
                    <div className="basis-full flex flex-wrap items-center gap-3 text-xs">
                      <button type="button" disabled={ocupado} onClick={() => setNovaSenha(novaSenha?.userId === m.user_id ? null : { userId: m.user_id, senha: '' })} className="text-slate-600 hover:underline">
                        Nova senha
                      </button>
                      <button
                        type="button"
                        disabled={ocupado}
                        onClick={() => window.confirm('Remover o 2FA de ' + (m.email ?? 'este usuário') + '? Ele cadastra de novo no próximo acesso.') && equipeAcao({ acao: 'fator', userId: m.user_id }, '2FA removido.')}
                        className="text-slate-600 hover:underline"
                      >
                        Zerar 2FA
                      </button>
                      <button
                        type="button"
                        disabled={ocupado}
                        onClick={() => window.confirm('Remover ' + (m.email ?? 'este usuário') + ' da clínica? A conta de login não é apagada.') && equipeAcao({ acao: 'remover', userId: m.user_id }, 'Removido da clínica.')}
                        className="text-red-600 hover:underline"
                      >
                        Remover da clínica
                      </button>
                    </div>
                    {novaSenha?.userId === m.user_id && (
                      <div className="basis-full flex items-center gap-2">
                        <input
                          type="text"
                          autoComplete="off"
                          value={novaSenha.senha}
                          onChange={(e) => setNovaSenha({ userId: m.user_id, senha: e.target.value })}
                          placeholder="senha provisória"
                          className={`${campo} flex-1`}
                          aria-label="Senha provisória"
                        />
                        <button type="button" disabled={ocupado} onClick={() => equipeAcao({ acao: 'senha', userId: m.user_id, senha: novaSenha.senha }, 'Senha provisória definida. A pessoa troca no próximo acesso.')} className={botao}>
                          Definir
                        </button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
              <div className="rounded-lg border border-slate-200 bg-white p-2.5 space-y-2">
                <p className="text-xs font-semibold text-slate-600">Cadastrar membro</p>
                <div className="grid grid-cols-2 gap-2">
                  <input value={novo.nome} onChange={(e) => setNovo({ ...novo, nome: e.target.value })} placeholder="Nome" className={campo} aria-label="Nome do novo membro" />
                  <input type="email" value={novo.email} onChange={(e) => setNovo({ ...novo, email: e.target.value })} placeholder="E-mail" className={campo} aria-label="E-mail do novo membro" />
                  <select value={novo.papel} onChange={(e) => setNovo({ ...novo, papel: e.target.value })} className={campo} aria-label="Papel do novo membro">
                    {PAPEIS.map((p) => <option key={p} value={p}>{NOMES_PAPEL[p]}</option>)}
                  </select>
                  <input type="text" autoComplete="off" value={novo.senha} onChange={(e) => setNovo({ ...novo, senha: e.target.value })} placeholder="Senha provisória" className={campo} aria-label="Senha provisória do novo membro" />
                </div>
                <button type="button" disabled={ocupado} onClick={() => equipeAcao({ acao: 'criar', ...novo }, 'Membro cadastrado.')} className={botao}>
                  Cadastrar
                </button>
              </div>
            </Secao>

            <Secao titulo="Integrações">
              <p className="text-xs text-slate-500">Chaves da API, webhook e robô de atendimento desta clínica.</p>
              <Link href={`/integracoes?clinica=${id}`} className={`${botao} inline-flex items-center gap-1.5`}>
                Abrir integrações
              </Link>
            </Secao>

            <Secao titulo="Visão de suporte (somente leitura)">
              <p className="text-xs text-slate-500">Agenda e números gerais. Sem prontuário, anamnese, exames, contato ou financeiro de paciente. Cada abertura fica no histórico com o motivo.</p>
              <div className="flex gap-2">
                <input value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Motivo (ex.: chamado 123, agenda vazia)" className={`${campo} flex-1`} aria-label="Motivo do acesso de suporte" />
                <button type="button" disabled={ocupado || motivo.trim().length < 8} onClick={abrirSuporte} className={botao}>
                  Abrir
                </button>
              </div>
              {visao && (
                <div className="rounded-lg border border-slate-200 bg-white p-2.5 space-y-2 text-xs text-slate-600">
                  <p>
                    {visao.pacientes.ativos} pacientes ativos · {visao.pacientes.arquivados} arquivados · {visao.profissionais} profissionais
                  </p>
                  <p>
                    Agenda ({visao.agenda.janela}): {Object.entries(visao.agenda.porStatus).map(([k, n]) => `${k} ${n}`).join(' · ') || 'vazia'}
                  </p>
                  <ul className="max-h-64 overflow-y-auto divide-y divide-slate-100">
                    {visao.agenda.consultas.map((c, i) => (
                      <li key={i} className="py-1">
                        {c.data} {String(c.hora_inicio).slice(0, 5)} · {c.paciente_nome} · {c.procedimento} · {c.prestador} · {c.status}
                      </li>
                    ))}
                  </ul>
                  <button type="button" onClick={() => { setVisao(null); setMotivo(''); }} className="font-semibold text-slate-600 hover:underline">
                    Fechar visão
                  </button>
                </div>
              )}
            </Secao>

            <Secao titulo="Backup">
              <p className="text-xs text-slate-500">Último backup: {dataHora(d.ultimo_backup)}</p>
              <button type="button" disabled={ocupado} onClick={baixarBackup} className={`${botao} inline-flex items-center gap-1.5`}>
                <Download size={14} /> Baixar backup
              </button>
              {senha && (
                <div className="rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-xs space-y-1">
                  <p className="font-semibold text-amber-800">Guarde a senha agora: ela não fica salva e some ao fechar esta página.</p>
                  <p className="text-slate-500 break-all">{senha.arquivo}</p>
                  <code className="text-sm font-semibold text-slate-800 select-all break-all">{senha.senha}</code>
                </div>
              )}
            </Secao>

            <Secao titulo="Histórico de ações">
              {d.acoes.length === 0 && <p className="text-xs text-slate-400">Nenhuma ação registrada.</p>}
              <ul className="space-y-1">
                {d.acoes.map((a, i) => (
                  <li key={i} className="text-xs text-slate-500">
                    <span className="text-slate-400">{dataHora(a.em)}</span> · <b className="text-slate-700">{a.acao}</b>{' '}
                    {Object.entries(a.detalhes).map(([k, v]) => `${k}: ${String(v)}`).join(' · ')}
                  </li>
                ))}
              </ul>
            </Secao>

            <section className="rounded-xl border border-red-300 bg-red-50 p-3 space-y-2">
              <h3 className="text-sm font-bold text-red-700">Zona de perigo: excluir clínica</h3>
              <p className="text-xs text-red-700">
                Apaga para sempre todos os dados, arquivos e contas de acesso desta clínica, e cancela a cobrança no
                Mercado Pago. Não há como desfazer. Só vale para clínica Cancelada ou Suspensa, com backup baixado nas
                últimas 24 horas.
              </p>
              {bloqueio ? (
                <p className="text-xs font-semibold text-red-800">{bloqueio}</p>
              ) : (
                <>
                  <input
                    value={confirmacao}
                    onChange={(e) => setConfirmacao(e.target.value)}
                    placeholder={`Digite: ${c.nome}`}
                    className={`${campo} w-full`}
                    aria-label="Confirmação do nome da clínica"
                  />
                  <button
                    type="button"
                    disabled={ocupado || confirmacao.trim() !== c.nome}
                    onClick={excluir}
                    className="inline-flex items-center gap-1.5 bg-red-600 hover:bg-red-700 disabled:opacity-40 text-white text-xs font-semibold px-3 py-2 rounded-lg"
                  >
                    <Trash2 size={14} /> Excluir definitivamente
                  </button>
                </>
              )}
            </section>
          </>
        )}
      </aside>
    </Modal>
  );
}

function Secao({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">{titulo}</h3>
      {children}
    </section>
  );
}
