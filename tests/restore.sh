#!/bin/sh
set -eu
docker compose exec -T db sh -ec '
  name=restore_$(date +%s)
  createdb -U postgres "$name"
  pg_dump -U postgres -Fc postgres | pg_restore --exit-on-error --no-owner -U postgres -d "$name"
  for t in members orders players posts media events; do
    q="select count(*) from $t"
    before=$(psql -U postgres -Atc "$q")
    restored=$(psql -U postgres -d "$name" -Atc "$q")
    test "$before" = "$restored"
    echo "$t $before PASS"
  done
  dropdb -U postgres "$name"
'
