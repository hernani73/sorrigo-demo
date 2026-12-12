'use client';

import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { linkWhatsApp } from '@/lib/crm';
import { CARENCIA_DIAS, DIAS_AVISO_EMAIL, MAX_PARCELAS, MAX_SEGUNDAS_VIAS, hojeSaoPaulo, parcelar, type Boleto, type Pagador, type StatusBoleto } from '@/lib/boletos';
import { dataBR, moeda } from '@/lib/formatar';
import { confirmar } from '@/lib/avisos';

const CAMPOS: { campo: keyof Pagador; rotulo: string; largura: string }[] = [
  { campo: 'nome', rotulo: 'Nome completo do pagador', largura: 'sm:col-span-3' },
  { campo: 'cpf', rotulo: 'CPF', largura: 'sm:col-span-1' },
  { campo: 'email', rotulo: 'E-mail', largura: 'sm:col-span-2' },
  { campo: 'cep', rotulo: 'CEP', largura: 'sm:col-span-1' },
  { campo: 'rua', rotulo: 'Rua', largura: 'sm:col-span-4' },
  { campo: 'numero', rotulo: 'Número', largura: 'sm:col-span-1' },
  { campo: 'bairro', rotulo: 'Bairro', largura: 'sm:col-span-1' },
  { campo: 'cidade', rotulo: 'Cidade', largura: 'sm:col-span-5' },
  { campo: 'uf', rotulo: 'UF', largura: 'sm:col-span-1' },
];

const VAZIO: Pagador = { nome: '', cpf: '', email: '', cep: '', rua: '', numero: '', bairro: '', cidade: '', uf: '' };

const STATUS: Record<StatusBoleto, { rotulo: string; cor: string }> = {
  agendado: { rotulo: 'Agendado', cor: 'bg-slate-100 text-slate-700' },
  emitindo: { rotulo: 'Emitindo', cor: 'bg-slate-100 text-slate-700' },
  pendente: { rotulo: 'Aguardando pagamento', cor: 'bg-amber-100 text-amber-800' },
  pago: { rotulo: 'Pago', cor: 'bg-emerald-100 text-emerald-800' },
  cancelado: { rotulo: 'Cancelado', cor: 'bg-red-50 text-red-700' },
};

const CLASSE_CAMPO = 'w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-marca-500';

