'use client';

import { ExternalLink } from 'lucide-react';
import type { GrupoAtalhos, Servico } from '@/lib/ferramentas';

export interface Sistema {
  banco: { ok: boolean; ms: number };
  servicos: Servico[];
  publicacao: { ambiente: string; regiao: string | null; commit: string | null; mensagem: string | null };
  atalhos: GrupoAtalhos[];
}

const cartao = 'rounded-xl border border-slate-200 bg-white p-3';

function Situacao({ ok, sim, nao }: { ok: boolean; sim: string; nao: string }) {
  return (
    <span className={`shrink-0 text-xs font-semibold px-2 py-0.5 rounded-full ${ok ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>
      {ok ? sim : nao}
    </span>
  );
}

export function AbaSistema({ s }: { s: Sistema }) {
  const p = s.publicacao;
  return (
    <div className="space-y-3">
      <section className="grid sm:grid-cols-2 gap-2">
        <div className={cartao}>
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-semibold text-slate-800">Banco de dados agora</p>
            <Situacao ok={s.banco.ok} sim="Respondendo" nao="Sem resposta" />
          </div>
          <p className="text-xs text-slate-500 mt-1">Consulta de teste em {s.banco.ms} ms</p>
        </div>
        <div className={cartao}>
          <p className="text-sm font-semibold text-slate-800">
            Versão no ar {p.commit && <code className="text-xs text-slate-500">{p.commit}</code>}
          </p>
          <p className="text-xs text-slate-500 mt-1 break-words">
            {p.mensagem ?? 'sem informação da publicação'} · {p.ambiente}
            {p.regiao ? ` · ${p.regiao}` : ''}
          </p>
        </div>
      </section>

      <ul className={`${cartao} divide-y divide-slate-100 !p-0`}>
        {s.servicos.map((v) => (
          <li key={v.nome} className="p-3 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm text-slate-800">{v.nome}</p>
              <p className="text-xs text-slate-400 break-words">
                {v.configurado ? v.para : `falta: ${v.faltando.join(', ')}`}
              </p>
            </div>
            <Situacao ok={v.configurado} sim="Configurado" nao="Falta configurar" />
          </li>
        ))}
      </ul>
      <p className="text-xs text-slate-400">
        &quot;Configurado&quot; quer dizer que a chave existe no servidor, não que o serviço foi testado.
      </p>
    </div>
  );
}

export function AbaFerramentas({ s }: { s: Sistema }) {
  return (
    <div className="grid sm:grid-cols-2 gap-3">
      {s.atalhos.map((g) => (
        <section key={g.titulo} className={cartao}>
          <h2 className="text-sm font-bold text-slate-800">{g.titulo}</h2>
          {g.nota && <p className="text-xs text-slate-400">{g.nota}</p>}
          <div className="grid grid-cols-2 gap-2 mt-2">
            {g.atalhos.map((a) => (
              <a
                key={a.rotulo}
                href={a.url}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-between gap-1 rounded-lg border border-slate-200 px-2.5 py-2 text-xs font-semibold text-marca-700 hover:bg-slate-50"
              >
                {a.rotulo} <ExternalLink size={12} className="shrink-0" />
              </a>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
