import type { SupabaseClient } from '@supabase/supabase-js';
import * as XLSX from 'xlsx';
import { EscritorZip, LIMITE_BYTES_ZIP, LIMITE_ENTRADAS_ZIP } from './zip';

// Backup completo de UMA clínica. Recebe o cliente com service_role (que ignora a
// RLS), então todo o isolamento entre clínicas é responsabilidade deste arquivo.

export const BUCKETS_BACKUP = ['exames', 'fotos_pacientes'] as const;
// Quem não tem prefixo de clínica no Storage pertence à clínica #1 (mesma regra das policies).
const SLUG_CLINICA_LEGADO = 'hgsodonto';
const PAGINA = 1000;
const DOWNLOADS_SIMULTANEOS = 8;
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

type Linha = Record<string, unknown>;
export type Tabela = { nome: string; colunas: string[]; chave: string[]; ordenaveis: string[] };
export type Arquivo = { bucket: string; caminho: string; tamanho: number };

type DefinicaoApi = { properties: Record<string, { description?: string; format?: string }> };

// Lê o esquema ao vivo (várias tabelas não estão nas migrações): assim uma tabela
// nova com clinica_id entra no backup sem precisar mexer no código.
export function tabelasDoEsquema(definicoes: Record<string, DefinicaoApi>): {
  porClinica: Tabela[];
  semClinica: string[];
} {
  const porClinica: Tabela[] = [];
  const semClinica: string[] = [];
  for (const [nome, def] of Object.entries(definicoes)) {
    const colunas = Object.keys(def.properties);
    if (!colunas.includes('clinica_id')) {
      if (nome !== 'clinicas') semClinica.push(nome);
      continue;
    }
    porClinica.push({
      nome,
      colunas,
      chave: colunas.filter((c) => def.properties[c].description?.includes('<pk/>')),
      ordenaveis: colunas.filter((c) => !/json|\[\]/.test(def.properties[c].format ?? '')),
    });
  }
  porClinica.sort((a, b) => a.nome.localeCompare(b.nome));
  return { porClinica, semClinica: semClinica.sort() };
}

export async function lerEsquema(url: string, chave: string) {
  const resposta = await fetch(`${url}/rest/v1/`, {
    headers: { apikey: chave, Authorization: `Bearer ${chave}` },
    cache: 'no-store',
  });
  if (!resposta.ok) throw new Error(`não foi possível ler o esquema (${resposta.status})`);
  return tabelasDoEsquema((await resposta.json()).definitions);
}

// Todas as linhas da clínica, em páginas (o PostgREST devolve no máximo 1000).
export async function linhasDaClinica(
  supabase: SupabaseClient,
  tabela: Tabela,
  clinicaId: string
): Promise<Linha[]> {
  const linhas: Linha[] = [];
  // Com chave simples, pagina "a partir da última": gravações simultâneas não
  // deslocam as páginas. Sem ela, pagina por posição com ordem em todas as colunas.
  const chave = tabela.chave.length === 1 ? tabela.chave[0] : null;
  let ultima: unknown = null;
  for (;;) {
    let consulta = supabase.from(tabela.nome).select('*').eq('clinica_id', clinicaId);
    if (chave) {
      consulta = consulta.order(chave).limit(PAGINA);
      if (ultima !== null) consulta = consulta.gt(chave, ultima as string);
    } else {
      for (const coluna of tabela.chave.length ? tabela.chave : tabela.ordenaveis) {
        consulta = consulta.order(coluna);
      }
      consulta = consulta.range(linhas.length, linhas.length + PAGINA - 1);
    }
    const { data, error } = await consulta;
    if (error) throw new Error(`erro ao ler ${tabela.nome}: ${error.message}`);
    const pagina = (data ?? []) as Linha[];
    // Segunda trava: se algo de outra clínica vier, o backup inteiro é abortado.
    if (pagina.some((l) => l.clinica_id !== clinicaId)) {
      throw new Error(`linha de outra clínica em ${tabela.nome}`);
    }
    linhas.push(...pagina);
    if (pagina.length < PAGINA) return linhas;
    if (chave) ultima = pagina[pagina.length - 1][chave];
  }
}

export async function listarPasta(
  supabase: SupabaseClient,
  bucket: string,
  pasta: string,
  saida: Arquivo[]
): Promise<void> {
  for (let inicio = 0; ; inicio += PAGINA) {
    const { data, error } = await supabase.storage
      .from(bucket)
      .list(pasta, { limit: PAGINA, offset: inicio, sortBy: { column: 'name', order: 'asc' } });
    if (error) throw new Error(`erro ao listar ${bucket}: ${error.message}`);
    for (const item of data ?? []) {
      const caminho = pasta ? `${pasta}/${item.name}` : item.name;
      if (!item.id) await listarPasta(supabase, bucket, caminho, saida);
      else if (item.name !== '.emptyFolderPlaceholder') {
        saida.push({ bucket, caminho, tamanho: Number(item.metadata?.size ?? 0) });
      }
    }
    if (!data || data.length < PAGINA) return;
  }
}

