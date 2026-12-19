#!/bin/sh
# Compares and times the seven statements of issue #772 before and after the per-table rewrite, on a database that
# has the migrated seed data plus synthetic-benchmark.sql loaded. Usage: sh compare.sh <benchmark id printed by
# synthetic-benchmark.sql> <psql connection args...>, e.g. sh compare.sh 405cffc2-... -h /tmp -p 55432 -U benchmarks -d bench772
# Writes to the database: adds the suite 00000000-0000-0000-0000-000000000772 (holding the benchmark) if it is
# missing. Leaves the statements (<name>_old.sql, <name>_new.sql, <name>_cmp.sql) in a new temporary folder, printed
# at the end.
set -eu
B=$1; shift
DIR=$(cd "$(dirname "$0")" && pwd); OUT=$(mktemp -d)
q() { psql -At "$@"; }
SU=00000000-0000-0000-0000-000000000772
q "$@" -c "INSERT INTO suites (id, name, description, setup, benchmark_ids) SELECT '$SU', 'Suite772', '', 'CAMPAIGN', ARRAY['$B'::uuid] WHERE NOT EXISTS (SELECT 1 FROM suites WHERE id = '$SU')" >/dev/null
T1=$(q "$@" -c "SELECT test_ids[1] FROM benchmarks WHERE id = '$B'")
{
  echo "B=$B"; echo "SU=$SU"
  echo "SUB1=$(q "$@" -c "SELECT id FROM submissions WHERE benchmark_id = '$B' AND name = 'sub1'")"
  echo "SUBS=$(q "$@" -c "SELECT string_agg(id::text, ',') FROM submissions WHERE benchmark_id = '$B'")"
  echo "TS=$(q "$@" -c "SELECT array_to_string(test_ids, ',') FROM benchmarks WHERE id = '$B'")"
  echo "SC1=$(q "$@" -c "SELECT array_to_string(scenario_ids, ',') FROM tests WHERE id = '$T1'")"
} > "$OUT/ids"
python3 "$DIR/statements.py" "$OUT/ids" "$OUT"
for k in leaderboard campaign-item campaign submission submission-1 test scenario check-validity; do
  echo "== $k: equal per column"; q "$@" -F ' ' -f "$OUT/${k}_cmp.sql"
  for v in old new; do
    printf '%s ms:' "$v"
    for i in 1 2 3; do (printf '%s\n' '\timing on' '\o /dev/null'; cat "$OUT/${k}_$v.sql") | psql -q "$@" | sed -n 's/^Time: \([0-9.]*\) ms.*/ \1/p' | tr -d '\n'; done; echo
  done
done
echo "statements in $OUT"
