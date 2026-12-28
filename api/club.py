from redis import Redis
from fastapi import HTTPException, Request, Response, WebSocket
from minio import Minio
from PIL import Image, ImageOps
import secrets, io, os, asyncio
from pathlib import Path

cache = Redis(host="redis", decode_responses=True)
store = Minio(
    "storage:9000",
    access_key="pairing",
    secret_key=os.environ.get("MEDIA_KEY", "sandboxMedia2026"),
    secure=False,
)


def migrate(c, user):
    c.execute(Path("club.sql").read_text())
    for j, name in enumerate(
        "Ivy Kai Naomi Ryan Belle Sean Yuki Daniel Claire Alex Joy Leo".split()
    ):
        if c.execute("select 1 from members where name=%s", (name,)).fetchone():
            continue
        user(c, name, "ClubDemo88", "player")
        c.execute(
            "insert into players(name,pic,area,bio,years,approved,course,language) values(%s,%s,%s,%s,%s,true,%s,%s)",
            (
                name,
                j + 4,
                ["桃園", "台北", "新北"][j % 3],
                [
                    "穩定快打｜享受清晨的第一組。",
                    "新手友善｜一起讀果嶺，慢慢找到節奏。",
                    "輕鬆聊天｜最愛傍晚的後九洞。",
                ][j // 4],
                3 + j,
                ["桃園", "台北", "林口"][j % 3],
                ["中文", "中文、英文", "中文、日文"][j % 3],
            ),
        )
        if j < 3:
            c.execute(
                "insert into posts(author,body) values(%s,%s)",
                (
                    name,
                    [
                        "今天的早場剛好趕上日出，前九洞一路順風。",
                        "第一次下場，可以從九洞開始。",
                        "林口風大，今天特別留意旗子的方向。",
                    ][j],
                ),
            )


def ensure(ok):
    if not ok:
        raise HTTPException(409, "請確認權限與輸入資料")


def throttle(key, limit):
    count = cache.incr(key)
    if count == 1:
        cache.expire(key, 60)
    if count > limit:
        raise HTTPException(429, "請稍後再試")


def otp(name, kind):
    key = "otp:" + kind + ":" + name
    throttle("limit:" + key, 5)
    code = f"{secrets.randbelow(1000000):06}"
    cache.set(key, code, ex=300)
    return code


def verify(name, kind, code):
    ensure(cache.getdel("otp:" + kind + ":" + name) == code and bool(code))


def state(c, n, admin):
    return dict(
        account=c.execute(
            "select tier,verified,mfa from members where name=%s", (n,)
        ).fetchone(),
        favorites=[
            r["player"]
            for r in c.execute("select player from favs where actor=%s", (n,))
        ],
        posts=c.execute(
            "select p.id,p.author,p.body,p.created,q.photo,q.pic from posts p join players q on q.name=p.author where q.visible and q.approved order by p.id desc limit 40"
        ).fetchall(),
        inbox=(
            c.execute(
                "select * from inbox where recipient=%s order by id desc limit 30", (n,)
            ).fetchall()
            if n
            else []
        ),
        reports=(
            c.execute("select * from reports where not closed").fetchall()
            if admin
            else []
        ),
        chats=(
            c.execute(
                "select m.id,m.booking,m.body,m.created,m.seen,m.author=%s as mine from chats m join orders o on o.id=m.booking where %s in(o.owner,o.player) and o.status in ('paid','done') order by m.id desc limit 150",
                (n, n),
            ).fetchall()
            if n
            else []
        ),
    )


def action(c, n, role, a, d, val, num):
    if a == "favorite":
        p = val("player")
        ensure(
            c.execute(
                "select 1 from players where approved and visible and name=%s", (p,)
            ).fetchone()
        )
        if d.get("on") is True:
            c.execute("insert into favs values(%s,%s) on conflict do nothing", (n, p))
        else:
            c.execute("delete from favs where actor=%s and player=%s", (n, p))
    elif a == "tier":
        ensure(val("tier") in ("Member", "Gold", "Black"))
        c.execute("update members set tier=%s where name=%s", (val("tier"), n))
    elif a == "code":
        return {"code": otp(n, "contact")}
    elif a == "verify":
        verify(n, "contact", val("code"))
        c.execute(
            "update members set verified=true,mfa=%s where name=%s",
            (d.get("mfa") is True, n),
        )
    elif a == "profile":
        ensure(role == "player")
        c.execute(
            "update players set bio=%s,course=%s,language=%s,visible=%s where name=%s",
            (val("bio"), val("course"), val("language"), d.get("visible") == "on", n),
        )
    elif a == "post":
        ensure(role == "player")
        c.execute(
            "insert into posts(author,body,photo) select name,%s,photo from players where name=%s",
            (val("body"), n),
        )
    elif a == "deletepost":
        c.execute(
            "delete from posts where id=%s and (author=%s or %s)",
            (num("id", 1, 99999999), n, role == "admin"),
        )
    elif a == "report":
        c.execute(
            "insert into reports(actor,target,reason) values(%s,%s,%s)",
            (n, val("target"), val("reason")),
        )
    elif a == "resolve":
        ensure(role == "admin")
        c.execute(
            "update reports set closed=true where id=%s", (num("id", 1, 99999999),)
        )
    elif a == "chat":
        i = num("id", 1, 99999999)
        o = c.execute(
            "select * from orders where id=%s and %s in(owner,player) and status='paid' for update",
            (i, n),
        ).fetchone()
        ensure(o)
        peer = o["player"] if n == o["owner"] else o["owner"]
        ensure(
            not c.execute(
                "select 1 from blocks where (actor=%s and target=%s) or (actor=%s and target=%s)",
                (n, peer, peer, n),
            ).fetchone()
        )
        throttle("chat:" + n, 35)
        c.execute(
            "insert into chats(booking,author,body) values(%s,%s,%s)",
            (i, n, val("body")),
        )
        c.execute(
            "insert into inbox(recipient,body) values(%s,%s)", (peer, f"#{i} · 新訊息")
        )
    elif a == "reschedule":
        from datetime import date

        i = num("id", 1, 99999999)
        try:
            day = date.fromisoformat(val("day"))
        except ValueError:
            raise HTTPException(422, "日期錯誤")
        ensure(
            c.execute(
                "update orders set day=%s,status='new',player=null,fee=null,extra=null,deadline=null where id=%s and owner=%s and status in ('new','expired','declined') and %s>(now() at time zone 'Asia/Taipei')::date returning id",
                (day, i, n, day),
            ).fetchone()
        )
    else:
        return None
    return True


def routes(app, db, identity):
    @app.post("/api/media/upload")
    def upload(request: Request, payload: dict):
        import base64

        ensure(request.headers.get("x-club") == "1" and payload.get("consent") is True)
        with db() as c:
            m = identity(c, request)
            ensure(m["role"] == "player")
            try:
                raw = base64.b64decode(payload["image"], validate=True)
                ensure(len(raw) < 2000000)
                im = Image.open(io.BytesIO(raw), formats=["PNG", "JPEG", "WEBP"])
                ensure(im.width * im.height < 16000000)
                im = ImageOps.exif_transpose(im).convert("RGB")
                im.thumbnail((960, 1200))
                im.info.clear()
                out = io.BytesIO()
                im.save(out, "WEBP", quality=85)
            except Exception:
                raise HTTPException(422, "請選擇 2MB 以內 JPG、PNG 或 WebP")

            key = secrets.token_hex(16)
            if os.getenv("MEDIA_KEY"):
                if not store.bucket_exists("photos"):
                    store.make_bucket("photos")
                store.put_object(
                    "photos", key, io.BytesIO(out.getvalue()), len(out.getvalue())
                )
            else:
                c.execute("insert into media values(%s,%s)", (key, out.getvalue()))
            c.execute("update players set photo=%s where name=%s", (key, m["name"]))
            return True

    @app.get("/api/media/{key}")
    def photo(key: str, request: Request):
        with db() as c:
            n = identity(c, request)["name"]
            ensure(
                c.execute(
                    "select 1 from players where photo=%s and ((approved and visible) or name=%s)",
                    (key, n),
                ).fetchone()
            )
            if not os.getenv("MEDIA_KEY"):
                return Response(
                    bytes(
                        c.execute(
                            "select data from media where key=%s", (key,)
                        ).fetchone()["data"]
                    ),
                    media_type="image/webp",
                    headers={"Cache-Control": "private,no-store"},
                )
        obj = store.get_object("photos", key)
        try:
            return Response(
                obj.read(),
                media_type="image/webp",
                headers={"Cache-Control": "private,no-store"},
            )
        finally:
            obj.close()
            obj.release_conn()

    @app.get("/metrics")
    def metrics():
        with db() as c:
            return Response(
                "".join(
                    'club_orders{status="'
                    + r["status"]
                    + '"} '
                    + str(r["count"])
                    + "\n"
                    for r in c.execute(
                        "select status,count(*) from orders group by status"
                    )
                )
                + "club_up 1\n",
                media_type="text/plain",
            )

    @app.websocket("/live")
    async def live(ws: WebSocket):
        from urllib.parse import urlparse

        if urlparse(ws.headers.get("origin", "")).netloc != ws.headers.get("host"):
            return await ws.close()
        with db() as c:
            member = identity(c, ws)["name"]
        if not member:
            return await ws.close()
        await ws.accept()
        import redis.asyncio as aioredis

        async with aioredis.Redis(host="redis") as r:
            async with r.pubsub() as ch:
                await ch.subscribe("club:" + member)
                try:
                    while True:
                        msg = await ch.get_message(
                            ignore_subscribe_messages=True, timeout=25
                        )
                        await ws.send_text("refresh" if msg else "ping")
                except Exception:
                    return
