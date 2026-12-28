'use client';

import { useState } from 'react';
import { tratamentoDentista, useProfissionais } from '@/lib/gestao';
import { useClinicaAtual } from '@/lib/useClinicaAtual';
import { Paciente } from '@/types/database';
import { formatarCPF } from '@/lib/cpf';
import { PrescricaoMemed } from '@/components/documentos/PrescricaoMemed';
import { AssinarDocumento } from '@/components/AssinarDocumento';
import { AssinaturaPad } from '@/components/AssinaturaPad';
import { CATEGORIAS_PRESCRICAO, MODELOS_PRESCRICAO } from '@/lib/modelos-prescricao';
import { Printer, FileCheck2, Pill, Sparkles } from 'lucide-react';

interface GeradorDocumentosProps {
  paciente: Paciente;
}

export function GeradorDocumentos({ paciente }: GeradorDocumentosProps) {
  const [tipoDoc, setTipoDoc] = useState<'RECEITA' | 'ATESTADO'>('RECEITA');
  // Cabeçalho vem do cadastro (clínica e dentista padrão); o que o usuário digitar prevalece.
  const clinica = useClinicaAtual();
  const { profissionais } = useProfissionais();
  const ativos = profissionais.filter((p) => p.ativo);
  const dentista = ativos.find((p) => p.padrao) ?? ativos[0];
  const [clinicaEditada, setNomeClinica] = useState<string | null>(null);
  const [dentistaEditado, setNomeDentista] = useState<string | null>(null);
  const [croEditado, setCro] = useState<string | null>(null);
  const nomeClinica = clinicaEditada ?? (clinica?.nome || 'Clínica Odontológica');
  const nomeDentista = dentistaEditado ?? (dentista ? `${tratamentoDentista(dentista.sexo)} ${dentista.nome_completo || dentista.nome}` : 'Dr(a). Cirurgião(ã) Dentista');
  const cro = croEditado ?? (dentista?.cro ? `CRO ${dentista.cro}` : 'CRO-SP 00000');
  // Assinatura do dentista: desenhada uma vez e guardada neste navegador para os próximos documentos.
  const [assinatura, setAssinatura] = useState<string | null>(() =>
    typeof window === 'undefined' ? null : localStorage.getItem('sorrigo.assinatura_dentista')
  );
  const [trocandoAssinatura, setTrocandoAssinatura] = useState(false);
  function guardarAssinatura(png: string | null) {
    setAssinatura(png);
    if (png) localStorage.setItem('sorrigo.assinatura_dentista', png);
  }
  function removerAssinatura() {
    localStorage.removeItem('sorrigo.assinatura_dentista');
    setAssinatura(null);
    setTrocandoAssinatura(true);
  }

  const [conteudoReceita, setConteudoReceita] = useState(MODELOS_PRESCRICAO[0]?.texto || '');
  const [categoriaModelo, setCategoriaModelo] = useState(CATEGORIAS_PRESCRICAO[0] ?? '');

  const [tipoAtestado, setTipoAtestado] = useState<'COMPARECIMENTO' | 'REPOUSO'>('REPOUSO');
  const [diasRepouso, setDiasRepouso] = useState('1');
  const [horarioInicio, setHorarioInicio] = useState('09:00');
  const [horarioFim, setHorarioFim] = useState('10:30');
  const [cid, setCid] = useState('K02.9');

  const dataHojeExtenso = new Date().toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });

  const cpfTxt = paciente.cpf ? `, CPF ${formatarCPF(paciente.cpf)}` : '';
  const textoParaAssinar =
    `Paciente: ${paciente.nome}${cpfTxt}\n\n` +
    (tipoDoc === 'RECEITA'
      ? conteudoReceita
      : tipoAtestado === 'REPOUSO'
        ? `Atesto que o(a) paciente esteve sob meus cuidados nesta data e necessita de ${diasRepouso} dia(s) de afastamento para repouso e recuperação odontológica.`
        : `Declaro que o(a) paciente compareceu a este consultório nesta data, das ${horarioInicio} às ${horarioFim}.`) +
    (tipoDoc === 'ATESTADO' && cid.trim() ? `\n\nCID-10: ${cid.trim()}` : '') +
    `\n\n${dataHojeExtenso}.`;

  function handleImprimir() {
    window.print();
  }
  return (
    <div className="space-y-6">
    <PrescricaoMemed paciente={paciente} />
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <div className="lg:col-span-5 bg-white p-5 rounded-xl border border-slate-200 space-y-4 h-fit">
        <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => setTipoDoc('RECEITA')}
            className={`flex items-center justify-center gap-1.5 py-2 text-xs font-bold rounded-md transition ${
              tipoDoc === 'RECEITA'
                ? 'bg-marca-600 text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Pill size={19} /> RECEITUÁRIO
          </button>

          <button
            type="button"
            onClick={() => setTipoDoc('ATESTADO')}
            className={`flex items-center justify-center gap-1.5 py-2 text-xs font-bold rounded-md transition ${
              tipoDoc === 'ATESTADO'
                ? 'bg-marca-600 text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <FileCheck2 size={19} /> ATESTADO
          </button>
        </div>

        <div className="space-y-2.5 pt-2 border-t border-slate-100">
          <span className="text-xs font-bold uppercase text-slate-400">
            Dados do Cabeçalho & Carimbo
          </span>
          <input
            type="text"
            value={nomeClinica}
            onChange={(e) => setNomeClinica(e.target.value)}
            placeholder="Nome da Clínica"
            className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-sm"
          />
          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              value={nomeDentista}
              onChange={(e) => setNomeDentista(e.target.value)}
              placeholder="Nome do Dentista"
              className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-sm"
            />
            <input
              type="text"
              value={cro}
              onChange={(e) => setCro(e.target.value)}
              placeholder="CRO"
              className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-sm"
            />
          </div>
        </div>

        <div className="space-y-1.5 pt-2 border-t border-slate-100">
          <span className="text-xs font-bold uppercase text-slate-400">Assinatura digital do dentista</span>
          {assinatura && !trocandoAssinatura ? (
            <div className="flex items-center gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={assinatura} alt="Assinatura" className="h-12 border border-slate-200 rounded bg-white" />
              <button type="button" onClick={removerAssinatura} className="text-xs text-marca-600 hover:underline">Refazer</button>
            </div>
          ) : (
            <AssinaturaPad onChange={(png) => { guardarAssinatura(png); if (png) setTrocandoAssinatura(false); }} altura={120} rotuloSalvar="Salvar assinatura" />
          )}
        </div>

        {tipoDoc === 'RECEITA' ? (
          <div className="space-y-3 pt-2 border-t border-slate-100">
            <div>
              <label htmlFor="geradordocumentos-modelos-rapidos" className="flex items-center gap-1 text-xs font-bold text-slate-600 mb-1.5">
                <Sparkles size={16} className="text-marca-600" /> Modelos Rápidos
              </label>
              <select id="geradordocumentos-modelos-rapidos"
                value={categoriaModelo}
                onChange={(e) => setCategoriaModelo(e.target.value)}
                className="mb-1.5 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
              >
                {CATEGORIAS_PRESCRICAO.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
              <div className="flex max-h-64 flex-col gap-1.5 overflow-y-auto">
                {MODELOS_PRESCRICAO.filter((m) => m.categoria === categoriaModelo).map((mod) => (
                  <button
                    key={mod.titulo}
                    type="button"
                    onClick={() => setConteudoReceita(mod.texto)}
                    className="text-left text-xs px-3 py-2 rounded-lg border border-slate-200 hover:border-marca-500 hover:bg-marca-50/40 font-medium text-slate-700 transition"
                  >
                    {mod.titulo}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label htmlFor="geradordocumentos-texto-da-prescricao" className="block text-xs font-bold text-slate-600 mb-1">
                Texto da Prescrição
              </label>
              <textarea id="geradordocumentos-texto-da-prescricao"
                rows={14}
                value={conteudoReceita}
                onChange={(e) => setConteudoReceita(e.target.value)}
                className="w-full border border-slate-300 rounded-lg p-3 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-marca-500"
              />
            </div>
          </div>
        ) : (
          <div className="space-y-3 pt-2 border-t border-slate-100">
            <div>
              <label htmlFor="geradordocumentos-finalidade-do-atestado" className="block text-xs font-bold text-slate-600 mb-1">
                Finalidade do Atestado
              </label>
              <select id="geradordocumentos-finalidade-do-atestado"
                value={tipoAtestado}
                onChange={(e) => setTipoAtestado(e.target.value as 'COMPARECIMENTO' | 'REPOUSO')}
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
              >
                <option value="REPOUSO">Afastamento / Repouso (Dias)</option>
                <option value="COMPARECIMENTO">Declaração de Comparecimento (Horas)</option>
              </select>
            </div>

            {tipoAtestado === 'REPOUSO' ? (
              <div>
                <label htmlFor="geradordocumentos-dias-de-afastamento" className="block text-xs font-bold text-slate-600 mb-1">
                  Dias de Afastamento
                </label>
                <input id="geradordocumentos-dias-de-afastamento"
                  type="number"
                  min={1}
                  max={30}
                  value={diasRepouso}
                  onChange={(e) => setDiasRepouso(e.target.value)}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
                />
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label htmlFor="geradordocumentos-entrada" className="block text-xs font-bold text-slate-600 mb-1">Entrada</label>
                  <input id="geradordocumentos-entrada"
                    type="time"
                    value={horarioInicio}
                    onChange={(e) => setHorarioInicio(e.target.value)}
                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="geradordocumentos-saida" className="block text-xs font-bold text-slate-600 mb-1">Saída</label>
                  <input id="geradordocumentos-saida"
                    type="time"
                    value={horarioFim}
                    onChange={(e) => setHorarioFim(e.target.value)}
                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
                  />
                </div>
              </div>
            )}

            <div>
              <label htmlFor="geradordocumentos-cid-10-opcional" className="block text-xs font-bold text-slate-600 mb-1">
                CID-10 (Opcional)
              </label>
              <input id="geradordocumentos-cid-10-opcional"
                type="text"
                value={cid}
                onChange={(e) => setCid(e.target.value)}
                placeholder="Ex: K02.9 ou deixe em branco"
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
              />
            </div>
          </div>
        )}

        <AssinarDocumento
          titulo={tipoDoc === 'RECEITA' ? 'Receituário' : 'Atestado'}
          cabecalho={`${nomeClinica} - ${nomeDentista} - ${cro}`}
          texto={textoParaAssinar}
        />

        <button
          type="button"
          onClick={handleImprimir}
          className="w-full flex items-center justify-center gap-2 bg-slate-900 hover:bg-slate-800 text-white py-3 rounded-lg text-sm font-semibold shadow-sm transition"
        >
          <Printer size={22} />
          Imprimir / Salvar PDF
        </button>
      </div>
      <div className="lg:col-span-7">
        <div
          id="area-impressao-documento"
          className="bg-white border border-slate-300 rounded-xl shadow-sm p-10 min-h-[680px] flex flex-col justify-between text-slate-900"
        >
          <div>
            <div className="text-center border-b-2 border-slate-800 pb-4 mb-8">
              <h2 className="text-xl font-bold uppercase tracking-wide">{nomeClinica}</h2>
              <p className="text-sm font-medium text-slate-600 mt-1">
                {nomeDentista} • {cro}
              </p>
            </div>

            <h3 className="text-center text-lg font-bold uppercase tracking-widest mb-8">
              {tipoDoc === 'RECEITA' ? 'Receituário Odontológico' : 'Atestado Odontológico'}
            </h3>

            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 mb-6 text-sm">
              <div>
                <strong>Paciente:</strong> {paciente.nome}
              </div>
              {paciente.cpf && (
                <div className="text-xs text-slate-600 mt-0.5">
                  <strong>CPF:</strong> {formatarCPF(paciente.cpf)}
                </div>
              )}
            </div>

            {tipoDoc === 'RECEITA' ? (
              <div className="whitespace-pre-wrap text-sm leading-relaxed font-sans min-h-[260px]">
                {conteudoReceita}
              </div>
            ) : (
              <div className="text-base leading-loose text-justify min-h-[260px] space-y-4">
                {tipoAtestado === 'REPOUSO' ? (
                  <p>
                    Atesto para os devidos fins que o(a) Sr(a). <strong>{paciente.nome}</strong>
                    {paciente.cpf ? `, inscrito(a) no CPF nº ${formatarCPF(paciente.cpf)},` : ''}{' '}
                    esteve sob meus cuidados profissionais nesta data, necessitando de{' '}
                    <strong>
                      {diasRepouso} ({Number(diasRepouso) === 1 ? 'um' : diasRepouso}) dia(s)
                    </strong>{' '}
                    de afastamento de suas atividades laborais/escolares para repouso e recuperação
                    odontológica.
                  </p>
                ) : (
                  <p>
                    Declaro para os devidos fins que o(a) Sr(a). <strong>{paciente.nome}</strong>
                    {paciente.cpf ? `, inscrito(a) no CPF nº ${formatarCPF(paciente.cpf)},` : ''}{' '}
                    compareceu a este consultório odontológico nesta data, no período das{' '}
                    <strong>{horarioInicio}</strong> às <strong>{horarioFim}</strong>, para
                    realização de procedimento odontológico.
                  </p>
                )}

                {cid.trim() && (
                  <p className="text-sm font-semibold pt-2">CID-10: {cid.trim()}</p>
                )}
              </div>
            )}
          </div>

          <div className="pt-12">
            <p className="text-right text-sm mb-4">{dataHojeExtenso}.</p>

            <div className="max-w-xs mx-auto text-center">
              {assinatura ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={assinatura} alt="Assinatura do dentista" className="h-14 mx-auto object-contain" />
              ) : (
                <div className="h-14" />
              )}
            </div>
            <div className="max-w-xs mx-auto text-center border-t border-slate-800 pt-2">
              <div className="text-sm font-bold">{nomeDentista}</div>
              <div className="text-xs text-slate-600">{cro}</div>
            </div>
          </div>
        </div>
      </div>
    </div>
    </div>
  );
}
