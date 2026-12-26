#!/bin/bash
set -eu
work=$(mktemp -d)
echo "Logs $work"
pids=()
export START_DAY=$(docker compose exec -T db psql -U postgres -Atc "select greatest(current_date+10,max(day)+1) from orders")
for i in 0 1 2 3; do
 python tests/trial.py $((25*(i+1))) $((25*i+1)) >"$work/$i.log" 2>&1 &
 pids+=($!)
done
rc=0
for pid in "${pids[@]}"; do wait "$pid" || rc=1; done
if [ "$rc" != 0 ]; then tail -n 10 "$work"/*.log; exit 1; fi
cat "$work"/*.log >"$work/results"
test "$(grep -c ' PASS ' "$work/results")" = 100
cat "$work/results"
