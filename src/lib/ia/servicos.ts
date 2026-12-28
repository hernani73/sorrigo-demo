import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { calcularIdade } from '@/lib/prontuario';
import { lerOrcamento } from '@/lib/orcamentos-servidor';
import { linkConfirmacao, linkOrcamento } from '@/lib/publico';
import { criarAnonimizador, mapearTextos } from './anonimizador';
import {
  ESQUEMA_ALERTAS, ESQUEMA_AVALIACAO, ESQUEMA_EVOLUCAO, ESQUEMA_RESUMO_ANAMNESE,
  type AlertasMedicamentosos, type AvaliacaoInicial, type EvolucaoSugerida, type ResumoAnamnese,
} from './esquemas';
import { ErroIA, gerarJson, gerarTexto, type ResultadoIA } from './gemini-servico';
import {
  INSTRUCAO_CLINICA, INSTRUCAO_EXTRACAO, INSTRUCAO_RECEPCAO,
  promptAlertas, promptEvolucao, promptExtracao, promptMensagem, promptOrcamento, promptResumoAnamnese,
  type TipoMensagem,
} from './prompts';
import {
  lerAgendamento, lerAnamnese, lerPaciente, lerProcedimentosRecentes, nomeDaClinica, ultimaConsultaConcluida,
  type PacienteIA,
} from './repositorio';

// Regras de negócio da IA. Cada função lê os dados, anonimiza, chama o Gemini e devolve o resultado
// já com os marcadores restaurados. As rotas só cuidam de acesso, validação e resposta HTTP.

const TONS = ['acolhedor', 'formal', 'descontraido'] as const;
export type Tom = (typeof TONS)[number];
export const ehTom = (v: unknown): v is Tom => typeof v === 'string' && (TONS as readonly string[]).includes(v);

const primeiroNome = (nome: string) => nome.trim().split(/\s+/)[0] ?? '';
const dataBR = (iso: string) => iso.split('-').reverse().join('/');
const moedaBR = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

async function pacienteOuErro(supabase: SupabaseClient, id: string): Promise<PacienteIA> {
  const p = await lerPaciente(supabase, id);
  if (!p) throw new ErroIA('requisicao', 'Paciente não encontrado.');
  return p;
}

async function contextoClinico(supabase: SupabaseClient, p: PacienteIA): Promise<string> {
  const [anamnese, procedimentos] = await Promise.all([lerAnamnese(supabase, p.id), lerProcedimentosRecentes(supabase, p.id)]);
  const linhas = [
    `Idade: ${calcularIdade(p.data_nascimento) ?? 'não informada'}`,
    `Alergias cadastradas: ${p.alergias?.trim() || 'nenhuma informada'}`,
    'Anamnese:',
    ...(anamnese?.respostas.length
      ? anamnese.respostas
          .filter((r) => r.resposta)
          .map((r) => `- ${r.pergunta}: ${r.resposta}${r.detalhe ? ` (${r.detalhe})` : ''}${r.gera_alerta && /^s/i.test(r.resposta) ? ' [ALERTA]' : ''}`)
      : ['- sem anamnese preenchida']),
    ...(anamnese?.observacoes ? [`Observações da anamnese: ${anamnese.observacoes}`] : []),
    'Procedimentos recentes no odontograma:',
    ...(procedimentos.length ? procedimentos.map((r) => `- ${r.dente ? `dente ${r.dente}` : 'boca toda'}: ${r.procedimento} (${r.status})`) : ['- nenhum']),
  ];
  return linhas.join('\n');
}

// --- Assistente clínico -------------------------------------------------------------

export async function resumirAnamnese(supabase: SupabaseClient, pacienteId: string): Promise<ResultadoIA<ResumoAnamnese>> {
  const p = await pacienteOuErro(supabase, pacienteId);
  const anon = criarAnonimizador({ nomes: [p.nome, p.responsavel_nome] });
  const r = await gerarJson<ResumoAnamnese>({
    instrucao: INSTRUCAO_CLINICA,
    prompt: promptResumoAnamnese(anon.mascarar(await contextoClinico(supabase, p))),
    esquema: ESQUEMA_RESUMO_ANAMNESE,
  });
  return { ...r, dados: mapearTextos(r.dados, anon.restaurar) };
}

export async function alertarContraindicacoes(
  supabase: SupabaseClient,
  pacienteId: string,
  medicamentos: string[]
): Promise<ResultadoIA<AlertasMedicamentosos>> {
  const p = await pacienteOuErro(supabase, pacienteId);
  const anon = criarAnonimizador({ nomes: [p.nome, p.responsavel_nome] });
  const r = await gerarJson<AlertasMedicamentosos>({
    instrucao: INSTRUCAO_CLINICA,
    prompt: promptAlertas(anon.mascarar(await contextoClinico(supabase, p)), medicamentos.map((m) => anon.mascarar(m))),
    esquema: ESQUEMA_ALERTAS,
  });
  return { ...r, dados: mapearTextos(r.dados, anon.restaurar) };
}

