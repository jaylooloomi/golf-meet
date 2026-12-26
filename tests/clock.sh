#!/bin/sh
# Inject 24 hourly cohorts into an isolated rehearsal database.
set -eu
docker compose exec -T db sh -ec '
 name=clock_$(date +%s)
 createdb -U postgres "$name"
 pg_dump -Fc -U postgres -s postgres | pg_restore --exit-on-error --no-owner -U postgres -d "$name"
 psql -v ON_ERROR_STOP=1 -U postgres -d "$name"
 dropdb -U postgres "$name"
' <<'SQL'
insert into orders(owner,course,player,status,day,deadline)
 select 'guest','clock','clock'||i,'hold',current_date+1,now()+(i-12)*interval '1 hour'+interval '15 minutes' from generate_series(0,23) i;
update orders set status='expired' where status='hold' and deadline<=now();
do $$ begin
if (select count(*) from orders where status='expired')<>12 or (select count(*) from orders where status='hold')<>12 then raise exception 'expiry mismatch';end if;
end $$;
update orders set status='expired' where status='hold' and deadline<=now()+interval '12 hours';
do $$ begin
if (select count(*) from orders where status='expired')<>24 then raise exception 'expiry mismatch';end if;
end $$;
SQL
