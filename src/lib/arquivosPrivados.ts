'use client';

import { useEffect, useState } from 'react';
import { aoTrocarDeUsuario, supabase } from '@/lib/supabase';

// Os buckets de fotos e exames são privados: o endereço gravado no banco
// (".../storage/v1/object/public/<bucket>/<caminho>") não abre mais sozinho.
// Para exibir, geramos um link temporário assinado, válido por 1 hora,
// que só a equipe logada consegue criar.

const BUCKETS_PRIVADOS = ['fotos_pacientes', 'exames'];
const VALIDADE_SEGUNDOS = 60 * 60;
// Renova antes de expirar, para não entregar um link prestes a vencer.
const MARGEM_MS = 5 * 60 * 1000;

type Arquivo = { bucket: string; caminho: string };

export function arquivoDoStorage(url: string | null | undefined): Arquivo | null {
  if (!url) return null;
  const m = url.match(/\/storage\/v1\/object\/(?:public|sign|authenticated)\/([^/]+)\/([^?#]+)/);
  if (!m || !BUCKETS_PRIVADOS.includes(m[1])) return null;
  return { bucket: m[1], caminho: decodeURIComponent(m[2]) };
}

const cache = new Map<string, { url: string; expiraEm: number }>();
const pendentes = new Map<string, Promise<string | null>>();
const MAX_LINKS_EM_CACHE = 1000;

aoTrocarDeUsuario(() => {
  cache.clear();
  pendentes.clear();
});

// Sem limite o cache só crescia (um link por foto/exame já visto na sessão).
function guardarLink(chave: string, url: string) {
  if (cache.size >= MAX_LINKS_EM_CACHE) {
    const agora = Date.now();
    for (const [k, v] of cache) if (v.expiraEm <= agora) cache.delete(k);
    // Ainda cheio: descarta os mais antigos (o Map guarda na ordem de inserção).
    for (const k of cache.keys()) {
      if (cache.size < MAX_LINKS_EM_CACHE) break;
      cache.delete(k);
    }
  }
  cache.set(chave, { url, expiraEm: Date.now() + VALIDADE_SEGUNDOS * 1000 });
}

// Junta os pedidos feitos no mesmo instante (ex.: lista de 262 pacientes)
// em uma chamada por bucket.
let fila: { bucket: string; caminho: string; resolver: (u: string | null) => void }[] = [];
let agendado = false;

async function processarFila() {
  const itens = fila;
  fila = [];
  agendado = false;
  const porBucket = new Map<string, typeof itens>();
  for (const i of itens) porBucket.set(i.bucket, [...(porBucket.get(i.bucket) ?? []), i]);

  for (const [bucket, lista] of porBucket) {
    const caminhos = [...new Set(lista.map((i) => i.caminho))];
    const { data, error } = await supabase.storage
      .from(bucket)
      .createSignedUrls(caminhos, VALIDADE_SEGUNDOS);
    const mapa = new Map<string, string>();
    if (error) console.error('Erro ao gerar links dos arquivos', error);
    for (const d of data ?? []) if (d.signedUrl && d.path) mapa.set(d.path, d.signedUrl);
    for (const i of lista) i.resolver(mapa.get(i.caminho) ?? null);
  }
}

function pedirAssinatura(bucket: string, caminho: string) {
  return new Promise<string | null>((resolver) => {
    fila.push({ bucket, caminho, resolver });
    if (!agendado) {
      agendado = true;
      setTimeout(processarFila, 0);
    }
  });
}

// Devolve um link que abre o arquivo. Endereços que não são dos buckets
// privados (ex.: blob: de pré-visualização, links externos) voltam como estão.
export async function urlAssinada(url: string | null | undefined): Promise<string | null> {
  if (!url) return null;
  const arquivo = arquivoDoStorage(url);
  if (!arquivo) return url;

  const chave = `${arquivo.bucket}/${arquivo.caminho}`;
  const salvo = cache.get(chave);
  if (salvo && salvo.expiraEm - MARGEM_MS > Date.now()) return salvo.url;

  const emAndamento = pendentes.get(chave);
  if (emAndamento) return emAndamento;

  const promessa = pedirAssinatura(arquivo.bucket, arquivo.caminho).then((assinada) => {
    pendentes.delete(chave);
    if (assinada) guardarLink(chave, assinada);
    return assinada;
  });
  pendentes.set(chave, promessa);
  return promessa;
}

// Para usar em componentes: devolve null enquanto o link é gerado.
export function useUrlAssinada(url: string | null | undefined): string | null {
  const imediato = url && !arquivoDoStorage(url) ? url : null;
  const [resolvido, setResolvido] = useState<{ de: string; para: string | null } | null>(null);

  useEffect(() => {
    if (!url || imediato) return;
    let ativo = true;
    urlAssinada(url).then((assinada) => {
      if (ativo) setResolvido({ de: url, para: assinada });
    });
    return () => {
      ativo = false;
    };
  }, [url, imediato]);

  if (imediato) return imediato;
  return resolvido && resolvido.de === url ? resolvido.para : null;
}
