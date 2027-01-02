#!/bin/sh
# Two non-overlapping bookings for one player on one day must not stop the API from starting again.
set -eu
sql() { docker compose exec -T db psql -v ON_ERROR_STOP=1 -U postgres -q -c "$1"; }
cleanup() {
  sql "delete from orders where course='restart-check'; delete from inbox where body like '% · restart-check · %'"
}
trap cleanup EXIT
sql "insert into orders(owner,course,player,status,day,tee,holes) values
 ('guest','restart-check','restart-check','paid','2099-01-01','07:00',9),
 ('guest','restart-check','restart-check','paid','2099-01-01','14:00',9)"
docker compose restart api
docker compose up --wait -d api
echo "restart with two same-day bookings PASS"
