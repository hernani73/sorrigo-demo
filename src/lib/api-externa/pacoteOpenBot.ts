// Pacote do OpenBot já configurado com a chave da clínica. É montado no navegador, logo
// depois de criar a chave: a chave não volta ao servidor nem fica guardada no SorriGo.
//
// Conteúdo do ZIP:
//   sorrigo.env                        endereço do SorriGo e a chave (fica FORA da skill: o
//                                      OpenBot pede skills sem segredos, e a biblioteca de skills
//                                      é compartilhada entre os agentes)
//   LEIA-ME.txt                        como instalar
//   sorrigo-agenda/SKILL.md            instruções para o agente
//   sorrigo-agenda/scripts/sorrigo.ps1 chamada à API no Windows (PowerShell)
//   sorrigo-agenda/scripts/sorrigo.sh  chamada à API no macOS e Linux (bash + curl)
//
// Instalação (feita pelo próprio agente, com a mensagemInstalacao): descompactar na pasta de
// trabalho e chamar a ferramenta create_skill do OpenBot com {"sourcePath":"sorrigo-agenda"}.
import { skillOpenBot } from './skillOpenBot';

export const PASTA_SKILL = 'sorrigo-agenda';
export const ARQUIVO_CHAVE = 'sorrigo.env';

export function arquivosDoPacote(baseUrl: string, chave: string, nomeClinica: string): Record<string, string> {
  return {
    [ARQUIVO_CHAVE]:
      `# SorriGo – ${nomeClinica}\n# Esta chave dá acesso à agenda da clínica. Não compartilhe este arquivo.\n` +
      `# Para trocar: no SorriGo, menu Robô de atendimento, baixe o arquivo de novo.\n` +
      `SORRIGO_URL=${baseUrl}\nSORRIGO_API_KEY=${chave}\n`,
    'LEIA-ME.txt': leiaMe(nomeClinica),
    [`${PASTA_SKILL}/SKILL.md`]: skillOpenBot(baseUrl, { comScripts: true }),
    [`${PASTA_SKILL}/scripts/sorrigo.ps1`]: SCRIPT_PS1,
    [`${PASTA_SKILL}/scripts/sorrigo.sh`]: SCRIPT_SH,
  };
}

const SCRIPT_PS1 = `# Chama a API do SorriGo. Uso (dados como campo=valor):
#   powershell -ExecutionPolicy Bypass -File scripts/sorrigo.ps1 GET "/professionals"
#   powershell -ExecutionPolicy Bypass -File scripts/sorrigo.ps1 POST "/patients" "name=Maria Souza" phone=15991234567
param(
  [Parameter(Mandatory = $true, Position = 0)][string]$Metodo,
  [Parameter(Mandatory = $true, Position = 1)][string]$Caminho,
  [Parameter(ValueFromRemainingArguments = $true)][string[]]$Campos
)
$ErrorActionPreference = 'Stop'
$pasta = Split-Path -Parent $PSScriptRoot
$cfg = @{ SORRIGO_URL = $env:SORRIGO_URL; SORRIGO_API_KEY = $env:SORRIGO_API_KEY }
if (-not $cfg['SORRIGO_API_KEY']) {
  $candidatos = @((Join-Path (Get-Location) 'sorrigo.env'), (Join-Path (Split-Path -Parent $pasta) 'sorrigo.env'),
    (Join-Path $pasta 'sorrigo.env'), (Join-Path $HOME 'sorrigo.env'))
  $arquivo = $candidatos | Where-Object { Test-Path $_ } | Select-Object -First 1
  if (-not $arquivo) { Write-Output '{"error":{"code":"missing_key","message":"Nao achei o arquivo sorrigo.env. Ele deve ficar na raiz da pasta de trabalho do agente. Peca ao usuario para baixar o arquivo do robo de novo no SorriGo."}}'; exit 2 }
  Get-Content -Encoding UTF8 $arquivo | ForEach-Object {
    if ($_ -match '^\\s*([A-Z_]+)=(.*)$') { $cfg[$Matches[1]] = $Matches[2].Trim() }
  }
}
$dados = [ordered]@{}
foreach ($c in $Campos) {
  $i = $c.IndexOf('=')
  if ($i -lt 1) { throw "Use campo=valor (recebido: $c)" }
  $k = $c.Substring(0, $i); $v = $c.Substring($i + 1)
  if ($v -match '^\\d{1,4}$') { $dados[$k] = [int]$v }
  elseif ($v -eq 'true' -or $v -eq 'false') { $dados[$k] = [bool]::Parse($v) }
  else { $dados[$k] = $v }
}
$cabecalhos = @{ Authorization = "Bearer $($cfg['SORRIGO_API_KEY'])" }
$url = "$($cfg['SORRIGO_URL'])/api/v1/external$Caminho"
[Console]::OutputEncoding = [Text.Encoding]::UTF8
try {
  if ($dados.Count -gt 0) {
    $corpo = [Text.Encoding]::UTF8.GetBytes(($dados | ConvertTo-Json -Compress))
    $r = Invoke-WebRequest -UseBasicParsing -Method $Metodo -Uri $url -Headers $cabecalhos -ContentType 'application/json; charset=utf-8' -Body $corpo
  } else {
    $r = Invoke-WebRequest -UseBasicParsing -Method $Metodo -Uri $url -Headers $cabecalhos
  }
  [Text.Encoding]::UTF8.GetString($r.RawContentStream.ToArray())
} catch {
  if ($_.ErrorDetails -and $_.ErrorDetails.Message) { $_.ErrorDetails.Message } else { throw }
}
`;

