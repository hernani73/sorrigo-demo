'use client';

// Cadastros → Pausas e fechamentos: almoço, reuniões, férias, doença, viagens, feriados.
// Feito para quem não entende de computador: motivos prontos que já preenchem o resto,
// frases simples na lista e um botão direto para o almoço.
import { useState } from 'react';
import { CalendarOff, Coffee, Pencil, Plus, Trash2, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { avisar, confirmar } from '@/lib/avisos';
import { formatarDataISO } from '@/lib/agenda';
import { usePausasAgenda, useProfissionais } from '@/lib/gestao';
import { Modal as Janela } from '@/components/ui/Modal';
import {
  DIAS_CURTOS,
  MOTIVOS,
  descreverQuando,
  formParaLinha,
  formVazio,
  pausaParaForm,
  pausaPassada,
  type FormPausa,
  type Pausa,
} from '@/lib/pausasAgenda';

const caixa = 'w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-marca-500';
const rotulo = 'block text-sm font-bold text-slate-800 mb-1.5';
const escolha = (ativo: boolean) =>
  `px-3 py-2 rounded-lg border text-sm font-bold transition ${
    ativo ? 'bg-marca-600 border-marca-600 text-white' : 'bg-white border-slate-300 text-slate-700 hover:border-marca-400'
  }`;

export function PausasAgenda() {
  const { pausas, erro, recarregar } = usePausasAgenda();
  const { profissionais } = useProfissionais();
  const ativos = profissionais.filter((p) => p.ativo);
  const nomePorId = new Map(profissionais.map((p) => [p.id, p.nome]));
  const hoje = formatarDataISO(new Date());
  const [editando, setEditando] = useState<{ id: string | null; form: FormPausa } | null>(null);
  const [verPassadas, setVerPassadas] = useState(false);

  if (erro) {
    return (
      <div className="bg-amber-50 border border-amber-200 text-amber-800 text-sm rounded-lg p-3">
        As pausas da agenda passam a existir depois da atualização do banco (migração 20261215).
      </div>
    );
  }

  const atuais = pausas.filter((p) => !pausaPassada(p, hoje));
  const passadas = pausas.filter((p) => pausaPassada(p, hoje));
  const temAlmoco = pausas.some((p) => p.tipo === 'semanal' && /almo/i.test(p.motivo));
  const ordenadas = [...atuais].sort((a, b) =>
    a.tipo === b.tipo ? (a.data_inicio ?? a.inicio ?? '').localeCompare(b.data_inicio ?? b.inicio ?? '') : a.tipo === 'semanal' ? -1 : 1
  );

  async function excluir(p: Pausa) {
    if (!(await confirmar(`Excluir "${p.motivo}"? A agenda volta a ficar aberta nesse horário.`, { perigo: true }))) return;
    const { error } = await supabase.from('agenda_pausas').delete().eq('id', p.id);
    if (error) avisar.erro('Não foi possível excluir: ' + error.message);
    else {
      avisar.sucesso('Excluído.');
      recarregar();
    }
  }

  const quem = (p: Pausa) => (p.profissional_id ? `Só ${nomePorId.get(p.profissional_id) ?? 'dentista removido'}` : 'Clínica toda');

  const Cartao = ({ p }: { p: Pausa }) => (
    <li className="flex items-start gap-3 bg-white border border-slate-200 rounded-xl p-3">
      <span className="mt-0.5 text-slate-500">{p.tipo === 'semanal' ? <Coffee size={20} /> : <CalendarOff size={20} />}</span>
      <div className="flex-1 min-w-0">
        <p className="font-bold text-slate-800">
          {p.motivo} <span className="ml-1 text-xs font-bold text-marca-700 bg-marca-50 rounded px-1.5 py-0.5">{quem(p)}</span>
        </p>
        <p className="text-sm text-slate-600">{descreverQuando(p)}</p>
        {p.observacao && <p className="text-xs text-slate-500 mt-0.5">{p.observacao}</p>}
      </div>
      <button type="button" title="Alterar" className="p-2 text-slate-500 hover:text-marca-700" onClick={() => setEditando({ id: p.id, form: pausaParaForm(p, hoje) })}>
        <Pencil size={18} />
      </button>
      <button type="button" title="Excluir" className="p-2 text-slate-400 hover:text-red-600" onClick={() => excluir(p)}>
        <Trash2 size={18} />
      </button>
    </li>
  );

  return (
    <div className="space-y-4 max-w-2xl">
      <div>
        <h2 className="font-bold text-slate-800 text-lg">Pausas e fechamentos da agenda</h2>
        <p className="text-sm text-slate-600">
          Almoço, reuniões, férias, doença, viagens e feriados. Esses horários aparecem riscados na agenda, o SorriGo avisa se
          alguém tentar marcar neles, e o robô de atendimento não oferece esses horários aos pacientes.
        </p>
      </div>

      {!temAlmoco && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex flex-wrap items-center gap-3">
          <Coffee className="text-emerald-700" size={22} />
          <p className="flex-1 text-sm text-emerald-900">Ainda não há horário de almoço na agenda.</p>
          <button type="button" className="bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold px-4 py-2 rounded-lg"
            onClick={() => setEditando({ id: null, form: formVazio(hoje) })}>
            Colocar horário de almoço
          </button>
        </div>
      )}

      <button
        type="button"
        onClick={() => setEditando({ id: null, form: { ...formVazio(hoje), motivo: 'Férias', tipo: 'datas', diaTodo: true } })}
        className="inline-flex items-center gap-2 bg-marca-600 hover:bg-marca-700 text-white text-sm font-bold px-4 py-2.5 rounded-lg"
      >
        <Plus size={20} /> Nova pausa ou fechamento
      </button>

      {ordenadas.length === 0 ? (
        <p className="text-sm text-slate-500">Nenhuma pausa cadastrada. A agenda está aberta em todos os horários.</p>
      ) : (
        <ul className="space-y-2">{ordenadas.map((p) => <Cartao key={p.id} p={p} />)}</ul>
      )}

      {passadas.length > 0 && (
        <div>
          <button type="button" className="text-sm text-slate-500 underline" onClick={() => setVerPassadas((v) => !v)}>
            {verPassadas ? 'Esconder' : 'Ver'} os que já terminaram ({passadas.length})
          </button>
          {verPassadas && <ul className="space-y-2 mt-2 opacity-70">{passadas.map((p) => <Cartao key={p.id} p={p} />)}</ul>}
        </div>
      )}

      {editando && (
        <FormularioPausa
          id={editando.id}
          inicial={editando.form}
          dentistas={ativos.map((p) => ({ id: p.id, nome: p.nome }))}
          onFechar={() => setEditando(null)}
          onSalvo={() => {
            setEditando(null);
            recarregar();
          }}
        />
      )}
    </div>
  );
}

