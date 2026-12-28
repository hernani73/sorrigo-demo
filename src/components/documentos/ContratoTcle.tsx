'use client';

import { enderecoLinha, formatarCep } from '@/lib/cep';
import { useEffect, useMemo, useState } from 'react';
import { Printer, FileSignature } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { tratamentoDentista, useProfissionais, type Orcamento } from '@/lib/gestao';
import { useClinicaAtual } from '@/lib/useClinicaAtual';
import { useEnderecoClinica } from '@/lib/useEnderecoClinica';
import { AssinaturaPad } from '@/components/AssinaturaPad';
import { AssinarDocumento } from '@/components/AssinarDocumento';
import type { Paciente } from '@/types/database';
import {
  idadeEmAnos,
  montarContrato,
  montarTcle,
  planoDoOrcamento,
  textoPlano,
  type DadosProfissional,
} from '@/lib/documentos-contratuais';

type Tipo = 'CONTRATO' | 'TCLE';

const CHAVE_DADOS = 'sorrigo.dados_contrato';
const entrada = 'w-full border border-slate-300 rounded-lg px-3 py-1.5 text-sm';

/**
 * Contrato de prestação de serviços e Termo de Consentimento Livre e Esclarecido do paciente:
 * já saem preenchidos com os dados do cadastro, do dentista e do orçamento aprovado, e levam
 * assinatura do paciente (desenhada na tela) e do dentista.
 */