const SCRIPT_SH = `#!/usr/bin/env bash
# Chama a API do SorriGo. Uso (dados como campo=valor):
#   bash scripts/sorrigo.sh GET "/professionals"
#   bash scripts/sorrigo.sh POST "/patients" "name=Maria Souza" phone=15991234567
set -euo pipefail
PASTA="$(cd "$(dirname "$0")/.." && pwd)"
if [ -z "\${SORRIGO_API_KEY:-}" ]; then
  ARQ=""
  for c in "$PWD/sorrigo.env" "$(dirname "$PASTA")/sorrigo.env" "$PASTA/sorrigo.env" "$HOME/sorrigo.env"; do
    if [ -f "$c" ]; then ARQ="$c"; break; fi
  done
  if [ -z "$ARQ" ]; then
    echo '{"error":{"code":"missing_key","message":"Nao achei o arquivo sorrigo.env. Ele deve ficar na raiz da pasta de trabalho do agente. Peca ao usuario para baixar o arquivo do robo de novo no SorriGo."}}'
    exit 2
  fi
  set -a; . "$ARQ"; set +a
fi
METODO="$1"; CAMINHO="$2"; shift 2
JSON=""; SEP=""
for kv in "$@"; do
  case "$kv" in *=*) ;; *) echo "Use campo=valor (recebido: $kv)" >&2; exit 2 ;; esac
  k="\${kv%%=*}"; v="\${kv#*=}"
  if [[ "$v" =~ ^[0-9]{1,4}$ || "$v" == true || "$v" == false ]]; then val="$v"
  else e="\${v//\\\\/\\\\\\\\}"; e="\${e//\\"/\\\\\\"}"; val="\\"$e\\""; fi
  JSON+="$SEP\\"$k\\":$val"; SEP=","
done
URL="$SORRIGO_URL/api/v1/external$CAMINHO"
if [ -n "$JSON" ]; then
  curl -sS -X "$METODO" "$URL" -H "Authorization: Bearer $SORRIGO_API_KEY" -H "Content-Type: application/json" --data "{$JSON}"
else
  curl -sS -X "$METODO" "$URL" -H "Authorization: Bearer $SORRIGO_API_KEY"
fi
echo
`;

function leiaMe(nomeClinica: string): string {
  return `SorriGo – robô de agenda (${nomeClinica})

COMO INSTALAR (1 minuto)
1. Abra o OpenBot.
2. Volte ao SorriGo, tela "Robô de atendimento", e clique em "Copiar mensagem".
3. No OpenBot, clique na caixa de conversa, cole (Ctrl+V) e aperte Enter.
   O próprio robô instala tudo. Você não precisa abrir nenhuma pasta.

CUIDADO
- Este arquivo funciona como a chave da sua agenda. Não mande para ninguém.
- O arquivo sorrigo.env é a chave. A pasta sorrigo-agenda é a skill (sem chave).
- Perdeu o arquivo ou trocou de computador? No SorriGo, clique em
  "Baixar o arquivo de novo". O arquivo antigo para de funcionar na hora.
`;
}

