'use client';

// Robô de atendimento (OpenBot) e integrações. Só o admin da clínica usa.
// Em cima, o caminho do dentista leigo: 1 botão baixa o arquivo pronto, 1 botão copia a frase
// que ele cola no OpenBot. Embaixo, fechado, o que é para técnicos (chaves, MCP, OpenAPI, webhook).
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Bot, Check, ClipboardCopy, Copy, Download, KeyRound, Plus, PowerOff, Send, Trash2, Webhook } from 'lucide-react';
import {
  arquivosDoPacote,
  comandoClaudeCode,
  configuracaoMcp,
  mensagemInstalacao,
  montarZip,
  PASTA_SKILL,
} from '@/lib/api-externa/pacoteOpenBot';
import { tokenSessao } from '@/lib/gestao';
import { avisar, confirmar } from '@/lib/avisos';
import { Carregando } from '@/components/ui/Carregando';

type Chave = {
  id: string;
  nome: string;
  prefixo: string;
  criado_em: string;
  ultimo_uso_em: string | null;
  revogada_em: string | null;
};
type Entrega = {
  evento: string;
  criado_em: string;
  status_http: number | null;
  erro: string | null;
};
type Acesso = {
  metodo: string;
  rota: string;
  status: number;
  criado_em: string;
};
type Estado = {
  liberado: boolean;
  nome: string;
  dentistas: number;
  dentistas_com_horario: number;
  base: string;
  chaves: Chave[];
  webhook: { url: string; eventos: string[]; ativo: boolean } | null;
  eventos: string[];
  entregas: Entrega[];
  acessos: Acesso[];
};

const ROTULO_EVENTO: Record<string, string> = {
  'appointment.created': 'Consulta marcada',
  'appointment.updated': 'Consulta alterada',
  'appointment.canceled': 'Consulta desmarcada',
  ping: 'Teste',
};

const caixa = 'w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-marca-500';
const cartao = 'bg-white border border-slate-200 rounded-xl p-4 space-y-3';
const quando = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString('pt-BR', {
        dateStyle: 'short',
        timeStyle: 'short',
      })
    : '—';

async function chamar(metodo: 'GET' | 'POST', corpo?: unknown) {
  const token = await tokenSessao();
  // Painel do desenvolvedor: /integracoes?clinica=<id> abre as integrações dessa clínica.
  const clinica = new URLSearchParams(window.location.search).get('clinica');
  const r = await fetch(`/api/clinicas/integracoes${clinica ? `?clinica=${encodeURIComponent(clinica)}` : ''}`, {
    method: metodo,
    headers: {
      authorization: `Bearer ${token ?? ''}`,
      ...(corpo ? { 'content-type': 'application/json' } : {}),
    },
    body: corpo ? JSON.stringify(corpo) : undefined,
  });
  const dados = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(dados.erro ?? 'Não foi possível concluir.');
  return dados;
}

function copiar(texto: string) {
  navigator.clipboard.writeText(texto).then(
    () => avisar.sucesso('Copiado.'),
    () => avisar.erro('Não foi possível copiar. Selecione e copie à mão.'),
  );
}

const NOME_ROBO = 'OpenBot';

function baixarZip(arquivos: Record<string, string>, nome: string) {
  const blob = new Blob([montarZip(arquivos) as BlobPart], {
    type: 'application/zip',
  });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = nome;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}

function Passo({ n, feito, titulo, children }: { n: number; feito?: boolean; titulo: string; children: React.ReactNode }) {
  return (
    <li className="flex gap-3">
      <span
        className={`shrink-0 w-9 h-9 rounded-full grid place-items-center text-base font-bold ${
          feito ? 'bg-emerald-600 text-white' : 'bg-marca-100 text-marca-800'
        }`}
        aria-hidden
      >
        {feito ? <Check size={20} /> : n}
      </span>
      <div className="flex-1 space-y-2 pt-1">
        <p className="font-bold text-slate-800 text-base">{titulo}</p>
        {children}
      </div>
    </li>
  );
}

function Copiavel({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <div>
      <div className="text-xs font-bold text-slate-700 mb-1">{rotulo}</div>
      <div className="flex gap-2">
        <code className="flex-1 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs break-all">{valor}</code>
        <button type="button" onClick={() => copiar(valor)} className="px-2.5 text-slate-500 hover:text-marca-700" title="Copiar">
          <Copy size={18} />
        </button>
      </div>
    </div>
  );
}

