#!/usr/bin/env bash
# Backup do banco do SorriGo (todas as clínicas), criptografado, para guardar fora do Supabase.
# O plano gratuito do Supabase não faz backup sozinho (docs/BACKUP-E-REGIAO.md).
#
# Uso (no seu computador, não na Vercel):
#   export SUPABASE_DB_URL='postgresql://postgres.<ref>:<senha>@<host>:5432/postgres'   # Supabase → Connect → Session pooler
#   export BACKUP_SENHA='uma senha longa, guardada no seu gerenciador de senhas'
#   scripts/backup-banco.sh [pasta-de-destino]
#
# Precisa de: pg_dump (mesma versão principal do Postgres do projeto) e gpg.
# Gera <pasta>/sorrigo-AAAA-MM-DD-HHMM.sql.gpg (AES-256) e apaga os backups com mais de
# BACKUP_DIAS dias (padrão 35). O arquivo tem dados de saúde: guarde em disco criptografado
# e nunca em pasta compartilhada sem senha. Fotos e exames (Storage) não entram aqui:
# use o backup por clínica do painel do desenvolvedor.
#
# Para agendar (ex.: todo dia às 23h, no macOS/Linux): crontab -e e acrescente
#   0 23 * * * SUPABASE_DB_URL=... BACKUP_SENHA=... /caminho/scripts/backup-banco.sh /caminho/backups >> /caminho/backups/log.txt 2>&1
#
# Restaurar (num projeto de teste primeiro):
#   gpg --decrypt sorrigo-....sql.gpg | psql "$URL_DO_PROJETO_DE_TESTE"
set -euo pipefail

destino="${1:-./backups}"
dias="${BACKUP_DIAS:-35}"

: "${SUPABASE_DB_URL:?Defina SUPABASE_DB_URL (string de conexão do Postgres do Supabase).}"
: "${BACKUP_SENHA:?Defina BACKUP_SENHA (senha que criptografa o arquivo).}"
command -v pg_dump >/dev/null || { echo "pg_dump não encontrado (instale o cliente do PostgreSQL)." >&2; exit 1; }
command -v gpg >/dev/null || { echo "gpg não encontrado." >&2; exit 1; }

mkdir -p "$destino"
chmod 700 "$destino"
arquivo="$destino/sorrigo-$(date +%Y-%m-%d-%H%M).sql.gpg"
temporario="$arquivo.parcial"
trap 'rm -f "$temporario"' EXIT

# Esquemas com dados do app e os usuários (auth). Sem dono/privilégios, para restaurar em outro projeto.
pg_dump "$SUPABASE_DB_URL" \
  --schema=public --schema=auth --schema=storage \
  --no-owner --no-privileges --quote-all-identifiers \
  | gpg --batch --yes --pinentry-mode loopback --symmetric --cipher-algo AES256 \
        --passphrase-fd 3 3<<<"$BACKUP_SENHA" \
        --output "$temporario"

# Confere que o arquivo abre e não está vazio antes de considerar o backup feito.
# (o SIGPIPE do gpg ao cortar a saída não conta: só o primeiro byte importa)
primeiro=$(gpg --batch --quiet --pinentry-mode loopback --decrypt --passphrase-fd 3 3<<<"$BACKUP_SENHA" "$temporario" 2>/dev/null | head -c 1 | wc -c || true)
[ "${primeiro// /}" = "1" ] || { echo "Backup gerado vazio ou ilegível." >&2; exit 1; }

mv "$temporario" "$arquivo"
chmod 600 "$arquivo"
echo "Backup salvo: $arquivo ($(du -h "$arquivo" | cut -f1))"

find "$destino" -name 'sorrigo-*.sql.gpg' -type f -mtime +"$dias" -print -delete