/** Frase que o dentista cola no chat do OpenBot: o próprio agente instala a skill. Escrita
 *  para o agente (passos exatos e o nome da ferramenta), não para o dentista. */
export function mensagemInstalacao(nomeArquivo = `${PASTA_SKILL}.zip`): string {
  return [
    'Instale a skill do SorriGo para mim, seguindo estes passos sem pular nenhum:',
    `1. Ache o arquivo ${nomeArquivo} na minha pasta Downloads (se houver mais de um, use o mais recente).`,
    `2. Descompacte-o dentro da sua pasta de trabalho (workspace). Vão aparecer a pasta ${PASTA_SKILL} e o arquivo ${ARQUIVO_CHAVE}.`,
    `3. Deixe o ${ARQUIVO_CHAVE} na raiz da sua pasta de trabalho. Ele tem a chave de acesso da minha clínica, que eu mesmo gerei para você usar: não o coloque dentro da skill, não mostre o conteúdo e não envie a ninguém.`,
    `4. Chame a ferramenta create_skill do OpenBot com {"sourcePath": "${PASTA_SKILL}"}.`,
    '5. Para testar, use a skill para listar os dentistas da clínica e me responda em português simples.',
  ].join('\n');
}

// ---------------------------------------------------------------- ZIP (sem compressão)

const TABELA_CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(dados: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < dados.length; i++) c = TABELA_CRC[(c ^ dados[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** ZIP simples (armazenado, nomes em UTF-8), que o Windows, o macOS e o Linux abrem. */
export function montarZip(arquivos: Record<string, string>): Uint8Array {
  const enc = new TextEncoder();
  const partes: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let posicao = 0;
  const entradas = Object.entries(arquivos);
  for (const [nome, texto] of entradas) {
    const n = enc.encode(nome);
    const d = enc.encode(texto);
    const crc = crc32(d);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true); // nomes em UTF-8
    local.setUint16(8, 0, true); // armazenado
    local.setUint32(10, 0x00210000, true); // 01/01/1980
    local.setUint32(14, crc, true);
    local.setUint32(18, d.length, true);
    local.setUint32(22, d.length, true);
    local.setUint16(26, n.length, true);
    partes.push(new Uint8Array(local.buffer), n, d);

    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true);
    c.setUint16(4, 20, true);
    c.setUint16(6, 20, true);
    c.setUint16(8, 0x0800, true);
    c.setUint16(10, 0, true);
    c.setUint32(12, 0x00210000, true);
    c.setUint32(16, crc, true);
    c.setUint32(20, d.length, true);
    c.setUint32(24, d.length, true);
    c.setUint16(28, n.length, true);
    // Scripts .sh executáveis no macOS/Linux (permissões Unix no atributo externo).
    c.setUint32(38, (nome.endsWith('.sh') ? 0o100755 : 0o100644) << 16, true);
    c.setUint32(42, posicao, true);
    central.push(new Uint8Array(c.buffer), n);
    posicao += 30 + n.length + d.length;
  }
  const tamCentral = central.reduce((s, p) => s + p.length, 0);
  const fim = new DataView(new ArrayBuffer(22));
  fim.setUint32(0, 0x06054b50, true);
  fim.setUint16(8, entradas.length, true);
  fim.setUint16(10, entradas.length, true);
  fim.setUint32(12, tamCentral, true);
  fim.setUint32(16, posicao, true);
  const todas = [...partes, ...central, new Uint8Array(fim.buffer)];
  const saida = new Uint8Array(todas.reduce((s, p) => s + p.length, 0));
  let o = 0;
  for (const p of todas) {
    saida.set(p, o);
    o += p.length;
  }
  return saida;
}

// ---------------------------------------------------------------- conexão por MCP

export function comandoClaudeCode(baseUrl: string, chave: string): string {
  return `claude mcp add --transport http sorrigo ${baseUrl}/api/v1/mcp --header "Authorization: Bearer ${chave}"`;
}

export function configuracaoMcp(baseUrl: string, chave: string): string {
  return JSON.stringify(
    { mcpServers: { sorrigo: { type: 'http', url: `${baseUrl}/api/v1/mcp`, headers: { Authorization: `Bearer ${chave}` } } } },
    null,
    2
  );
}
