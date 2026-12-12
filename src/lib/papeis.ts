// Papéis da equipe de uma clínica (clinica_usuarios.papel). A mesma regra vale no
// banco (migração 20261229_protecao_de_dados: pode_ver_clinico / e_admin_da_clinica);
// aqui ela só decide o que a tela mostra.
//   admin    — tudo, inclusive excluir paciente e ver quem acessou cada prontuário.
//   dentista — tudo, menos as ações de admin.
//   recepcao — agenda, cadastro, orçamentos, financeiro; vê o odontograma sem alterar;
//              não vê anamnese, exames/imagens, prescrições nem o histórico do prontuário.

export const PAPEIS = ['admin', 'dentista', 'recepcao'] as const;
export type Papel = (typeof PAPEIS)[number];

export const NOMES_PAPEL: Record<Papel, string> = {
  admin: 'Admin',
  dentista: 'Dentista',
  recepcao: 'Recepção',
};

/** Lê o papel gravado no banco. "equipe" (antes da migração 20261229) equivale a dentista. */
export function papelDoBanco(valor: unknown): Papel | null {
  if (valor === 'equipe') return 'dentista';
  return typeof valor === 'string' && (PAPEIS as readonly string[]).includes(valor) ? (valor as Papel) : null;
}

/** Anamnese, exames/imagens, prescrições, histórico do prontuário e alterar o odontograma. */
export function podeVerClinico(papel: Papel | null | undefined): boolean {
  return papel === 'admin' || papel === 'dentista';
}

export function ehAdmin(papel: Papel | null | undefined): boolean {
  return papel === 'admin';
}
