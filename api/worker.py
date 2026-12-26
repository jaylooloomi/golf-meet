from main import db
from club import cache
import time

while True:
    with db() as c:
        c.execute(
            "update orders set status='expired' where status='hold' and deadline<=now()"
        )
        c.execute("delete from sessions where expires<=now()")
        for m in c.execute(
            "select * from inbox where not sent order by id limit 100 for update skip locked"
        ).fetchall():
            cache.publish("club:" + m["recipient"], "refresh")
            c.execute("update inbox set sent=true where id=%s", (m["id"],))
    time.sleep(1)
