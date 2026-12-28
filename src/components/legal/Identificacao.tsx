import { CONTATO_PRIVACIDADE, CPF_RESPONSAVEL, ENDERECO_SORRIGO, RESPONSAVEL_SORRIGO } from '@/lib/legal';

/** Identificação do fornecedor, exibida nas páginas de entrada e nas páginas legais. */
export function Identificacao({ className = '' }: { className?: string }) {
  return (
    <p className={`text-[11px] leading-relaxed ${className}`}>
      SorriGo é um serviço de {RESPONSAVEL_SORRIGO} · CPF {CPF_RESPONSAVEL}
      <br />
      {ENDERECO_SORRIGO} · <a href={`mailto:${CONTATO_PRIVACIDADE}`}>{CONTATO_PRIVACIDADE}</a>
    </p>
  );
}
