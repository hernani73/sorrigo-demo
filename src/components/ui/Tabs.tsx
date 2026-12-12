import type { KeyboardEvent, ReactNode } from 'react';

export interface ItemAba<T extends string = string> {
  id: T;
  rotulo: string;
  icone?: ReactNode;
}

interface Props<T extends string> {
  id: string;
  rotuloLista: string;
  itens: readonly ItemAba<T>[];
  ativa: T;
  onChange: (id: T) => void;
  children: ReactNode;
  listaClassName?: string;
  abaClassName?: string;
  abaAtivaClassName?: string;
  abaInativaClassName?: string;
  painelClassName?: string;
}

type ListaProps<T extends string> = Omit<Props<T>, 'children' | 'painelClassName'>;

export function TabList<T extends string>({
  id,
  rotuloLista,
  itens,
  ativa,
  onChange,
  listaClassName = '',
  abaClassName = '',
  abaAtivaClassName = '',
  abaInativaClassName = '',
}: ListaProps<T>) {
  const ativaValida = itens.some((item) => item.id === ativa) ? ativa : itens[0]?.id;

  function navegarTeclado(event: KeyboardEvent<HTMLButtonElement>, indice: number) {
    let proximo = indice;
    if (event.key === 'ArrowRight') proximo = (indice + 1) % itens.length;
    else if (event.key === 'ArrowLeft') proximo = (indice - 1 + itens.length) % itens.length;
    else if (event.key === 'Home') proximo = 0;
    else if (event.key === 'End') proximo = itens.length - 1;
    else return;

    event.preventDefault();
    const item = itens[proximo];
    if (!item) return;
    onChange(item.id);
    event.currentTarget.parentElement
      ?.querySelectorAll<HTMLButtonElement>('[role="tab"]')
      .item(proximo)
      ?.focus();
  }

  if (!ativaValida) return null;

  return (
    <div role="tablist" aria-label={rotuloLista} className={listaClassName}>
      {itens.map((item, indice) => {
        const selecionada = item.id === ativaValida;
        return (
          <button
            key={item.id}
            id={`${id}-tab-${item.id}`}
            type="button"
            role="tab"
            aria-selected={selecionada}
            aria-controls={`${id}-panel`}
            tabIndex={selecionada ? 0 : -1}
            onClick={() => onChange(item.id)}
            onKeyDown={(event) => navegarTeclado(event, indice)}
            className={`${abaClassName} ${selecionada ? abaAtivaClassName : abaInativaClassName}`}
          >
            {item.icone}
            {item.rotulo}
          </button>
        );
      })}
    </div>
  );
}

interface PainelProps {
  id: string;
  rotuladoPor: string;
  children: ReactNode;
  className?: string;
}

export function TabPanel({ id, rotuladoPor, children, className = '' }: PainelProps) {
  return (
    <div id={id} role="tabpanel" aria-labelledby={rotuladoPor} tabIndex={0} className={className}>
      {children}
    </div>
  );
}

export function Tabs<T extends string>({
  id,
  rotuloLista,
  itens,
  ativa,
  onChange,
  children,
  listaClassName = '',
  abaClassName = '',
  abaAtivaClassName = '',
  abaInativaClassName = '',
  painelClassName = '',
}: Props<T>) {
  const ativaValida = itens.some((item) => item.id === ativa) ? ativa : itens[0]?.id;
  if (!ativaValida) return <>{children}</>;

  return (
    <>
      <TabList
        id={id}
        rotuloLista={rotuloLista}
        itens={itens}
        ativa={ativaValida}
        onChange={onChange}
        listaClassName={listaClassName}
        abaClassName={abaClassName}
        abaAtivaClassName={abaAtivaClassName}
        abaInativaClassName={abaInativaClassName}
      />
      <TabPanel id={`${id}-panel`} rotuladoPor={`${id}-tab-${ativaValida}`} className={painelClassName}>
        {children}
      </TabPanel>
    </>
  );
}
