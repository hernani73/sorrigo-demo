'use client';

import { useEffect, useRef } from 'react';
import { buscarCep, formatarCep, somenteDigitosCep, type EnderecoCampos } from '@/lib/cep';

interface Props {
  valor: EnderecoCampos;
  /** Recebe só os campos que mudaram; quem usa faz o merge no seu estado. */
  onChange: (parcial: Partial<EnderecoCampos>) => void;
  disabled?: boolean;
  /** Classes dos rótulos e das caixas, para combinar com o formulário que usa. */
  rotuloCls?: string;
  caixaCls?: string;
  /** Texto do rótulo do CEP (ex.: "CEP do consultório"). */
  rotuloCep?: string;
}

const ROTULO = 'block text-xs font-bold text-slate-700 mb-1';
const CAIXA = 'w-full border border-slate-300 rounded px-3 py-1.5 text-sm focus:outline-none focus:border-marca-600 disabled:bg-slate-50';

/**
 * CEP, rua, número, complemento, bairro, cidade e UF. Ao completar o CEP preenche rua, bairro,
 * cidade e UF; número e complemento o usuário digita.
 */
export function CamposEndereco({ valor, onChange, disabled, rotuloCls = ROTULO, caixaCls = CAIXA, rotuloCep = 'CEP' }: Props) {
  // CEP mais recente, para descartar a resposta de uma consulta que ficou velha.
  const cepAtual = useRef(valor.cep);
  useEffect(() => {
    cepAtual.current = valor.cep;
  }, [valor.cep]);

  async function digitarCep(texto: string) {
    const cep = formatarCep(texto);
    cepAtual.current = cep;
    onChange({ cep });
    if (somenteDigitosCep(cep).length !== 8) return;
    const e = await buscarCep(cep);
    if (!e || cepAtual.current !== cep) return;
    onChange({ endereco: e.logradouro, bairro: e.bairro, cidade: e.cidade, uf: e.uf });
  }

  return (
    <div className="col-span-full grid grid-cols-1 gap-3 md:grid-cols-6">
      <div className="md:col-span-2">
        <label htmlFor="camposendereco-campo" className={rotuloCls}>{rotuloCep}</label>
        <input id="camposendereco-campo" className={caixaCls} inputMode="numeric" value={valor.cep} disabled={disabled}
          placeholder="00000-000 (preenche o endereço)" onChange={(e) => digitarCep(e.target.value)} />
      </div>
      <div className="md:col-span-4">
        <label htmlFor="camposendereco-rua-logradouro" className={rotuloCls}>Rua / logradouro</label>
        <input id="camposendereco-rua-logradouro" className={caixaCls} value={valor.endereco} disabled={disabled}
          onChange={(e) => onChange({ endereco: e.target.value })} />
      </div>
      <div className="md:col-span-2">
        <label htmlFor="camposendereco-numero" className={rotuloCls}>Número</label>
        <input id="camposendereco-numero" className={caixaCls} value={valor.numero} disabled={disabled} placeholder="123 ou s/n"
          onChange={(e) => onChange({ numero: e.target.value })} />
      </div>
      <div className="md:col-span-4">
        <label htmlFor="camposendereco-complemento" className={rotuloCls}>Complemento</label>
        <input id="camposendereco-complemento" className={caixaCls} value={valor.complemento} disabled={disabled} placeholder="Apto, bloco, sala…"
          onChange={(e) => onChange({ complemento: e.target.value })} />
      </div>
      <div className="md:col-span-3">
        <label htmlFor="camposendereco-bairro" className={rotuloCls}>Bairro</label>
        <input id="camposendereco-bairro" className={caixaCls} value={valor.bairro} disabled={disabled}
          onChange={(e) => onChange({ bairro: e.target.value })} />
      </div>
      <div className="md:col-span-2">
        <label htmlFor="camposendereco-cidade" className={rotuloCls}>Cidade</label>
        <input id="camposendereco-cidade" className={caixaCls} value={valor.cidade} disabled={disabled}
          onChange={(e) => onChange({ cidade: e.target.value })} />
      </div>
      <div className="md:col-span-1">
        <label htmlFor="camposendereco-uf" className={rotuloCls}>UF</label>
        <input id="camposendereco-uf" className={caixaCls} value={valor.uf} disabled={disabled} maxLength={2}
          onChange={(e) => onChange({ uf: e.target.value.toUpperCase() })} />
      </div>
    </div>
  );
}