export default function IntegracoesPage() {
  const [estado, setEstado] = useState<Estado | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [nomeChave, setNomeChave] = useState('');
  const [chaveNova, setChaveNova] = useState<string | null>(null);
  const [segredoNovo, setSegredoNovo] = useState<string | null>(null);
  const [url, setUrl] = useState('');
  const [eventos, setEventos] = useState<string[]>([]);
  const [ocupado, setOcupado] = useState(false);
  const [baixou, setBaixou] = useState(false);
  const [copiouMensagem, setCopiouMensagem] = useState(false);

  const carregar = useCallback(async () => {
    try {
      const e = (await chamar('GET')) as Estado;
      setEstado(e);
      setUrl(e.webhook?.url ?? '');
      setEventos(e.webhook?.eventos ?? e.eventos);
      setErro(null);
    } catch (x) {
      setErro((x as Error).message);
    }
  }, []);

  useEffect(() => {
    let ativo = true;
    chamar('GET')
      .then((e: Estado) => {
        if (!ativo) return;
        setEstado(e);
        setUrl(e.webhook?.url ?? '');
        setEventos(e.webhook?.eventos ?? e.eventos);
      })
      .catch((x: Error) => ativo && setErro(x.message));
    return () => {
      ativo = false;
    };
  }, []);

  async function executar(corpo: Record<string, unknown>, sucesso?: string) {
    setOcupado(true);
    try {
      const r = await chamar('POST', corpo);
      if (sucesso) avisar.sucesso(sucesso);
      await carregar();
      return r;
    } catch (x) {
      avisar.erro((x as Error).message);
      return null;
    } finally {
      setOcupado(false);
    }
  }

  if (erro) {
    return (
      <div className="p-4 md:p-6 max-w-4xl">
        <h1 className="text-xl font-bold text-slate-800">Integrações</h1>
        <p className="mt-3 text-sm text-red-700">{erro}</p>
      </div>
    );
  }
  if (!estado) return <Carregando />;

  const robo = estado.chaves.find((c) => c.nome === NOME_ROBO && !c.revogada_em) ?? null;
  const horariosOk = estado.dentistas > 0 && estado.dentistas_com_horario >= estado.dentistas;

  async function baixarRobo() {
    if (robo && !(await confirmar('O robô já foi baixado antes. Baixar de novo faz o arquivo antigo parar de funcionar. Continuar?')))
      return;
    const r = await executar({
      acao: 'criar_chave',
      nome: NOME_ROBO,
      substituir: true,
    });
    if (!r?.chave) return;
    baixarZip(arquivosDoPacote(estado!.base, r.chave, estado!.nome), `${PASTA_SKILL}.zip`);
    setChaveNova(r.chave);
    setBaixou(true);
    avisar.sucesso('Arquivo baixado. Ele está na pasta Downloads.');
  }

  function copiarMensagem() {
    navigator.clipboard.writeText(mensagemInstalacao()).then(
      () => {
        setCopiouMensagem(true);
        avisar.sucesso('Mensagem copiada. Agora cole no OpenBot.');
      },
      () => avisar.erro('Não foi possível copiar. Selecione o texto abaixo e copie.'),
    );
  }

  const modoDesenvolvedor = new URLSearchParams(window.location.search).has('clinica');

  return (
    <div className="p-4 md:p-6 space-y-5 max-w-3xl">
      {modoDesenvolvedor && (
        <p className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          Modo desenvolvedor: você está gerenciando as integrações de <b>{estado.nome}</b>. As ações ficam registradas no
          histórico da clínica. <a href="/desenvolvedor" className="underline">Voltar ao painel</a>
        </p>
      )}
      <div>
        <h1 className="text-xl font-bold text-slate-800 flex items-center gap-2">
          <Bot size={24} /> Robô de atendimento
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          O OpenBot é um programa de robô que fica no seu computador. Ligado ao SorriGo, ele consegue ver os horários livres, marcar,
          confirmar e desmarcar consultas na sua agenda. Ele nunca vê prontuário, anamnese nem financeiro.
        </p>
      </div>

      {!estado.liberado && (
        <div className="bg-amber-50 border border-amber-200 text-amber-900 rounded-xl p-4 text-sm">
          O robô funciona nos planos <strong>Consultório</strong> e <strong>Sistema + site</strong>.{' '}
          <Link href="/assinatura" className="underline font-bold">
            Ver planos
          </Link>
        </div>
      )}

      {robo && !baixou && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex flex-wrap items-center gap-3">
          <Check className="text-emerald-700" size={22} />
          <div className="flex-1 text-sm text-emerald-900">
            <strong>Robô conectado.</strong>{' '}
            {robo.ultimo_uso_em ? `Usou a agenda pela última vez em ${quando(robo.ultimo_uso_em)}.` : 'Ainda não usou a agenda.'}
          </div>
          <button
            type="button"
            disabled={ocupado}
            className="inline-flex items-center gap-1.5 border border-red-300 text-red-700 bg-white text-sm font-bold px-3.5 py-2 rounded-lg"
            onClick={async () => {
              if (await confirmar('Desligar o robô? Ele para de mexer na agenda na hora.', { perigo: true })) {
                await executar({ acao: 'revogar_chave', id: robo.id }, 'Robô desligado.');
              }
            }}
          >
            <PowerOff size={18} /> Desligar o robô
          </button>
        </div>
      )}

      <section className="bg-white border border-slate-200 rounded-xl p-5">
        <h2 className="font-bold text-slate-800 text-lg mb-4">
          {robo && !baixou ? 'Instalar em outro computador' : 'Como ligar (3 passos)'}
        </h2>
        <ol className="space-y-6">
          <Passo n={1} feito={horariosOk} titulo="Diga ao SorriGo os horários de cada dentista">
            <p className="text-sm text-slate-600">
              Assim o robô só marca quando o dentista atende.{' '}
              {estado.dentistas > 0 && `${estado.dentistas_com_horario} de ${estado.dentistas} dentista(s) já têm horário.`}
            </p>
            {!horariosOk && (
              <Link href="/cadastros" className="inline-block text-sm font-bold text-marca-700 underline">
                Abrir Cadastros → Profissionais → botão do relógio
              </Link>
            )}
          </Passo>

          <Passo n={2} feito={baixou} titulo="Baixe o arquivo do robô">
            <p className="text-sm text-slate-600">Ele já vem pronto com os dados da sua clínica. Não precisa abrir.</p>
            <button
              type="button"
              disabled={ocupado}
              onClick={baixarRobo}
              className="inline-flex items-center gap-2 bg-marca-600 hover:bg-marca-700 text-white text-base font-bold px-5 py-3 rounded-xl disabled:opacity-50"
            >
              <Download size={22} /> {baixou ? 'Baixar o arquivo de novo' : 'Baixar o arquivo do robô'}
            </button>
            {baixou && <p className="text-sm text-emerald-800">Pronto: o arquivo {PASTA_SKILL}.zip está na pasta Downloads.</p>}
          </Passo>

          <Passo n={3} feito={copiouMensagem} titulo="Abra o OpenBot e cole a mensagem">
            <p className="text-sm text-slate-600">
              Clique no botão abaixo. Depois abra o OpenBot, clique na caixa de conversa, aperte <strong>Ctrl + V</strong> e depois{' '}
              <strong>Enter</strong>. O próprio robô termina a instalação e responde com a lista dos seus dentistas.
            </p>
            <button
              type="button"
              disabled={!baixou && !robo}
              onClick={copiarMensagem}
              className="inline-flex items-center gap-2 bg-slate-800 hover:bg-slate-900 text-white text-base font-bold px-5 py-3 rounded-xl disabled:opacity-40"
            >
              <ClipboardCopy size={22} /> Copiar mensagem
            </button>
            {!baixou && !robo && <p className="text-xs text-slate-500">Primeiro faça o passo 2.</p>}
            <p className="text-xs text-slate-500 bg-slate-50 rounded-lg p-2">{mensagemInstalacao()}</p>
          </Passo>
        </ol>

        <div className="mt-6 border-t border-slate-100 pt-4 text-sm text-slate-600 space-y-1">
          <p className="font-bold text-slate-800">Depois, é só conversar com o robô. Exemplos:</p>
          <p>“Quais horários a Dra. Ana tem livres amanhã?”</p>
          <p>“Marque uma limpeza para Maria Souza, telefone 15 99123-4567, sexta às 9h.”</p>
          <p>“Desmarque a consulta do João de amanhã.”</p>
          <p className="text-xs text-slate-500 pt-2">
            O robô faz as coisas sem pedir licença a cada passo. Nas primeiras vezes, confira a agenda depois de cada pedido.
          </p>
        </div>
      </section>

      <details className="group">
        <summary className="cursor-pointer text-sm font-bold text-slate-500 hover:text-slate-700">
          Configurações para técnicos (outros robôs, n8n, Make, Gemini)
        </summary>
        <div className="space-y-5 mt-4">
          {/* Chaves */}
          <section className={cartao}>
            <h2 className="font-bold text-slate-800 flex items-center gap-2">
              <KeyRound size={18} /> Chaves de acesso
            </h2>
            <p className="text-xs text-slate-500">
              Cada chave dá acesso à agenda e ao cadastro básico dos pacientes desta clínica (nunca a prontuário, anamnese ou financeiro).
              Use uma chave por ferramenta, para poder revogar só a que não usa mais.
            </p>
            {chaveNova && (
              <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-3 space-y-3">
                <p className="text-sm font-bold text-emerald-800">Copie agora: a chave não aparece de novo.</p>
                <Copiavel rotulo="Chave" valor={chaveNova} />
                <Copiavel rotulo="Claude Code (cole no terminal)" valor={comandoClaudeCode(estado.base, chaveNova)} />
                <Copiavel rotulo="Configuração MCP (Claude Desktop, Cursor e outros)" valor={configuracaoMcp(estado.base, chaveNova)} />
                <button
                  type="button"
                  onClick={() => baixarZip(arquivosDoPacote(estado.base, chaveNova, estado.nome), `${PASTA_SKILL}.zip`)}
                  className="inline-flex items-center gap-1.5 bg-slate-800 text-white text-xs font-bold px-3.5 py-2 rounded-lg"
                >
                  <Download size={16} /> Pacote do OpenBot com esta chave
                </button>
                <button type="button" onClick={() => setChaveNova(null)} className="block text-xs text-emerald-800 underline">
                  Já copiei
                </button>
              </div>
            )}
            <form
              className="flex gap-2"
              onSubmit={async (e) => {
                e.preventDefault();
                const r = await executar({
                  acao: 'criar_chave',
                  nome: nomeChave,
                });
                if (r?.chave) setChaveNova(r.chave);
              }}
            >
              <input
                className={caixa}
                value={nomeChave}
                maxLength={80}
                onChange={(e) => setNomeChave(e.target.value)}
                placeholder="Nome (ex.: n8n)"
                aria-label="Nome da chave"
              />
              <button
                type="submit"
                disabled={ocupado}
                className="inline-flex items-center gap-1.5 bg-marca-600 hover:bg-marca-700 text-white text-xs font-bold px-3.5 rounded-lg disabled:opacity-50 whitespace-nowrap"
              >
                <Plus size={18} /> Criar chave
              </button>
            </form>
            {estado.chaves.length > 0 && (
              <table className="w-full text-xs">
                <thead className="text-slate-500 text-left">
                  <tr>
                    <th className="py-1.5">Nome</th>
                    <th>Chave</th>
                    <th>Criada</th>
                    <th>Último uso</th>
                    <th />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {estado.chaves.map((c) => (
                    <tr key={c.id} className={c.revogada_em ? 'opacity-50' : ''}>
                      <td className="py-2 font-bold text-slate-800">{c.nome}</td>
                      <td>
                        <code>{c.prefixo}…</code>
                      </td>
                      <td>{quando(c.criado_em)}</td>
                      <td>{c.revogada_em ? 'Revogada' : quando(c.ultimo_uso_em)}</td>
                      <td className="text-right">
                        {!c.revogada_em && (
                          <button
                            type="button"
                            title="Revogar"
                            className="p-1.5 text-slate-400 hover:text-red-600"
                            onClick={async () => {
                              if (
                                await confirmar(`Revogar a chave "${c.nome}"? O que usa esta chave para de funcionar na hora.`, {
                                  perigo: true,
                                })
                              ) {
                                await executar({ acao: 'revogar_chave', id: c.id }, 'Chave revogada.');
                              }
                            }}
                          >
                            <Trash2 size={18} />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>

          <section className={cartao}>
            <h2 className="font-bold text-slate-800 flex items-center gap-2">
              <Bot size={18} /> Endereços para agentes de IA
            </h2>
            <Copiavel rotulo="Servidor MCP (cabeçalho Authorization: Bearer <chave>)" valor={`${estado.base}/api/v1/mcp`} />
            <Copiavel rotulo="Especificação OpenAPI" valor={`${estado.base}/api/v1/openapi.json`} />
            <Copiavel rotulo="Funções para o Gemini (function calling)" valor={`${estado.base}/api/v1/tools.json`} />
            <p className="text-xs text-slate-500">Limite: 60 chamadas por minuto por chave.</p>
          </section>

          {/* Webhook */}
          <section className={cartao}>
            <h2 className="font-bold text-slate-800 flex items-center gap-2">
              <Webhook size={18} /> Avisos de agendamento (webhook)
            </h2>
            <p className="text-xs text-slate-500">
              O SorriGo envia um POST para este endereço quando uma consulta é marcada, alterada ou desmarcada (pela tela ou pela API). Cada
              aviso leva o cabeçalho <code>X-Sorrigo-Signature</code>: HMAC-SHA256 de <code>timestamp.corpo</code> com o segredo.
            </p>
            {segredoNovo && (
              <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-3 space-y-2">
                <p className="text-sm font-bold text-emerald-800">Copie o segredo agora: ele não aparece de novo.</p>
                <Copiavel rotulo="Segredo do webhook" valor={segredoNovo} />
                <button type="button" onClick={() => setSegredoNovo(null)} className="text-xs text-emerald-800 underline">
                  Já copiei
                </button>
              </div>
            )}
            <input
              className={caixa}
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://seu-n8n.com/webhook/sorrigo"
              aria-label="Endereço do webhook"
            />
            <div className="flex flex-wrap gap-4 text-xs text-slate-700">
              {estado.eventos.map((ev) => (
                <label key={ev} className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={eventos.includes(ev)}
                    onChange={(e) => setEventos(e.target.checked ? [...eventos, ev] : eventos.filter((x) => x !== ev))}
                  />
                  {ROTULO_EVENTO[ev] ?? ev}
                </label>
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={ocupado}
                className="bg-marca-600 hover:bg-marca-700 text-white text-xs font-bold px-3.5 py-2 rounded-lg disabled:opacity-50"
                onClick={async () => {
                  const r = await executar({ acao: 'salvar_webhook', url, eventos, ativo: true }, 'Webhook salvo.');
                  if (r?.segredo) setSegredoNovo(r.segredo);
                }}
              >
                Salvar
              </button>
              {estado.webhook && (
                <>
                  <button
                    type="button"
                    disabled={ocupado}
                    className="inline-flex items-center gap-1.5 border border-slate-300 text-xs font-bold px-3.5 py-2 rounded-lg"
                    onClick={() => executar({ acao: 'testar_webhook' }, 'Teste enviado. Confira o resultado abaixo em alguns segundos.')}
                  >
                    <Send size={16} /> Enviar teste
                  </button>
                  <button
                    type="button"
                    disabled={ocupado}
                    className="border border-slate-300 text-xs font-bold px-3.5 py-2 rounded-lg"
                    onClick={async () => {
                      if (!(await confirmar('Gerar um segredo novo? O antigo para de valer na hora.'))) return;
                      const r = await executar({
                        acao: 'salvar_webhook',
                        url,
                        eventos,
                        ativo: true,
                        novo_segredo: true,
                      });
                      if (r?.segredo) setSegredoNovo(r.segredo);
                    }}
                  >
                    Gerar novo segredo
                  </button>
                  <button
                    type="button"
                    disabled={ocupado}
                    className="text-xs text-red-700 px-2"
                    onClick={async () => {
                      if (await confirmar('Remover o webhook? Os avisos param de ser enviados.', { perigo: true })) {
                        await executar({ acao: 'remover_webhook' }, 'Webhook removido.');
                        setUrl('');
                      }
                    }}
                  >
                    Remover
                  </button>
                </>
              )}
            </div>
            {estado.entregas.length > 0 && (
              <table className="w-full text-xs">
                <thead className="text-slate-500 text-left">
                  <tr>
                    <th className="py-1.5">Quando</th>
                    <th>Evento</th>
                    <th>Resposta</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {estado.entregas.map((e, i) => (
                    <tr key={i}>
                      <td className="py-1.5">{quando(e.criado_em)}</td>
                      <td>{ROTULO_EVENTO[e.evento] ?? e.evento}</td>
                      <td className={e.status_http && e.status_http < 300 ? 'text-emerald-700' : 'text-red-700'}>
                        {e.status_http ?? (e.erro ? `Falhou: ${e.erro}` : 'Enviando…')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>

          {/* Auditoria */}
          <section className={cartao}>
            <h2 className="font-bold text-slate-800">Registro de uso da API</h2>
            <p className="text-xs text-slate-500">Últimas chamadas feitas com as chaves da clínica (LGPD: quem acessou o quê e quando).</p>
            {estado.acessos.length === 0 ? (
              <p className="text-xs text-slate-400">Nenhuma chamada ainda.</p>
            ) : (
              <table className="w-full text-xs">
                <thead className="text-slate-500 text-left">
                  <tr>
                    <th className="py-1.5">Quando</th>
                    <th>Chamada</th>
                    <th>Resultado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {estado.acessos.map((a, i) => (
                    <tr key={i}>
                      <td className="py-1.5 whitespace-nowrap">{quando(a.criado_em)}</td>
                      <td>
                        <code>
                          {a.metodo} {a.rota.replace('/api/v1/external', '')}
                        </code>
                      </td>
                      <td className={a.status < 400 ? 'text-emerald-700' : 'text-red-700'}>{a.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        </div>
      </details>
    </div>
  );
}
