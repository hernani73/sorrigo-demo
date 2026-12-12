'use client';

import { Fragment, useEffect, useRef, useState } from 'react';
import { IconeProcedimento } from '@/components/prontuario/IconeProcedimento';
import { siglaProcedimento, tipoDaEspecialidade } from '@/lib/iconesProcedimento';
import { CATEGORIA_MAIS_USADOS, comMaisUsados, type CategoriaProcedimentos } from '@/lib/procedimentos';

interface SeletorVisualProcedimentosProps {
  catalogo: CategoriaProcedimentos[];
  procedimentoSelecionado: string;
  onSelecionar: (nome: string) => void;
}

const ABREVIACAO_ESPECIALIDADE: Record<string, string> = {
  [CATEGORIA_MAIS_USADOS]: 'Mais usados',
  'Diagnóstico & Prevenção': 'Diagnóstico',
  'Radiologia & Documentação': 'Radiologia',
  'Dentística (Restaurações & Estética)': 'Dentística',
  'Endodontia (Tratamento de Canal)': 'Endodontia',
  'Periodontia (Gengiva & Suporte)': 'Periodontia',
  'Cirurgia Oral Menor': 'Cirurgia',
  'Prótese Dentária & Reabilitação': 'Prótese',
  Implantodontia: 'Implante',
  'Ortodontia & Ortopedia': 'Ortodontia',
  Odontopediatria: 'Pediatria',
  'Harmonização Orofacial (HOF) & DTM': 'HOF & DTM',
  'Harmonização Orofacial (HOF)': 'HOF',
  'DTM, Dor Orofacial & Sono': 'DTM',
  'Laserterapia (Fotobiomodulação & Cirurgia a Laser)': 'Laser',
};

function abreviarEspecialidade(nome: string): string {
  return ABREVIACAO_ESPECIALIDADE[nome] ?? nome.split(/[(&,]/)[0].trim();
}

/**
 * Barra de ícones numa linha só, rolando na horizontal (como a do EasyDental): uma
 * categoria por ícone (Dentística, Endodontia, Cirurgia...) e, logo depois da categoria
 * aberta, os ícones dos procedimentos dela. A busca por nome continua disponível.
 */
export function SeletorVisualProcedimentos({
  catalogo,
  procedimentoSelecionado,
  onSelecionar,
}: SeletorVisualProcedimentosProps) {
  // Categoria escolhida à mão; enquanto não escolher nenhuma, segue a categoria do
  // procedimento selecionado no momento (sincroniza com o <select> de texto).
  const [abaEscolhida, setAbaEscolhida] = useState<string | null>(null);
  // "Mais usados" é uma categoria extra na frente; o procedimento selecionado abre a
  // categoria "Mais usados" se estiver nela, senão a sua categoria de origem.
  const comAtalhos = comMaisUsados(catalogo);
  const grupoAtivo =
    (abaEscolhida && comAtalhos.find((g) => g.especialidade === abaEscolhida)) ||
    comAtalhos.find((g) => g.itens.includes(procedimentoSelecionado)) ||
    comAtalhos.at(0);

  // Ao abrir uma categoria, rola a barra até ela (a barra é "relative", então offsetLeft
  // já é medido a partir dela), para os procedimentos aparecerem.
  const barraRef = useRef<HTMLDivElement>(null);
  const ativaRef = useRef<HTMLButtonElement>(null);
  const especialidadeAtiva = grupoAtivo?.especialidade;
  useEffect(() => {
    const barra = barraRef.current;
    const ativa = ativaRef.current;
    if (!barra || !ativa) return;
    barra.scrollTo({ left: Math.max(0, ativa.offsetLeft - 4), behavior: 'smooth' });
  }, [especialidadeAtiva]);

  if (comAtalhos.length === 0 || !grupoAtivo) return null;

  // Uma linha só, rolando na horizontal: as categorias e, logo depois da categoria
  // aberta, os ícones dos procedimentos dela.
  return (
    <div
      ref={barraRef}
      className="relative flex items-stretch gap-0.5 overflow-x-auto overflow-y-hidden py-0.5 -mx-0.5 px-0.5 border-y border-slate-200"
    >
      {comAtalhos.map((grupo) => {
        const ativa = grupo.especialidade === grupoAtivo.especialidade;
        return (
          <Fragment key={grupo.especialidade}>
            <button
              ref={ativa ? ativaRef : undefined}
              type="button"
              onClick={() => setAbaEscolhida(grupo.especialidade)}
              title={grupo.especialidade}
              aria-pressed={ativa}
              aria-expanded={ativa}
              className={`shrink-0 flex items-center gap-1 px-1.5 rounded-md text-[12px] baixa:text-[11px] [&_svg]:w-5 [&_svg]:h-5 font-semibold leading-tight transition ${
                ativa
                  ? 'bg-marca-100 text-marca-800 ring-2 ring-marca-500'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <IconeProcedimento tipo={tipoDaEspecialidade(grupo.especialidade)} tamanho={20} />
              <span className="whitespace-nowrap">{abreviarEspecialidade(grupo.especialidade)}</span>
            </button>

            {ativa && (
              <div className="shrink-0 flex gap-0.5 px-0.5 mr-1 bg-slate-50 rounded border border-slate-200">
                {grupo.itens.map((item) => {
                  const selecionado = item === procedimentoSelecionado;
                  return (
                    <button
                      key={item}
                      type="button"
                      onClick={() => onSelecionar(item)}
                      title={item}
                      aria-label={item}
                      aria-pressed={selecionado}
                      className={`shrink-0 w-9 flex flex-col items-center rounded-md border transition ${
                        selecionado
                          ? 'border-marca-600 ring-1 ring-marca-400 bg-marca-100'
                          : 'border-transparent hover:border-marca-300 hover:bg-white'
                      }`}
                    >
                      <IconeProcedimento nome={item} tamanho={20} className="baixa:w-[18px] baixa:h-[18px]" />
                      <span className="text-[11px] font-semibold leading-tight text-slate-700 whitespace-nowrap">
                        {siglaProcedimento(item)}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </Fragment>
        );
      })}
    </div>
  );
}
