#!/bin/sh
# Stage a snapshot for a separate storage target. No external writes by default.
set -eu
umask 077
target=${BACKUP_DIR:?Choose an independent mounted backup directory}
mkdir -p "$target"
stamp=$(date -u +%Y%m%dT%H%M%SZ)
file="$target/club-$stamp.dump"
docker compose exec -T db pg_dump -Fc -U postgres postgres >"$file.pending"
docker compose exec -T db pg_restore -l <"$file.pending" >/dev/null
mv "$file.pending" "$file"
sha256sum "$file" >"$file.sha256"
sha256sum -c "$file.sha256"
