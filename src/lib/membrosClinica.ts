// Regras do cadastro de membros da equipe pelo admin da clínica (aba Equipe, em Cadastros).
// Funções puras: a rota /api/clinicas/equipe usa estas regras e o banco confere de novo.
import { PAPEIS, type Papel } from './papeis';
import { problemaNaSenha } from './seguranca';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type MembroNovo = { nome: string; email: string; papel: Papel; senha: string };
export type AlteracaoMembro = { userId: string; papel?: Papel; ativo?: boolean };

const ehPapel = (v: unknown): v is Papel => typeof v === 'string' && (PAPEIS as readonly string[]).includes(v);

export function validarMembroNovo(body: unknown): { ok: MembroNovo } | { erro: string } {
  const b = (body ?? {}) as Record<string, unknown>;
  const nome = String(b.nome ?? '').trim();
  const email = String(b.email ?? '').trim().toLowerCase();
  const senha = String(b.senha ?? '');
  if (nome.length < 2) return { erro: 'Informe o nome da pessoa.' };
  if (nome.length > 120) return { erro: 'Nome muito longo.' };
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { erro: 'E-mail inválido.' };
  if (!ehPapel(b.papel)) return { erro: 'Escolha o papel: Admin, Dentista ou Recepção.' };
  const fraca = problemaNaSenha(senha, email);
  if (fraca) return { erro: fraca.replace('A senha', 'A senha provisória') };
  return { ok: { nome, email, papel: b.papel, senha } };
}

export function validarAlteracaoMembro(body: unknown): { ok: AlteracaoMembro } | { erro: string } {
  const b = (body ?? {}) as Record<string, unknown>;
  if (typeof b.userId !== 'string' || !UUID.test(b.userId)) return { erro: 'Membro inválido.' };
  const alteracao: AlteracaoMembro = { userId: b.userId };
  if (b.papel !== undefined) {
    if (!ehPapel(b.papel)) return { erro: 'Papel inválido.' };
    alteracao.papel = b.papel;
  }
  if (b.ativo !== undefined) {
    if (typeof b.ativo !== 'boolean') return { erro: 'Valor inválido.' };
    alteracao.ativo = b.ativo;
  }
  if (alteracao.papel === undefined && alteracao.ativo === undefined) return { erro: 'Nada para alterar.' };
  return { ok: alteracao };
}

type MembroAtual = { user_id: string; papel: Papel | null; ativo: boolean };

/**
 * Motivo para recusar a alteração, ou null. O admin não muda o próprio papel nem se
 * bloqueia (evita trancar a clínica por engano), e a clínica nunca fica sem admin ativo.
 */
export function bloqueioAlteracao(alteracao: AlteracaoMembro, eu: string, equipe: MembroAtual[]): string | null {
  const alvo = equipe.find((m) => m.user_id === alteracao.userId);
  if (!alvo) return 'Essa pessoa não é da equipe desta clínica.';
  if (alvo.user_id === eu) return 'Você não pode mudar o seu próprio papel nem bloquear o seu acesso.';
  const deixaDeSerAdmin =
    alvo.papel === 'admin' && alvo.ativo && (alteracao.ativo === false || (alteracao.papel && alteracao.papel !== 'admin'));
  if (deixaDeSerAdmin) {
    const outrosAdmins = equipe.filter((m) => m.papel === 'admin' && m.ativo && m.user_id !== alvo.user_id);
    if (outrosAdmins.length === 0) return 'A clínica precisa de pelo menos um admin ativo.';
  }
  return null;
}

/**
 * Valor gravado em clinica_usuarios.papel. Antes da migração 20261229 o banco só aceita
 * "admin" e "equipe" (que equivale a dentista), e Recepção ainda não existe.
 */
export function papelParaGravar(papel: Papel, migracaoAplicada: boolean): string | null {
  if (migracaoAplicada) return papel;
  if (papel === 'admin') return 'admin';
  if (papel === 'dentista') return 'equipe';
  return null;
}