export function ContratoTcle({ paciente }: { paciente: Paciente }) {
  const clinica = useClinicaAtual();
  const endClinica = useEnderecoClinica();
  const { profissionais } = useProfissionais();
  const ativos = profissionais.filter((p) => p.ativo);
  const [dentistaId, setDentistaId] = useState('');
  const dentista = ativos.find((p) => p.id === dentistaId) ?? ativos.find((p) => p.padrao) ?? ativos[0];

  const [tipo, setTipo] = useState<Tipo>('CONTRATO');
  const [orcamentos, setOrcamentos] = useState<Orcamento[]>([]);
  const [orcId, setOrcId] = useState('');

  useEffect(() => {
    let ativo = true;
    supabase
      .from('orcamentos')
      .select('*')
      .eq('paciente_id', paciente.id)
      .eq('status', 'APROVADO')
      .order('criado_em', { ascending: false })
      .then(({ data }) => {
        if (!ativo) return;
        const lista = (data as Orcamento[]) ?? [];
        setOrcamentos(lista);
        if (lista[0]) setOrcId(lista[0].id);
      });
    return () => {
      ativo = false;
    };
  }, [paciente.id]);

  const orcamento = orcamentos.find((o) => o.id === orcId);

  // Os dados vêm do cadastro do profissional e do paciente; o que for digitado aqui vale só para este documento.
  const [edit, setEdit] = useState<Record<string, string>>({});
  const val = (chave: string, cadastro?: string | null) => edit[chave] ?? cadastro ?? '';
  const ed = (chave: string) => (e: { target: { value: string } }) => setEdit((x) => ({ ...x, [chave]: e.target.value }));

  // Área de atuação e foro não estão no cadastro: ficam guardados neste navegador.
  const [prof, setProf] = useState(() => {
    const vazio = { area: '', foro: '' };
    if (typeof window === 'undefined') return vazio;
    try {
      return { ...vazio, ...JSON.parse(localStorage.getItem(CHAVE_DADOS) ?? '{}') };
    } catch {
      return vazio;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(CHAVE_DADOS, JSON.stringify(prof));
    } catch {
      /* armazenamento indisponível: segue sem guardar */
    }
  }, [prof]);
  const [prazo, setPrazo] = useState('');
  const [cobrarFalta, setCobrarFalta] = useState(true);
  const [condicoes, setCondicoes] = useState('');
  const [cuidados, setCuidados] = useState('');
  const [riscos, setRiscos] = useState('');
  const [anestNome, setAnestNome] = useState('');
  const [anestCrm, setAnestCrm] = useState('');
  const [uso, setUso] = useState<'sim' | 'nao' | ''>('');
  const [assPaciente, setAssPaciente] = useState<string | null>(null);
  const [assDentista, setAssDentista] = useState<string | null>(() =>
    typeof window === 'undefined' ? null : localStorage.getItem('sorrigo.assinatura_dentista')
  );
  const [testemunha1, setT1] = useState('');
  const [testemunha2, setT2] = useState('');

  const hoje = useMemo(() => new Date(), []);
  const idade = idadeEmAnos(paciente.data_nascimento, hoje);
  const menor = idade !== null && idade < 18;
  const respNome = val('respNome', paciente.responsavel_nome);
  const respRg = val('respRg', paciente.responsavel_rg);
  const respCpf = val('respCpf', paciente.responsavel_cpf);
  // Responsável legal só entra quando o paciente tem menos de 18 anos.
  const comResponsavel = menor;

  const profissional: DadosProfissional = {
    nome: dentista ? `${tratamentoDentista(dentista.sexo)} ${dentista.nome_completo || dentista.nome}` : '',
    cro: dentista?.cro ? `CRO ${dentista.cro}` : '',
    rg: val('pRg', dentista?.rg),
    cpf: dentista?.cpf ?? '',
    // Consultório do profissional; se não houver, o endereço da clínica.
    endereco: val('pEndereco', dentista?.endereco ? enderecoLinha(dentista) : endClinica ? enderecoLinha(endClinica) : ''),
    cidade: val('pCidade', dentista?.cidade || endClinica?.cidade),
    uf: val('pUf', dentista?.uf || endClinica?.uf),
    cep: val('pCep', dentista?.cep || (endClinica?.cep ? formatarCep(endClinica.cep) : '')),
  };
  const pacienteDoc = {
    nome: paciente.nome,
    cpf: paciente.cpf ?? '',
    rg: val('rg', paciente.rg),
    endereco: enderecoLinha(paciente),
    cidade: paciente.cidade ?? '',
    uf: paciente.uf ?? '',
    cep: paciente.cep ? formatarCep(paciente.cep) : '',
    responsavel: comResponsavel ? { nome: respNome, rg: respRg, cpf: respCpf } : null,
  };
  const plano = planoDoOrcamento({
    itens: orcamento?.itens,
    total: orcamento?.total,
    entrada: orcamento?.entrada,
    parcelas: orcamento?.parcelas,
    forma_pagamento: orcamento?.forma_pagamento,
  });

  const doc =
    tipo === 'CONTRATO'
      ? montarContrato({ profissional, paciente: pacienteDoc, area: prof.area, prazo, plano, foro: prof.foro, cobrarFaltaSemAviso: cobrarFalta, data: hoje })
      : montarTcle({
          profissional,
          paciente: pacienteDoc,
          prazo,
          plano,
          condicoes,
          cuidados,
          riscos,
          anestesista: anestNome.trim() || anestCrm.trim() ? { nome: anestNome, crm: anestCrm } : null,
          usoProntuario: uso,
          data: hoje,
        });

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <div className="lg:col-span-5 bg-white p-5 rounded-xl border border-slate-200 space-y-4 h-fit">
        <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-lg">
          {(['CONTRATO', 'TCLE'] as Tipo[]).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTipo(t)}
              className={`flex items-center justify-center gap-1.5 py-2 text-xs font-bold rounded-md transition ${
                tipo === t ? 'bg-marca-600 text-white shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FileSignature size={19} /> {t === 'CONTRATO' ? 'CONTRATO' : 'TERMO (TCLE)'}
            </button>
          ))}
        </div>
        <p className="text-xs text-slate-500">
          Modelo baseado nas minutas de referência do CROSP. Revise o texto com seu advogado ou com o CRO antes de usar.
        </p>

        <div className="space-y-2 pt-2 border-t border-slate-100">
          <span className="text-xs font-bold uppercase text-slate-400">Dentista (contratado)</span>
          <select value={dentista?.id ?? ''} onChange={(e) => setDentistaId(e.target.value)} className={entrada}>
            {ativos.map((p) => (
              <option key={p.id} value={p.id}>{p.nome_completo || p.nome}</option>
            ))}
          </select>
          <div className="grid grid-cols-2 gap-2">
            <input className={entrada} placeholder="RG do dentista" value={profissional.rg} onChange={ed('pRg')} />
            <input className={entrada} placeholder="CEP do consultório" value={profissional.cep} onChange={ed('pCep')} />
          </div>
          <input className={entrada} placeholder={`Endereço do consultório${clinica?.nome ? ` (${clinica.nome})` : ''}`} value={profissional.endereco} onChange={ed('pEndereco')} />
          <div className="grid grid-cols-3 gap-2">
            <input className={`${entrada} col-span-2`} placeholder="Cidade" value={profissional.cidade} onChange={ed('pCidade')} />
            <input className={entrada} placeholder="UF" maxLength={2} value={profissional.uf} onChange={ed('pUf')} />
          </div>
        </div>

        <div className="space-y-2 pt-2 border-t border-slate-100">
          <span className="text-xs font-bold uppercase text-slate-400">Paciente</span>
          <input className={entrada} placeholder="RG do paciente" value={val('rg', paciente.rg)} onChange={ed('rg')} />
          {menor && (
            <>
              <p className="text-xs text-amber-700">Paciente menor de 18 anos: o responsável legal assina.</p>
              <input className={entrada} placeholder="Responsável legal (nome)" value={respNome} onChange={ed('respNome')} />
            </>
          )}
          {comResponsavel && (
            <div className="grid grid-cols-2 gap-2">
              <input className={entrada} placeholder="RG do responsável" value={respRg} onChange={ed('respRg')} />
              <input className={entrada} placeholder="CPF do responsável" value={respCpf} onChange={ed('respCpf')} />
            </div>
          )}
        </div>

        <div className="space-y-2 pt-2 border-t border-slate-100">
          <span className="text-xs font-bold uppercase text-slate-400">Plano e pagamento</span>
          {orcamentos.length > 0 ? (
            <select value={orcId} onChange={(e) => setOrcId(e.target.value)} className={entrada}>
              {orcamentos.map((o) => (
                <option key={o.id} value={o.id}>Orçamento nº {o.numero} aprovado</option>
              ))}
            </select>
          ) : (
            <p className="text-xs text-slate-500">Sem orçamento aprovado: valores e plano ficam em branco para preencher à mão.</p>
          )}
          <input className={entrada} placeholder="Prazo estimado (ex.: 6 meses)" value={prazo} onChange={(e) => setPrazo(e.target.value)} />
          {tipo === 'CONTRATO' ? (
            <>
              <input className={entrada} placeholder="Área de atuação (ex.: Implantodontia)" value={prof.area} onChange={(e) => setProf({ ...prof, area: e.target.value })} />
              <input className={entrada} placeholder="Foro (comarca) — padrão: cidade do dentista" value={prof.foro} onChange={(e) => setProf({ ...prof, foro: e.target.value })} />
              <label className="flex items-center gap-2 text-xs text-slate-700">
                <input type="checkbox" checked={cobrarFalta} onChange={(e) => setCobrarFalta(e.target.checked)} />
                Cobrar uma consulta se faltar sem avisar 24 h antes
              </label>
            </>
          ) : (
            <>
              <textarea rows={2} className={entrada} placeholder="Condições atuais de saúde bucal/geral do paciente" value={condicoes} onChange={(e) => setCondicoes(e.target.value)} />
              <textarea rows={2} className={entrada} placeholder="Cuidados que o paciente deve ter" value={cuidados} onChange={(e) => setCuidados(e.target.value)} />
              <textarea rows={2} className={entrada} placeholder="Riscos do tratamento escolhido" value={riscos} onChange={(e) => setRiscos(e.target.value)} />
              <div className="grid grid-cols-2 gap-2">
                <input className={entrada} placeholder="Anestesista (se houver)" value={anestNome} onChange={(e) => setAnestNome(e.target.value)} />
                <input className={entrada} placeholder="CRM" value={anestCrm} onChange={(e) => setAnestCrm(e.target.value)} />
              </div>
              <select className={entrada} value={uso} onChange={(e) => setUso(e.target.value as 'sim' | 'nao' | '')}>
                <option value="">Uso do prontuário em publicações/ensino: não respondido</option>
                <option value="sim">Paciente autoriza</option>
                <option value="nao">Paciente não autoriza</option>
              </select>
            </>
          )}
        </div>

        <div className="space-y-1.5 pt-2 border-t border-slate-100">
          <span className="text-xs font-bold uppercase text-slate-400">Assinatura do paciente / responsável</span>
          {assPaciente ? (
            <div className="flex items-center gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={assPaciente} alt="Assinatura do paciente" className="h-12 border border-slate-200 rounded bg-white" />
              <button type="button" onClick={() => setAssPaciente(null)} className="text-xs text-marca-600 hover:underline">Refazer</button>
            </div>
          ) : (
            <AssinaturaPad onChange={setAssPaciente} altura={120} rotuloSalvar="Confirmar assinatura" />
          )}
          {tipo === 'CONTRATO' && (
            <div className="grid grid-cols-2 gap-2 pt-1">
              <input className={entrada} placeholder="Testemunha 1 (nome)" value={testemunha1} onChange={(e) => setT1(e.target.value)} />
              <input className={entrada} placeholder="Testemunha 2 (nome)" value={testemunha2} onChange={(e) => setT2(e.target.value)} />
            </div>
          )}
          <p className="text-xs text-slate-500">
            A assinatura do dentista é a salva em “Receituário” neste navegador{assDentista ? '' : ' (ainda não salva — assine lá uma vez)'}.
          </p>
        </div>

        <AssinarDocumento titulo={doc.titulo} cabecalho={`${profissional.nome} - ${profissional.cro}`} texto={textoPlano(doc)} />

        <button
          type="button"
          onClick={() => {
            setAssDentista(localStorage.getItem('sorrigo.assinatura_dentista'));
            setTimeout(() => window.print(), 0);
          }}
          className="w-full flex items-center justify-center gap-2 bg-slate-900 hover:bg-slate-800 text-white py-3 rounded-lg text-sm font-semibold shadow-sm transition"
        >
          <Printer size={22} /> Imprimir / Salvar PDF
        </button>
      </div>

      <div className="lg:col-span-7">
        <div id="area-impressao-contrato" className="bg-white border border-slate-300 rounded-xl shadow-sm p-10 text-slate-900 text-sm leading-relaxed text-justify">
          <div className="text-center border-b-2 border-slate-800 pb-3 mb-5">
            <h2 className="text-lg font-bold uppercase tracking-wide">{clinica?.nome || 'Clínica Odontológica'}</h2>
          </div>
          <h3 className="text-center text-base font-bold uppercase tracking-wider mb-5">{doc.titulo}</h3>
          <p className="mb-4">{doc.abertura}</p>
          {doc.secoes.map((s, i) => (
            <div key={i} className="mb-3">
              {s.titulo && <h4 className="font-bold uppercase text-xs tracking-wide mb-1">{s.titulo}</h4>}
              {s.itens.map((t, j) => (
                <p key={j} className="mb-1.5">{t}</p>
              ))}
            </div>
          ))}
          {doc.anexos.map((a) => (
            <div key={a.titulo} className="mb-3 nao-quebrar">
              <h4 className="font-bold text-xs uppercase tracking-wide mb-1">{a.titulo}</h4>
              <ul className="list-disc pl-5">
                {a.linhas.map((l, i) => (
                  <li key={i}>{l}</li>
                ))}
              </ul>
            </div>
          ))}
          <p className="mt-5 mb-8">{doc.fecho}</p>

          <div className="grid grid-cols-2 gap-8 text-center nao-quebrar">
            <div>
              <div className="h-14 flex items-end justify-center">
                {assPaciente && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={assPaciente} alt="" className="h-14 object-contain" />
                )}
              </div>
              <div className="border-t border-slate-800 pt-1 text-xs">
                <div className="font-bold">{comResponsavel ? respNome || '________________' : paciente.nome}</div>
                {doc.rotuloPaciente}
              </div>
            </div>
            <div>
              <div className="h-14 flex items-end justify-center">
                {assDentista && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={assDentista} alt="" className="h-14 object-contain" />
                )}
              </div>
              <div className="border-t border-slate-800 pt-1 text-xs">
                <div className="font-bold">{profissional.nome || 'Cirurgião(ã)-dentista'}</div>
                {profissional.cro}
              </div>
            </div>
          </div>
          {doc.testemunhas && (
            <div className="grid grid-cols-2 gap-8 text-center mt-10 nao-quebrar">
              {[testemunha1, testemunha2].map((t, i) => (
                <div key={i} className="border-t border-slate-800 pt-1 text-xs">
                  <div className="font-bold">{t || '________________'}</div>
                  Testemunha {i + 1}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
