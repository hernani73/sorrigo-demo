'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { TIPOS_PROTESE } from '@/lib/protese';
import type { TrabalhoNoQuadro } from '@/lib/protese-dados';
import { avisar, confirmar } from '@/lib/avisos';
import { Modal } from '@/components/ui/Modal';

const campo = 'mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium';

/** Cadastro e edição de um trabalho. Sem `trabalho`, é um novo (pede o paciente). */
export function ModalTrabalho({
  trabalho,
  laboratorios,
  aoFechar,
  aoSalvar,
}: {
  trabalho: TrabalhoNoQuadro | null;
  /** Laboratórios já usados, para autocompletar. */
  laboratorios: string[];
  aoFechar: () => void;
  aoSalvar: () => void;
}) {
  const [paciente, setPaciente] = useState<{ id: string; nome: string } | null>(
    trabalho ? { id: trabalho.paciente_id, nome: trabalho.paciente.nome } : null
  );
  const [busca, setBusca] = useState('');
  const [sugestoes, setSugestoes] = useState<{ id: string; nome: string }[]>([]);
  const [form, setForm] = useState({
    tipo: trabalho?.tipo ?? TIPOS_PROTESE[0],
    dentes: trabalho?.dentes ?? '',
    cor: trabalho?.cor ?? '',
    laboratorio: trabalho?.laboratorio ?? '',
    previsto_para: trabalho?.previsto_para ?? '',
    custo: trabalho?.custo != null ? String(trabalho.custo) : '',
    observacoes: trabalho?.observacoes ?? '',
  });
  const [salvando, setSalvando] = useState(false);
  const termo = busca.trim();

  useEffect(() => {
    if (termo.length < 2) return;
    let ativo = true;
    const timer = setTimeout(async () => {
      const { data } = await supabase
        .from('pacientes')
        .select('id, nome')
        .is('arquivado_em', null)
        .ilike('nome', `%${termo}%`)
        .order('nome')
        .limit(8);
      if (ativo) setSugestoes(data ?? []);
    }, 250);
    return () => {
      ativo = false;
      clearTimeout(timer);
    };
  }, [termo]);

  const alterar = (nome: keyof typeof form) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [nome]: e.target.value }));

  async function salvar(e: FormEvent) {
    e.preventDefault();
    if (!paciente) return;
    setSalvando(true);
    const dados = {
      paciente_id: paciente.id,
      tipo: form.tipo,
      dentes: form.dentes.trim() || null,
      cor: form.cor.trim() || null,
      laboratorio: form.laboratorio.trim() || null,
      previsto_para: form.previsto_para || null,
      custo: form.custo ? Number(form.custo) : null,
      observacoes: form.observacoes.trim() || null,
    };
    const { error } = trabalho
      ? await supabase.from('trabalhos_protese').update(dados).eq('id', trabalho.id)
      : await supabase.from('trabalhos_protese').insert(dados);
    setSalvando(false);
    if (error) {
      avisar.erro('Não foi possível salvar o trabalho: ' + error.message);
      return;
    }
    aoSalvar();
  }

  async function cancelarTrabalho() {
    if (!trabalho || !await confirmar('Cancelar este trabalho? Ele sai do quadro.', { perigo: true })) return;
    const { error } = await supabase.from('trabalhos_protese').update({ status: 'CANCELADO' }).eq('id', trabalho.id);
    if (error) {
      avisar.erro('Não foi possível cancelar: ' + error.message);
      return;
    }
    aoSalvar();
  }

  return (
    <Modal onFechar={aoFechar} rotulo="Trabalho de prótese" className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/50 p-4">
      <form
        onSubmit={salvar}
        className="mx-auto max-w-lg rounded-xl bg-white p-4 shadow-xl space-y-3 text-xs font-bold text-slate-700"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-sm text-slate-800">{trabalho ? 'Editar trabalho' : 'Novo trabalho de prótese'}</h3>
          <button type="button" onClick={aoFechar} title="Fechar" className="p-1 text-slate-400 hover:text-slate-700">
            <X size={20} />
          </button>
        </div>

        {paciente ? (
          <div className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2">
            <span>{paciente.nome}</span>
            {!trabalho && (
              <button type="button" onClick={() => setPaciente(null)} className="text-marca-600 hover:underline">
                Trocar
              </button>
            )}
          </div>
        ) : (
          <div>
            <label className="block">
              Paciente
              <input
                autoFocus
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Digite o nome"
                className={campo}
              />
            </label>
            {termo.length >= 2 &&
              sugestoes.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setPaciente(p)}
                  className="block w-full rounded px-3 py-1.5 text-left font-medium hover:bg-marca-50"
                >
                  {p.nome}
                </button>
              ))}
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <label>
            Trabalho
            <select value={form.tipo} onChange={alterar('tipo')} className={campo}>
              {!TIPOS_PROTESE.includes(form.tipo) && <option>{form.tipo}</option>}
              {TIPOS_PROTESE.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </label>
          <label>
            Laboratório
            <input value={form.laboratorio} onChange={alterar('laboratorio')} list="laboratorios" className={campo} />
            <datalist id="laboratorios">
              {laboratorios.map((l) => (
                <option key={l} value={l} />
              ))}
            </datalist>
          </label>
          <label>
            Dentes
            <input value={form.dentes} onChange={alterar('dentes')} placeholder="Ex.: 11, 21" className={campo} />
          </label>
          <label>
            Cor
            <input value={form.cor} onChange={alterar('cor')} placeholder="Ex.: A2" className={campo} />
          </label>
          <label>
            Entrega prevista
            <input type="date" value={form.previsto_para} onChange={alterar('previsto_para')} className={campo} />
          </label>
          <label>
            Custo (R$)
            <input type="number" min="0" step="0.01" value={form.custo} onChange={alterar('custo')} className={campo} />
          </label>
        </div>

        <label className="block">
          Orientações para o laboratório
          <textarea rows={3} value={form.observacoes} onChange={alterar('observacoes')} className={campo} />
        </label>

        <div className="flex items-center justify-between gap-2">
          {trabalho ? (
            <button type="button" onClick={cancelarTrabalho} className="text-rose-600 hover:underline">
              Cancelar trabalho
            </button>
          ) : (
            <span />
          )}
          <button
            type="submit"
            disabled={!paciente || salvando}
            className="rounded-lg bg-marca-600 hover:bg-marca-700 px-4 py-2 text-white disabled:opacity-50"
          >
            {salvando ? 'Salvando...' : 'Salvar'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