export async function sugerirEvolucao(
  supabase: SupabaseClient,
  pacienteId: string,
  anotacoes: string
): Promise<ResultadoIA<EvolucaoSugerida>> {
  const p = await pacienteOuErro(supabase, pacienteId);
  const anon = criarAnonimizador({ nomes: [p.nome, p.responsavel_nome] });
  const r = await gerarJson<EvolucaoSugerida>({
    instrucao: INSTRUCAO_CLINICA,
    prompt: promptEvolucao(anon.mascarar(await contextoClinico(supabase, p)), anon.mascarar(anotacoes)),
    esquema: ESQUEMA_EVOLUCAO,
  });
  return { ...r, dados: mapearTextos(r.dados, anon.restaurar) };
}

// --- Extração -----------------------------------------------------------------------

export async function extrairAvaliacao(texto: string, nomes: string[] = []): Promise<ResultadoIA<AvaliacaoInicial>> {
  const anon = criarAnonimizador({ nomes });
  const r = await gerarJson<AvaliacaoInicial>({
    instrucao: INSTRUCAO_EXTRACAO,
    prompt: promptExtracao(anon.mascarar(texto)),
    esquema: ESQUEMA_AVALIACAO,
  });
  return { ...r, dados: mapearTextos(r.dados, anon.restaurar) };
}

// --- Recepção -----------------------------------------------------------------------

/** Texto para a recepção revisar e copiar; nada é enviado ao paciente por aqui. */
export async function gerarMensagem(
  supabase: SupabaseClient,
  entrada: { tipo: TipoMensagem; pacienteId: string; agendamentoId?: string; tom: Tom }
): Promise<ResultadoIA<string> & { paciente: string }> {
  const p = await pacienteOuErro(supabase, entrada.pacienteId);
  const clinica = await nomeDaClinica(supabase, p.clinica_id);
  const linhas = [`Clínica: ${clinica}`, `Paciente: ${primeiroNome(p.nome)}`];

  if (entrada.tipo === 'confirmacao') {
    const ag = entrada.agendamentoId ? await lerAgendamento(supabase, entrada.agendamentoId) : null;
    if (!ag || ag.paciente_id !== p.id) throw new ErroIA('requisicao', 'Agendamento não encontrado para este paciente.');
    const dia = ag.data ?? ag.data_consulta;
    const profissional = ag.prestador || ag.dentista;
    if (!dia || !ag.hora_inicio) throw new ErroIA('requisicao', 'O agendamento está sem data ou horário.');
    linhas.push(
      `Data: ${dataBR(dia)}`,
      `Horário: ${ag.hora_inicio.slice(0, 5)}`,
      ...(ag.procedimento ? [`Procedimento: ${ag.procedimento}`] : []),
      ...(profissional ? [`Profissional: ${profissional}`] : []),
      ...(ag.confirmacao_token ? [`Link para confirmar: ${linkConfirmacao(ag.confirmacao_token)}`] : [])
    );
  } else {
    const ultima = await ultimaConsultaConcluida(supabase, p.id);
    linhas.push(`Última consulta concluída: ${ultima ? dataBR(ultima) : 'não consta'}`);
  }

  const anon = criarAnonimizador({ nomes: [p.nome, p.responsavel_nome] });
  const r = await gerarTexto({
    instrucao: INSTRUCAO_RECEPCAO,
    prompt: promptMensagem(entrada.tipo, anon.mascarar(linhas.join('\n')), entrada.tom),
    temperatura: 0.8,
  });
  return { ...r, dados: anon.restaurar(r.dados), paciente: primeiroNome(p.nome) };
}

export async function explicarOrcamento(
  supabase: SupabaseClient,
  orcamentoId: string,
  tom: Tom
): Promise<ResultadoIA<string>> {
  const o = await lerOrcamento(supabase, { id: orcamentoId });
  if (!o) throw new ErroIA('requisicao', 'Orçamento não encontrado.');
  const nome = o.paciente?.nome ?? '';
  const restante = Math.max(0, o.total - o.entrada);
  const linhas = [
    `Paciente: ${primeiroNome(nome)}`,
    `Orçamento nº ${o.numero}`,
    'Itens:',
    ...o.itens.map((i) => `- ${i.procedimento}${i.dente ? ` (dente ${i.dente})` : ''}: ${moedaBR(i.valor)}`),
    ...(o.desconto > 0 ? [`Desconto: ${moedaBR(o.desconto)}`] : []),
    `Total: ${moedaBR(o.total)}`,
    ...(o.entrada > 0 ? [`Entrada: ${moedaBR(o.entrada)}`] : []),
    ...(o.parcelas > 1 ? [`Parcelamento: ${o.parcelas}x de ${moedaBR(restante / o.parcelas)}`] : ['Pagamento à vista']),
    ...(o.forma_pagamento ? [`Forma de pagamento: ${o.forma_pagamento}`] : []),
    ...(o.validade ? [`Válido até: ${dataBR(o.validade)}`] : []),
    `Link para ver o orçamento: ${linkOrcamento(o.token)}`,
  ];
  const anon = criarAnonimizador({ nomes: [nome] });
  const r = await gerarTexto({
    instrucao: INSTRUCAO_RECEPCAO,
    prompt: promptOrcamento(anon.mascarar(linhas.join('\n')), tom),
    temperatura: 0.8,
  });
  return { ...r, dados: anon.restaurar(r.dados) };
}
