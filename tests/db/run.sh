#!/usr/bin/env bash
# Schema security & behavior tests against a throwaway plain Postgres (15+).
# Uses standard PG* env vars. Example with Docker:
#   docker run --rm -d --name vcl-pg -p 5433:5432 -e POSTGRES_HOST_AUTH_METHOD=trust postgres:16
#   PGHOST=localhost PGPORT=5433 PGUSER=postgres tests/db/run.sh
# Creates and drops databases named vcl_test and vcl_mig. Do not point this at Supabase.
set -euo pipefail
cd "$(dirname "$0")"

# Build a database from stub + SQL on stdin.
build() {
  psql -X -q -d postgres -c "drop database if exists $1" -c "create database $1" 2>/dev/null
  psql -X -q -v ON_ERROR_STOP=1 -d "$1" -f supabase_stub.sql >/dev/null 2>&1
  sed -E '/create extension if not exists pg_(cron|net)/d' | psql -X -q -v ON_ERROR_STOP=1 -d "$1" >/dev/null
}
build vcl_test < ../../supabase/schema.sql
cat ../../supabase/migrations/*.sql | build vcl_mig

# schema.sql and the migrations must describe the same schema.
if diff <(psql -X -q -d vcl_test -f fingerprint.sql) <(psql -X -q -d vcl_mig -f fingerprint.sql) > /tmp/vcl_schema_drift.diff; then
  parity="PASS: supabase/schema.sql matches supabase/migrations/"
else
  parity="FAIL: schema.sql and migrations differ (< schema.sql, > migrations):
$(head -40 /tmp/vcl_schema_drift.diff)"
fi

out=$( { echo "$parity"
         for t in security_test.sql ghost_test.sql daily_test.sql challenge_test.sql trainer_test.sql stats_test.sql premium_test.sql; do psql -X -d vcl_test -f "$t" 2>&1; done
         bash concurrency_test.sh 2>&1; } )
echo "$out" | grep -E 'PASS|FAIL|ERROR|error:|^[<>] ' | sed -E 's/^psql:[^:]*:[0-9]+: //; s/^NOTICE:  //'
if echo "$out" | grep -qE 'FAIL|ERROR|error:'; then echo "❌ failures"; exit 1; fi
echo "✅ all schema tests passed"