// Arquivo antigo (sem prefixo de clínica) só entra se for comprovadamente desta
// clínica: leva o id de um paciente dela ou é citado numa linha dela. Se levar o
// id de um paciente de outra clínica, fica de fora mesmo que seja citado.
export function legadoEDaClinica(
  bucket: string,
  caminho: string,
  pacientes: Set<string>,
  pacientesDeOutras: Set<string>,
  textoDasLinhas: string
): boolean {
  const ids = (caminho.match(UUID) ?? []).map((i) => i.toLowerCase());
  if (ids.some((i) => pacientesDeOutras.has(i))) return false;
  if (ids.some((i) => pacientes.has(i))) return true;
  const codificado = caminho.split('/').map(encodeURIComponent).join('/');
  return [caminho, codificado].some((c) => textoDasLinhas.includes(`/${bucket}/${c}`));
}

async function idsDePacientesDeOutras(supabase: SupabaseClient, clinicaId: string) {
  const ids = new Set<string>();
  let ultima: string | null = null;
  for (;;) {
    let consulta = supabase.from('pacientes').select('id').neq('clinica_id', clinicaId).order('id').limit(PAGINA);
    if (ultima) consulta = consulta.gt('id', ultima);
    const { data, error } = await consulta;
    if (error) throw new Error(`erro ao conferir pacientes: ${error.message}`);
    for (const p of data ?? []) ids.add(String(p.id).toLowerCase());
    if (!data || data.length < PAGINA) return ids;
    ultima = String(data[data.length - 1].id);
  }
}

export async function arquivosDaClinica(
  supabase: SupabaseClient,
  clinica: { id: string; slug: string },
  dados: Map<string, Linha[]>
): Promise<{ arquivos: Arquivo[]; legadosNaoAtribuidos: number }> {
  const arquivos: Arquivo[] = [];
  let legadosNaoAtribuidos = 0;
  const legado = clinica.slug === SLUG_CLINICA_LEGADO;

  const { data: clinicas, error } = await supabase.from('clinicas').select('id');
  if (error) throw new Error(`erro ao listar clínicas: ${error.message}`);
  const idsClinicas = new Set((clinicas ?? []).map((c) => String(c.id).toLowerCase()));

  const pacientes = new Set((dados.get('pacientes') ?? []).map((p) => String(p.id).toLowerCase()));
  const outras = legado ? await idsDePacientesDeOutras(supabase, clinica.id) : new Set<string>();
  const texto = legado ? JSON.stringify([...dados.values()]) : '';

  for (const bucket of BUCKETS_BACKUP) {
    if (!legado) {
      await listarPasta(supabase, bucket, clinica.id, arquivos);
      continue;
    }
    const todos: Arquivo[] = [];
    await listarPasta(supabase, bucket, '', todos);
    for (const arquivo of todos) {
      const topo = arquivo.caminho.split('/')[0].toLowerCase();
      if (topo === clinica.id.toLowerCase()) arquivos.push(arquivo);
      else if (idsClinicas.has(topo)) continue; // pasta de outra clínica
      else if (legadoEDaClinica(bucket, arquivo.caminho, pacientes, outras, texto)) arquivos.push(arquivo);
      else legadosNaoAtribuidos++;
    }
  }
  return { arquivos, legadosNaoAtribuidos };
}

// Nome dentro do ZIP: sem "..", barra invertida ou ":" que escapem da pasta ao extrair.
export function nomeSeguro(caminho: string): string {
  return caminho
    .split('/')
    .map((p) => p.replace(/[\\:\u0000-\u001f]/g, '_'))
    .map((p) => (p === '' || p === '.' || p === '..' ? '_' : p))
    .join('/');
}

const json = (valor: unknown) => Buffer.from(JSON.stringify(valor, null, 2), 'utf8');

// Limite do Excel por célula.
const MAXIMO_CELULA = 32767;
const AVISO_CORTE = ' […cortado: texto completo no JSON]';

