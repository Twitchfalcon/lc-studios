#!/usr/bin/env bash
# Recria o banco local de teste e aplica stubs + migrações reais.
set -euo pipefail
DIR="$(cd "$(dirname "$0")/.." && pwd)"
PSQL="psql -v ON_ERROR_STOP=1 -q -h ${PGHOST:-/tmp} -p ${PGPORT:-54329} -U postgres"
$PSQL -d postgres -c "drop database if exists lc_test with (force)" -c "create database lc_test"
$PSQL -d lc_test -f "$DIR/tests/supabase_stubs.sql"
for f in "$DIR"/migrations/*.sql; do
  sed -E '/create extension if not exists (pg_cron|pg_net);/d' "$f" | $PSQL -d lc_test
done
echo "ok: banco lc_test pronto"