function FormularioPausa({
  id,
  inicial,
  dentistas,
  onFechar,
  onSalvo,
}: {
  id: string | null;
  inicial: FormPausa;
  dentistas: { id: string; nome: string }[];
  onFechar: () => void;
  onSalvo: () => void;
}) {
  const [f, setF] = useState<FormPausa>(inicial);
  const [salvando, setSalvando] = useState(false);
  const pronto = MOTIVOS.some((m) => m.motivo === f.motivo);
  const [outro, setOutro] = useState(!pronto);
  const mudar = (parte: Partial<FormPausa>) => setF((x) => ({ ...x, ...parte }));

  function escolherMotivo(m: (typeof MOTIVOS)[number]) {
    setOutro(false);
    // O motivo pronto já ajusta o resto, sem apagar o que a pessoa escolheu antes.
    mudar({
      motivo: m.motivo,
      tipo: m.tipo,
      diaTodo: m.diaTodo,
      ...(m.motivo === 'Almoço' ? { inicio: '12:00', fim: '14:00', dias_semana: [1, 2, 3, 4, 5] } : {}),
    });
  }

  async function salvar() {
    const r = formParaLinha(f);
    if ('erro' in r) {
      avisar.erro(r.erro);
      return;
    }
    setSalvando(true);
    const { error } = id
      ? await supabase.from('agenda_pausas').update(r.linha).eq('id', id)
      : await supabase.from('agenda_pausas').insert(r.linha);
    setSalvando(false);
    if (error) {
      avisar.erro('Não foi possível salvar: ' + error.message);
      return;
    }
    avisar.sucesso('Salvo. A agenda já mostra este horário.');
    onSalvo();
  }

  const titulo = id ? 'Alterar pausa ou fechamento' : 'Nova pausa ou fechamento';
  return (
    <Janela onFechar={onFechar} rotulo={titulo} className="fixed inset-0 bg-black/40 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl shadow-xl max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between px-5 py-3.5 border-b">
          <h2 className="font-bold text-slate-800">{titulo}</h2>
          <button type="button" onClick={onFechar} className="p-1 text-slate-500" aria-label="Fechar">
            <X size={20} />
          </button>
        </div>

        <div className="p-5 space-y-5">
          <div>
            <span className={rotulo}>1. O que é?</span>
            <div className="flex flex-wrap gap-2">
              {MOTIVOS.map((m) => (
                <button key={m.motivo} type="button" className={escolha(!outro && f.motivo === m.motivo)} onClick={() => escolherMotivo(m)}>
                  {m.motivo}
                </button>
              ))}
              <button type="button" className={escolha(outro)} onClick={() => { setOutro(true); mudar({ motivo: '' }); }}>
                Outro
              </button>
            </div>
            {outro && (
              <input className={`${caixa} mt-2`} autoFocus maxLength={80} value={f.motivo} placeholder="Escreva o motivo"
                onChange={(e) => mudar({ motivo: e.target.value })} aria-label="Motivo" />
            )}
          </div>

          <div>
            <label className={rotulo} htmlFor="pausa-quem">2. Para quem?</label>
            <select id="pausa-quem" className={caixa} value={f.profissional_id} onChange={(e) => mudar({ profissional_id: e.target.value })}>
              <option value="">A clínica toda (todos os dentistas)</option>
              {dentistas.map((d) => (
                <option key={d.id} value={d.id}>Só a agenda de {d.nome}</option>
              ))}
            </select>
          </div>

          <div>
            <span className={rotulo}>3. Quando?</span>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" className={escolha(f.tipo === 'semanal')} onClick={() => mudar({ tipo: 'semanal' })}>Toda semana</button>
              <button type="button" className={escolha(f.tipo === 'datas')} onClick={() => mudar({ tipo: 'datas' })}>Em datas certas</button>
            </div>

            {f.tipo === 'semanal' ? (
              <div className="mt-3 space-y-1.5">
                <p className="text-sm text-slate-600">Nos dias:</p>
                <div className="flex flex-wrap gap-1.5">
                  {DIAS_CURTOS.map((nome, d) => {
                    const marcado = f.dias_semana.includes(d);
                    return (
                      <button key={nome} type="button" aria-pressed={marcado} className={escolha(marcado)}
                        onClick={() => mudar({ dias_semana: marcado ? f.dias_semana.filter((x) => x !== d) : [...f.dias_semana, d] })}>
                        {nome}
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="mt-3 grid grid-cols-2 gap-3">
                <label className="text-sm text-slate-600">
                  Do dia
                  <input type="date" className={caixa} value={f.data_inicio}
                    onChange={(e) => mudar({ data_inicio: e.target.value, data_fim: f.data_fim < e.target.value ? e.target.value : f.data_fim })} />
                </label>
                <label className="text-sm text-slate-600">
                  Até o dia
                  <input type="date" className={caixa} value={f.data_fim} min={f.data_inicio} onChange={(e) => mudar({ data_fim: e.target.value })} />
                </label>
                <label className="col-span-2 inline-flex items-center gap-2 text-sm font-bold text-slate-700">
                  <input type="checkbox" className="w-5 h-5" checked={f.diaTodo} onChange={(e) => mudar({ diaTodo: e.target.checked })} />
                  O dia todo (agenda fechada)
                </label>
              </div>
            )}

            {!(f.tipo === 'datas' && f.diaTodo) && (
              <div className="mt-3 grid grid-cols-2 gap-3">
                <label className="text-sm text-slate-600">
                  Das
                  <input type="time" step={900} className={caixa} value={f.inicio} onChange={(e) => mudar({ inicio: e.target.value })} />
                </label>
                <label className="text-sm text-slate-600">
                  Até as
                  <input type="time" step={900} className={caixa} value={f.fim} onChange={(e) => mudar({ fim: e.target.value })} />
                </label>
              </div>
            )}
          </div>

          <div>
            <label className={rotulo} htmlFor="pausa-obs">Observação (se quiser)</label>
            <input id="pausa-obs" className={caixa} maxLength={200} value={f.observacao} placeholder="Ex.: Congresso em São Paulo"
              onChange={(e) => mudar({ observacao: e.target.value })} />
          </div>
        </div>

        <div className="flex justify-end gap-2 px-5 py-3.5 border-t bg-slate-50 rounded-b-2xl">
          <button type="button" onClick={onFechar} className="px-4 py-2 text-sm font-bold text-slate-600">Cancelar</button>
          <button type="button" disabled={salvando} onClick={salvar}
            className="bg-marca-600 hover:bg-marca-700 text-white text-sm font-bold px-5 py-2 rounded-lg disabled:opacity-50">
            {salvando ? 'Salvando...' : 'Salvar'}
          </button>
        </div>
      </div>
    </Janela>
  );
}
