#!/usr/bin/env bash
# Usage: PGSERVICEFILE=/secure/services PGPASSFILE=/secure/pgpass bash ops/vps/backup.sh /new/private/path
set -euo pipefail
umask 077
: "${PGSERVICEFILE:?}" "${PGPASSFILE:?}" "${1:?new absolute output directory required}"
[[ $1 = /* ]]
mkdir -m 700 -- "$1"
cd -- "$1"
export PGSERVICE=lm_source PGOPTIONS='-c default_transaction_read_only=on'
psql -XAt -v ON_ERROR_STOP=1 -c "SELECT current_setting('server_version'),current_setting('server_encoding'),datcollate,datctype,current_setting('transaction_read_only') FROM pg_database WHERE datname=current_database()" > source.txt
grep -q '|on$' source.txt
pg_dump --format=custom --lock-wait-timeout=30s --file=full.dump
pg_restore --list full.dump > catalog.txt
# Derive all exports from one consistent archive. Only full.dump is restored.
pg_restore --schema-only --file=schema.sql full.dump
pg_restore --data-only --file=data.sql full.dump
pg_restore --data-only --schema=public --table=_prisma_migrations --file=history.sql full.dump
grep -q 'COPY public._prisma_migrations' history.sql
sha256sum full.dump schema.sql data.sql history.sql catalog.txt source.txt > SHA256SUMS
sha256sum --check SHA256SUMS