// Cópia para consulta humana; a cópia fiel é o JSON. Textos entram como texto
// (nunca como fórmula) e listas/objetos viram o JSON deles dentro da célula.
export function planilha(linhas: Linha[], colunas: string[]): Buffer {
  const celula = (valor: unknown) => {
    if (valor === null || valor === undefined) return null;
    if (typeof valor === 'number' || typeof valor === 'boolean') return valor;
    const texto = typeof valor === 'string' ? valor : JSON.stringify(valor);
    return texto.length > MAXIMO_CELULA
      ? texto.slice(0, MAXIMO_CELULA - AVISO_CORTE.length) + AVISO_CORTE
      : texto;
  };
  const cabecalho = colunas.length ? colunas : [...new Set(linhas.flatMap(Object.keys))];
  const aba = XLSX.utils.aoa_to_sheet([cabecalho, ...linhas.map((l) => cabecalho.map((c) => celula(l[c])))]);
  const pasta = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(pasta, aba, 'dados');
  return XLSX.write(pasta, { type: 'buffer', bookType: 'xlsx', compression: true });
}

// Lê tudo do banco antes de devolver o fluxo, para que um erro vire resposta de erro
// (e não um arquivo pela metade). Os arquivos são baixados durante o envio.
export async function gerarBackup(
  supabase: SupabaseClient,
  clinica: Linha & { id: string; slug: string },
  esquema: { porClinica: Tabela[]; semClinica: string[] },
  senha: string
): Promise<ReadableStream<Uint8Array>> {
  const dados = new Map<string, Linha[]>();
  for (const tabela of esquema.porClinica) {
    dados.set(tabela.nome, await linhasDaClinica(supabase, tabela, clinica.id));
  }

  const usuarios: Linha[] = [];
  for (const membro of dados.get('clinica_usuarios') ?? []) {
    const { data, error } = await supabase.auth.admin.getUserById(String(membro.user_id));
    if (error) throw new Error(`erro ao ler usuário da equipe: ${error.message}`);
    usuarios.push({ id: membro.user_id, email: data.user?.email ?? null });
  }

  const { arquivos, legadosNaoAtribuidos } = await arquivosDaClinica(supabase, clinica, dados);
  const bytes = arquivos.reduce((soma, a) => soma + a.tamanho, 0);
  // Folga para os dados e os cabeçalhos do ZIP.
  if (bytes > LIMITE_BYTES_ZIP * 0.9 || arquivos.length > LIMITE_ENTRADAS_ZIP - 100) {
    throw new Error('arquivos grandes demais para um único ZIP');
  }

  const manifesto = {
    geradoEm: new Date().toISOString(),
    clinica: { id: clinica.id, nome: clinica.nome, slug: clinica.slug },
    tabelas: Object.fromEntries([...dados].map(([nome, linhas]) => [nome, linhas.length])),
    tabelasSemClinicaIdForaDoBackup: esquema.semClinica,
    arquivos: arquivos.length,
    bytesDeArquivos: bytes,
    arquivosAntigosSemDonoForaDoBackup: legadosNaoAtribuidos,
  };

  async function* partes() {
    const zip = new EscritorZip(senha);
    yield zip.entrada('dados/clinicas.json', json([clinica]), true);
    for (const [nome, linhas] of dados) yield zip.entrada(`dados/${nome}.json`, json(linhas), true);
    yield zip.entrada('dados/usuarios.json', json(usuarios), true);
    // As mesmas informações em Excel, uma planilha por tabela.
    const colunasDe = new Map(esquema.porClinica.map((t) => [t.nome, t.colunas]));
    const tabelas: [string, Linha[]][] = [['clinicas', [clinica]], ...dados, ['usuarios', usuarios]];
    for (const [nome, linhas] of tabelas) {
      yield zip.entrada(`planilhas/${nome}.xlsx`, planilha(linhas, colunasDe.get(nome) ?? []), false);
    }
    // Baixa em lotes (um a um estoura o tempo da função) e grava na ordem da lista.
    for (let i = 0; i < arquivos.length; i += DOWNLOADS_SIMULTANEOS) {
      const lote = await Promise.all(
        arquivos.slice(i, i + DOWNLOADS_SIMULTANEOS).map(async ({ bucket, caminho }) => {
          const { data, error } = await supabase.storage.from(bucket).download(caminho);
          if (error || !data) throw new Error(`erro ao baixar arquivo do bucket ${bucket}`);
          return { nome: `arquivos/${bucket}/${nomeSeguro(caminho)}`, conteudo: new Uint8Array(await data.arrayBuffer()) };
        })
      );
      for (const { nome, conteudo } of lote) yield zip.entrada(nome, conteudo, false);
    }
    // O manifesto vai por último: se ele está no ZIP, o backup chegou até o fim.
    yield zip.entrada('manifesto.json', json(manifesto), true);
    yield zip.fim();
  }

  const iterador = partes();
  return new ReadableStream<Uint8Array>({
    async pull(controle) {
      try {
        const { value, done } = await iterador.next();
        if (done) controle.close();
        else controle.enqueue(value);
      } catch (erro) {
        console.error('Backup interrompido', erro);
        controle.error(erro); // o navegador vê o download falhar
      }
    },
    async cancel() {
      await iterador.return();
    },
  });
}
