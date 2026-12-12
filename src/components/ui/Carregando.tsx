import { Loader2 } from 'lucide-react';

/**
 * Indicador de carregamento padrão (ícone girando + texto), anunciado a leitores de tela.
 * className controla espaçamento e cor, como os textos "Carregando..." que ele substitui.
 */
export function Carregando({ texto = 'Carregando...', className = '' }: { texto?: string; className?: string }) {
  const centralizar = /\btext-center\b/.test(className) ? ' justify-center' : '';
  return (
    <div role="status" className={`flex items-center gap-2${centralizar} ${className}`}>
      <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
      <span>{texto}</span>
    </div>
  );
}
