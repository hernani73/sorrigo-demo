// SorriGo: copia os arquivos dos buckets fotos_pacientes e exames do projeto
// Supabase ANTIGO para o NOVO (São Paulo), mantendo os mesmos caminhos.
// O dump do banco leva só a lista de arquivos (metadados); os arquivos em si vêm daqui.
//
// Normalmente roda pelo GitHub Actions (.github/workflows/migrar-para-sp.yml).
// À mão, na raiz do projeto:
//
//   ANTIGO_URL=https://<antigo>.supabase.co ANTIGO_CHAVE=<service_role antigo> \
//   NOVO_URL=https://<novo>.supabase.co     NOVO_CHAVE=<service_role novo> \
//   node scripts/migracao-sp/copiar-arquivos.mjs            # só lista e conta (não copia)
//
//   ... node scripts/migracao-sp/copiar-arquivos.mjs --copiar   # copia de verdade
//
// As chaves ficam só no seu terminal (ou nos segredos do GitHub): nunca em arquivo nem no git.
// Copia todos os arquivos de novo a cada execução (upsert), porque depois da restauração do
// banco o projeto novo já "lista" os arquivos (metadados) sem tê-los de verdade.
// Para pular os que já existem com o mesmo tamanho, use --pular-existentes (só faz sentido
// quando o banco do projeto novo NÃO veio de um dump do antigo).
// Em CI (variável CI definida) os caminhos dos arquivos não são impressos no log.

import { createClient } from '@supabase/supabase-js';

const BUCKETS = ['fotos_pacientes', 'exames'];
const COPIAR = process.argv.includes('--copiar');
const PULAR_EXISTENTES = process.argv.includes('--pular-existentes');
const nomeNoLog = (bucket, caminho, i) => (process.env.CI ? `${bucket} #${i + 1}` : caminho);
const { ANTIGO_URL, ANTIGO_CHAVE, NOVO_URL, NOVO_CHAVE } = process.env;

if (!ANTIGO_URL || !ANTIGO_CHAVE || !NOVO_URL || !NOVO_CHAVE) {
  console.error('Faltam ANTIGO_URL, ANTIGO_CHAVE, NOVO_URL e/ou NOVO_CHAVE no ambiente.');
  process.exit(1);
}
if (ANTIGO_URL === NOVO_URL) {
  console.error('ANTIGO_URL e NOVO_URL são iguais. Confira os endereços.');
  process.exit(1);
}

const opcoes = { auth: { persistSession: false } };
const antigo = createClient(ANTIGO_URL, ANTIGO_CHAVE, opcoes);
const novo = createClient(NOVO_URL, NOVO_CHAVE, opcoes);

// Lista todos os arquivos de um bucket, entrando nas pastas.
async function listarTudo(cliente, bucket, pasta = '') {
  const arquivos = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await cliente.storage.from(bucket).list(pasta, {
      limit: 1000, offset, sortBy: { column: 'name', order: 'asc' },
    });
    if (error) throw new Error(`${bucket}/${pasta}: ${error.message}`);
    for (const item of data) {
      const caminho = pasta ? `${pasta}/${item.name}` : item.name;
      if (item.id === null) arquivos.push(...await listarTudo(cliente, bucket, caminho)); // pasta
      else arquivos.push({ caminho, tamanho: item.metadata?.size ?? null, tipo: item.metadata?.mimetype });
    }
    if (data.length < 1000) break;
  }
  return arquivos;
}

async function garantirBucket(bucket) {
  const { data } = await novo.storage.getBucket(bucket);
  if (data) return;
  const { error } = await novo.storage.createBucket(bucket, { public: false });
  if (error) throw new Error(`Criar bucket ${bucket}: ${error.message}`);
}

async function main() {
  let erros = 0;
  for (const bucket of BUCKETS) {
    const origem = await listarTudo(antigo, bucket);
    const total = origem.reduce((s, a) => s + (a.tamanho ?? 0), 0);
    console.log(`\n${bucket}: ${origem.length} arquivos, ${(total / 1024 / 1024).toFixed(1)} MB no projeto antigo`);
    if (!COPIAR) continue;

    await garantirBucket(bucket);
    const destino = new Map((await listarTudo(novo, bucket)).map((a) => [a.caminho, a.tamanho]));
    let copiados = 0, pulados = 0;
    for (const [i, a] of origem.entries()) {
      if (PULAR_EXISTENTES && destino.has(a.caminho) && destino.get(a.caminho) === a.tamanho) { pulados++; continue; }
      const { data: blob, error: e1 } = await antigo.storage.from(bucket).download(a.caminho);
      if (e1) { erros++; console.error(`  ERRO ao baixar ${nomeNoLog(bucket, a.caminho, i)}: ${e1.message}`); continue; }
      const { error: e2 } = await novo.storage.from(bucket).upload(a.caminho, blob, {
        upsert: true, contentType: a.tipo || blob.type || undefined,
      });
      if (e2) { erros++; console.error(`  ERRO ao enviar ${nomeNoLog(bucket, a.caminho, i)}: ${e2.message}`); continue; }
      copiados++;
      if (copiados % 50 === 0) console.log(`  ${copiados} copiados...`);
    }
    const final = await listarTudo(novo, bucket);
    console.log(`  copiados ${copiados}, pulados ${pulados}; no novo agora: ${final.length} de ${origem.length}`);
    if (final.length < origem.length) erros++;
  }
  if (!COPIAR) console.log('\nSó contei. Para copiar, rode de novo com --copiar.');
  if (erros) { console.error(`\nTerminou com ${erros} problema(s). Rode de novo para tentar os que faltaram.`); process.exit(1); }
  console.log('\nPronto.');
}

main().catch((e) => { console.error(e.message); process.exit(1); });
