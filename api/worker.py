from main import db
from club import cache
import time

while True:
    with db() as c:
        c.execute(
            "update orders set status='expired' where status='hold' and deadline<=now()"
        )
        c.execute("delete from sessions where expires<=now()")
        c.execute("delete from assets where expires<=now()")
        c.execute("delete from deliveries where created<now()-interval '30 days'")
        for m in c.execute(
            "select * from inbox where not sent order by id limit 100 for update skip locked"
        ).fetchall():
            c.execute(
                "insert into deliveries(recipient,channel,body) select %s,ch,%s from unnest(array['LINE','Email','Web Push']) ch",
                (m["recipient"], m["body"]),
            )
            cache.publish("club:" + m["recipient"], "refresh")
            c.execute("update inbox set sent=true where id=%s", (m["id"],))
    time.sleep(1)