async function chamar(url: string, corpo?: unknown) {
  const { data } = await supabase.auth.getSession();
  const resposta = await fetch(url, {
    method: corpo ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${data.session?.access_token ?? ''}`, 'Content-Type': 'application/json' },
    body: corpo ? JSON.stringify(corpo) : undefined,
  });
  const json = await resposta.json().catch(() => ({}));
  return { status: resposta.status, ok: resposta.ok, json };
}

/** Boletos do Mercado Pago. Não aparece se a clínica não tiver o boleto configurado. */
export function BoletosPaciente({ pacienteId, aoPagar }: { pacienteId: string; aoPagar?: () => void }) {
  const [disponivel, setDisponivel] = useState(false);
  const [boletos, setBoletos] = useState<Boleto[]>([]);
  const [contato, setContato] = useState({ nome: '', telefone: '' });
  const [pagador, setPagador] = useState<Pagador>(VAZIO);
  const [valor, setValor] = useState('');
  const [parcelas, setParcelas] = useState(1);
  const [vencimento, setVencimento] = useState('');
  const [descricao, setDescricao] = useState('');
  const [aberto, setAberto] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState('');
  // Identifica este pedido: reenviar o mesmo formulário não duplica os boletos.
  const [grupoId, setGrupoId] = useState('');

  const carregar = useCallback(async () => {
    const r = await chamar(`/api/boletos?pacienteId=${pacienteId}`);
    if (r.status === 404 || r.status === 401 || r.status === 403) return;
    setDisponivel(true);
    if (!r.ok) {
      setAviso(r.json.erro ?? 'Não foi possível ler os boletos.');
      return;
    }
    setBoletos(r.json.boletos);
    setContato(r.json.contato ?? { nome: '', telefone: '' });
    setPagador({ ...VAZIO, ...r.json.pagador });
  }, [pacienteId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- o estado só muda depois da resposta da API
    carregar().catch(() => {});
  }, [carregar]);

  if (!disponivel) return null;

  const total = parseFloat(valor.replace(',', '.'));
  const previa = total > 0 && vencimento ? parcelar(total, parcelas, vencimento) : [];

  /** Abre a conversa do paciente com o boleto já escrito; quem envia é a pessoa. */
  function whatsapp(b: Boleto) {
    const mensagem = [
      `Olá ${contato.nome.split(' ')[0]}, segue o seu boleto${b.segunda_via > 0 ? ' (2ª via com multa e juros)' : ''}.`,
      `Parcela ${b.parcela}/${b.total_parcelas}: ${moeda(b.valor)}, vencimento ${dataBR(b.vencimento)}.`,
      `Boleto: ${b.link}`,
      b.linha_digitavel ? `Código de barras: ${b.linha_digitavel}` : '',
    ];
    return linkWhatsApp(contato.telefone, mensagem.filter(Boolean).join('\n'));
  }

  function abrir() {
    setGrupoId(crypto.randomUUID());
    setAviso('');
    setAberto(true);
  }

  async function gerar(e: React.FormEvent) {
    e.preventDefault();
    setOcupado(true);
    setAviso('');
    const r = await chamar('/api/boletos', { pacienteId, grupoId, valor: total, parcelas, vencimento, descricao, pagador });
    setOcupado(false);
    if (r.json.criados) {
      setAberto(false);
      setValor('');
      setParcelas(1);
    }
    await carregar();
    if (r.json.erro) setAviso(r.json.erro);
  }

  async function acao(id: string, nome: 'emitir' | 'conferir' | 'cancelar') {
    if (nome === 'cancelar' && !await confirmar('Cancelar este boleto?', { perigo: true })) return;
    setOcupado(true);
    setAviso('');
    const r = await chamar(`/api/boletos/${id}`, { acao: nome });
    await carregar();
    setOcupado(false);
    if (!r.ok) setAviso(r.json.erro ?? 'Não foi possível concluir.');
    else if (nome === 'conferir') aoPagar?.();
  }

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
      <div className="px-5 py-3 border-b bg-slate-50 flex items-center justify-between gap-3">
        <span className="font-bold text-sm text-slate-800">Boletos (Mercado Pago)</span>
        <button
          type="button"
          onClick={() => (aberto ? setAberto(false) : abrir())}
          className="bg-marca-600 hover:bg-marca-700 text-white px-3 py-1.5 rounded-lg text-xs font-bold"
        >
          {aberto ? 'Fechar' : 'Gerar boleto'}
        </button>
      </div>

      {aviso && <p role="alert" className="px-5 py-2 text-xs text-red-700 bg-red-50">{aviso}</p>}

      {aberto && (
        <form onSubmit={gerar} className="p-5 space-y-3 border-b border-slate-200">
          <div className="grid grid-cols-2 sm:grid-cols-6 gap-2">
            <label className="text-xs font-semibold text-slate-700 sm:col-span-1">
              Valor total (R$)
              <input required inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} className={CLASSE_CAMPO} />
            </label>
            <label className="text-xs font-semibold text-slate-700 sm:col-span-1">
              Parcelas
              <select value={parcelas} onChange={(e) => setParcelas(Number(e.target.value))} className={CLASSE_CAMPO}>
                {Array.from({ length: MAX_PARCELAS }, (_, i) => i + 1).map((n) => (
                  <option key={n} value={n}>{n === 1 ? 'À vista' : `${n}x`}</option>
                ))}
              </select>
            </label>
            <label className="text-xs font-semibold text-slate-700 sm:col-span-1">
              1º vencimento
              <input required type="date" min={hojeSaoPaulo()} value={vencimento} onChange={(e) => setVencimento(e.target.value)} className={CLASSE_CAMPO} />
            </label>
            <label className="text-xs font-semibold text-slate-700 col-span-2 sm:col-span-3">
              Descrição
              <input value={descricao} onChange={(e) => setDescricao(e.target.value)} placeholder="Tratamento odontológico" className={CLASSE_CAMPO} />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-6 gap-2">
            {CAMPOS.map(({ campo, rotulo, largura }) => (
              <label key={campo} className={`text-xs font-semibold text-slate-700 ${largura}`}>
                {rotulo}
                <input
                  required={campo !== 'numero'}
                  value={pagador[campo]}
                  onChange={(e) => setPagador((p) => ({ ...p, [campo]: e.target.value }))}
                  className={CLASSE_CAMPO}
                />
              </label>
            ))}
          </div>

          {previa.length > 1 && (
            <p className="text-xs text-slate-600">
              {previa.length} boletos, de {dataBR(previa[0].vencimento)} a {dataBR(previa[previa.length - 1].vencimento)}, a partir de{' '}
              {moeda(previa[previa.length - 1].valor)}. Cada um é emitido automaticamente até 29 dias antes do vencimento.
            </p>
          )}

          <p className="text-xs text-slate-600">
            Se não for pago, {CARENCIA_DIAS} dias após o vencimento o sistema troca o boleto por uma 2ª via com multa de 2% e
            juros de 1% ao mês (até {MAX_SEGUNDAS_VIAS} vezes). O boleto vai por e-mail ao pagador {DIAS_AVISO_EMAIL} dias antes do
            vencimento.
          </p>

          <button type="submit" disabled={ocupado} className="bg-marca-600 hover:bg-marca-700 text-white px-4 py-2 rounded-lg text-xs font-bold disabled:opacity-50">
            {ocupado ? 'Gerando...' : 'Confirmar e gerar'}
          </button>
        </form>
      )}

      {boletos.length === 0 ? (
        <p className="p-5 text-center text-xs text-slate-400">Nenhum boleto para este paciente.</p>
      ) : (
        <ul className="divide-y divide-slate-200">
          {boletos.map((b) => (
            <li key={b.id} className="px-5 py-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
              <span className="font-bold text-slate-800">{b.parcela}/{b.total_parcelas}</span>
              {b.segunda_via > 0 && <span className="px-2 py-0.5 rounded font-semibold bg-orange-100 text-orange-800">2ª via</span>}
              <span>vence {dataBR(b.vencimento)}</span>
              <span className="font-bold">{moeda(b.valor)}</span>
              <span className={`px-2 py-0.5 rounded font-semibold ${STATUS[b.status].cor}`}>{STATUS[b.status].rotulo}</span>
              {b.email_enviado_em && (
                <span className="text-slate-500">e-mail enviado em {new Date(b.email_enviado_em).toLocaleDateString('pt-BR')}</span>
              )}
              <span className="ml-auto flex flex-wrap items-center gap-3 font-semibold">
                {b.status === 'pendente' && b.link && (
                  <a href={b.link} target="_blank" rel="noreferrer" className="text-marca-600 hover:underline">Abrir boleto</a>
                )}
                {b.status === 'pendente' && b.link && whatsapp(b) && (
                  <a href={whatsapp(b)!} target="_blank" rel="noopener noreferrer" className="text-emerald-700 hover:underline">
                    Enviar pelo WhatsApp
                  </a>
                )}
                {b.status === 'pendente' && b.linha_digitavel && (
                  <button type="button" onClick={() => navigator.clipboard.writeText(b.linha_digitavel!)} className="text-marca-600 hover:underline">
                    Copiar código
                  </button>
                )}
                {b.status === 'pendente' && (
                  <button type="button" disabled={ocupado} onClick={() => acao(b.id, 'conferir')} className="text-marca-600 hover:underline">Conferir</button>
                )}
                {b.status === 'agendado' && (
                  <button type="button" disabled={ocupado} onClick={() => acao(b.id, 'emitir')} className="text-marca-600 hover:underline">Emitir agora</button>
                )}
                {(b.status === 'agendado' || b.status === 'pendente') && (
                  <button type="button" disabled={ocupado} onClick={() => acao(b.id, 'cancelar')} className="text-red-600 hover:underline">Cancelar</button>
                )}
              </span>
              {b.erro && <span className="w-full text-red-700">{b.erro}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
