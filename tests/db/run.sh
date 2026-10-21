#!/usr/bin/env bash
# Schema security & behavior tests against a throwaway plain Postgres (15+).
# Uses standard PG* env vars. Example with Docker:
#   docker run --rm -d --name vcl-pg -p 5433:5432 -e POSTGRES_HOST_AUTH_METHOD=trust postgres:16
#   PGHOST=localhost PGPORT=5433 PGUSER=postgres tests/db/run.sh
# Creates and drops a database named vcl_test. Do not point this at Supabase.
set -euo pipefail
cd "$(dirname "$0")"
psql -X -q -d postgres -c "drop database if exists vcl_test" -c "create database vcl_test"
psql -X -q -v ON_ERROR_STOP=1 -d vcl_test -f supabase_stub.sql >/dev/null
sed -E '/create extension if not exists pg_(cron|net)/d' ../../supabase/schema.sql \
  | psql -X -q -v ON_ERROR_STOP=1 -d vcl_test >/dev/null
out=$( { psql -X -d vcl_test -f security_test.sql 2>&1; bash concurrency_test.sh 2>&1; } )
echo "$out" | grep -E 'PASS|FAIL|ERROR|error:' | sed -E 's/^psql:[^:]*:[0-9]+: //; s/^NOTICE:  //'
if echo "$out" | grep -qE 'FAIL|ERROR|error:'; then echo "❌ failures"; exit 1; fi
echo "✅ all schema tests passed"
