import base64, io, os, json, secrets, subprocess, tempfile, re
from datetime import datetime, date, timedelta
import imageio_ffmpeg
from fastapi import Request, Response, HTTPException
from PIL import Image, ImageOps
import club, gate
from gate import check, required, log, notify, today
from psycopg.types.json import Jsonb


def blocked(c, n, p):
    return c.execute(
        "select 1 from blocks where (actor=%s and target=%s) or (actor=%s and target=%s)",
        (n, p, p, n),
    ).fetchone()


def allowed(c, r, n, admin):
    if r["owner"] == n:
        return True
    if admin and r["kind"] != "chat":
        return True
    if r["kind"] == "chat":
        return c.execute(
            "select 1 from orders where id=%s and %s in(owner,player) and status in ('paid','done')",
            (r["booking"], n),
        ).fetchone()
    if r["kind"] in ("identity", "experience") or r["status"] != "approved" or not n:
        return False
    if blocked(c, n, r["owner"]):
        return False
    if not c.execute(
        "select 1 from players where name=%s and approved and visible", (r["owner"],)
    ).fetchone():
        return False
    return (
        r["scope"] == "public"
        or c.execute(
            "select 1 from grants where asset=%s and viewer=%s", (r["id"], n)
        ).fetchone()
    )


def clean(data, video):
    try:
        if video:
            check(len(data) <= 16000000)
            with tempfile.TemporaryDirectory() as td:
                source = td + "/input"
                open(source, "wb").write(data)
                ff = imageio_ffmpeg.get_ffmpeg_exe()
                subprocess.run(
                    [
                        ff,
                        "-v",
                        "error",
                        "-nostdin",
                        "-protocol_whitelist",
                        "file",
                        "-f",
                        "mov",
                        "-i",
                        source,
                        "-an",
                        "-map_metadata",
                        "-1",
                        "-t",
                        "30",
                        "-vf",
                        "scale=480:-2,fps=24",
                        "-threads",
                        "1",
                        "-c:v",
                        "libx264",
                        "-pix_fmt",
                        "yuv420p",
                        "-movflags",
                        "+faststart",
                        td + "/out.mp4",
                    ],
                    check=True,
                    timeout=50,
                )
                return "video/mp4", open(td + "/out.mp4", "rb").read()
        check(len(data) < 2000000)
        with Image.open(io.BytesIO(data), formats=["PNG", "JPEG", "WEBP"]) as image:
            check(image.width * image.height < 16000000)
            im = ImageOps.exif_transpose(image).convert("RGB")
            im.thumbnail((1400, 1400))
            im.info.clear()
            buf = io.BytesIO()
            im.save(buf, "WEBP", quality=85)
            return "image/webp", buf.getvalue()
    except Exception:
        raise HTTPException(422, "格式錯誤或超過大小限制")


def rows(c, q, *args):
    return c.execute(q, args).fetchall()


def routes(app, db, identity, digest):
    @app.middleware("http")
    async def no_cache(req, call_next):
        response = await call_next(req)
        if req.url.path.startswith("/api/"):
            response.headers["Cache-Control"] = "private, no-store"
        return response

    @app.get("/api/v3/file/{key}")
    def file(key: int, request: Request):
        with db() as c:
            me = identity(c, request)
            r = required(
                c,
                "select * from assets where id=%s and (expires is null or expires>now())",
                (key,),
            )
            check(me["name"] and allowed(c, r, me["name"], me["role"] == "admin"))
            if r["kind"] in ("identity", "experience"):
                log(c, me["name"], "read-evidence", key)
            return Response(
                bytes(r["data"]),
                media_type=r["mime"],
                headers={"X-Content-Type-Options": "nosniff"},
            )

    @app.get("/api/v3/portal")
    def snapshot(request: Request):
        with db() as c:
            me = identity(c, request)
            n = me["name"]
            role = me["role"]
            admin = role == "admin"
            staff = role in ("admin", "broker", "support")
            out = dict(
                settings={
                    x["key"]: x["value"] for x in rows(c, "select * from settings")
                },
                providers={
                    k: bool(os.getenv(k))
                    for k in [
                        "SMTP_HOST",
                        "SMS_URL",
                        "LINE_ID",
                        "GOOGLE_ID",
                        "MEDIA_KEY",
                        "PUSH_PUBLIC",
                        "AI_URL",
                        "WEATHER_URL",
                        "BACKUP_BUCKET",
                    ]
                },
                sandbox=True,
            )
            if not n:
                return out
            c.execute(
                "update members set code=%s where name=%s and code is null",
                (secrets.token_hex(6), n),
            )
            out["self"] = required(
                c,
                "select name,bio,phone,email,code,totp is not null as secure,tier,joined from members where name=%s",
                (n,),
            )
            out["assets"] = [
                r
                for r in rows(
                    c,
                    "select id,kind,owner,status,caption,mime,scope,booking,seen,expires,created,screening from assets where expires is null or expires>now() order by id desc",
                )
                if allowed(c, r, n, admin)
            ]
            out["visits"] = rows(
                c,
                "select * from visits where player=%s order by stamp desc limit 40",
                n,
            )
            out["grants"] = rows(
                c,
                "select g.* from grants g join assets a on a.id=g.asset where a.owner=%s",
                n,
            )
            out["shifts"] = rows(
                c, "select * from shifts where day>=current_date order by day,starttime"
            )
            out["replies"] = rows(
                c,
                "select r.* from replies r join players p on p.name=(select author from posts where id=r.post) where p.visible order by r.id",
            )
            out["likes"] = rows(
                c,
                "select post,count(*) as total,bool_or(actor=%s) as mine from reactions group by post",
                n,
            )
            out["cases"] = rows(
                c,
                "select * from cases where actor=%s or %s order by (select tier='Black' from members where name=actor) desc,id desc",
                n,
                admin or role == "support",
            )
            out["games"] = rows(
                c,
                "select id,host,kind,course,day,capacity,cardinality(participants) as size,%s=any(participants) as joined,case when host=%s then participants end roster from games where day>=current_date and (kind='open' or host=%s or %s=any(guests)) order by day",
                n,
                n,
                n,
                n,
            )
            out["deliveries"] = rows(
                c,
                "select * from deliveries where recipient=%s order by id desc limit 20",
                n,
            )
            out["stats"] = required(
                c,
                """select (select count(*) from quotes where player=%s and outcome='yes') as accepted,(select count(*) from quotes where player=%s and outcome in('yes','no')) as answered, count(*) as customers, count(*) filter(where n>1) as repeat from (select owner,count(*) n from orders where player=%s and status='settled' group by owner) t""",
                (n, n, n),
            )
            out["referrals"] = required(
                c, "select count(*) as n from members where referred=%s", (n,)
            )["n"]
            if staff:
                out["people"] = rows(
                    c,
                    "select m.name,m.role,m.tier,m.disabled,m.joined,m.verified,crm.tags,crm.note,crm.agent,(select max(day) from orders where owner=m.name and status='settled') as last,(select count(*) from orders where owner=m.name and status='settled') as total from members m left join crm on m.name=crm.member where not m.erased order by m.name",
                )
                out["quotes"] = rows(
                    c,
                    "select * from quotes where agent=%s or %s order by id desc limit 300",
                    n,
                    admin,
                )
            if admin:
                out["blocks"] = rows(c, "select * from blocks")
                out["checks"] = rows(c, "select * from consent")
            return out

    @app.post("/api/v3/{a}")
    def update(a: str, d: dict, request: Request):
        check(request.headers.get("x-club") == "1")

        def v(k, optional=False):
            t = d.get(k, "")
            check(
                isinstance(t, str) and len(t) <= 500 and (optional or t.strip()),
                "請填妥表單",
            )
            return t.strip()

        def integer(k, lo=1, hi=99999999):
            t = str(d.get(k, ""))
            check(
                t.isascii() and t.isdecimal() and len(t) < 10 and lo <= int(t) <= hi,
                "無效數字",
            )
            return int(t)

        def day():
            try:
                t = date.fromisoformat(v("day"))
            except ValueError:
                raise HTTPException(422, "無效日期")
            check(t >= today(), "日期已過")
            return t

        def clock(k):
            t = v(k)
            check(re.fullmatch("(?:[01][0-9]|2[0-3]):[0-5][0-9]", t), "時間格式錯誤")
            return t

        with db() as c:
            me = identity(c, request)
            n = me["name"]
            role = me["role"]
            admin = role == "admin"
            staff = role in ("admin", "support", "broker")
            check(n or a in ("recover", "reset"), "請登入")
            club.throttle("hub:" + str(n or "public"), 120)
            result = gate.auth(c, n, a, d, v, digest)
            if result:
                return result
            target = v("target", True)
            k = integer("id") if "id" in d else 0
            if a in (
                "role",
                "disable",
                "enable",
                "review",
                "assign",
                "settings",
                "announce",
                "unblock",
                "vip",
            ):
                check(admin)
            if a == "simulate_push":
                notify(c, n, "Web Push 測試 · 你的球局有新消息")
            elif a == "profile":
                c.execute("update members set bio=%s where name=%s", (v("bio"), n))
                if role == "player":
                    c.execute(
                        "update players set bio=%s,price=%s,transport=%s,travel=%s where name=%s",
                        (
                            v("bio"),
                            integer("price", 100),
                            integer("transport", 0),
                            v("travel", True),
                            n,
                        ),
                    )
            elif a == "visit":
                check(not blocked(c, n, target))
                if n != target:
                    c.execute(
                        "insert into visits values(%s,%s,now()) on conflict(visitor,player) do update set stamp=now()",
                        (n, target),
                    )
            elif a == "crm":
                check(staff)
                required(
                    c,
                    "select name from members where name=%s and not erased",
                    (target,),
                )
                c.execute(
                    "insert into crm values(%s,%s,%s,%s,now()) on conflict(member) do update set tags=excluded.tags,note=excluded.note,agent=excluded.agent,updated=now()",
                    (target, v("tags", True), v("note"), n),
                )
            elif a in ("role", "disable", "enable", "vip"):
                check(target != n and target != "desk")
                required(
                    c,
                    "select * from members where name=%s and not erased for update",
                    (target,),
                )
                if a == "role":
                    check(
                        not target.startswith("Demo-") and target != "guest",
                        "共用帳號不可升權",
                    )
                    c.execute(
                        "update orders set assigned=null where assigned=%s", (target,)
                    )
                    check(v("role") in ("broker", "support", "member", "admin"))
                    check(
                        not c.execute(
                            "select 1 from players where name=%s", (target,)
                        ).fetchone(),
                        "球友帳號不可混用後台身分",
                    )
                    c.execute(
                        "update members set role=%s where name=%s", (v("role"), target)
                    )
                elif a == "vip":
                    check(v("tier") in ("Gold", "Black", "Member"))
                    c.execute(
                        "update members set tier=%s where name=%s", (v("tier"), target)
                    )
                else:
                    c.execute(
                        "update members set disabled=%s where name=%s",
                        (a == "disable", target),
                    )
                    if a == "disable":
                        c.execute(
                            "update players set visible=false where name=%s", (target,)
                        )
                c.execute("delete from sessions where member=%s", (target,))
            elif a == "assign":
                required(
                    c,
                    "select name from members where name=%s and not disabled and role in ('admin','broker')",
                    (target,),
                )
                required(
                    c,
                    "update orders set assigned=%s where id=%s returning id",
                    (target, k),
                )
                notify(c, target, f"#{k} 已分派")
            elif a == "unblock":
                c.execute(
                    "delete from blocks where actor=%s and target=%s",
                    (v("actor"), target),
                )
            elif a in ("settings", "announce"):
                if a == "announce":
                    c.execute(
                        "insert into inbox(recipient,body) select name,%s from members where not disabled",
                        (v("body"),),
                    )
                    c.execute(
                        "insert into settings values('notice',%s) on conflict(key) do update set value=excluded.value",
                        (v("body"),),
                    )
                else:
                    check(v("scene") in ("0", "1", "2"))
                    for field in ("title", "scene", "company", "contact"):
                        c.execute(
                            "insert into settings values(%s,%s) on conflict(key) do update set value=excluded.value",
                            (field, v(field)),
                        )
            elif a == "ticket":
                check(
                    v("kind")
                    in (
                        "安全通報",
                        "客服",
                        "私人球局",
                        "企業包場",
                        "VIP 專員",
                        "個資刪除",
                    )
                )
                c.execute(
                    "insert into cases(actor,kind,body) values(%s,%s,%s)",
                    (n, v("kind"), v("body")),
                )
                notify(c, "desk", "新工單 · " + v("kind"))
            elif a == "answer":
                check(admin or role == "support")
                actor = required(
                    c,
                    "update cases set answer=%s where id=%s returning actor",
                    (v("answer"), k),
                )["actor"]
                notify(c, actor, "工單已回覆 #" + str(k))
            elif a == "shift":
                check(role == "player" and clock("start") < clock("end"))
                c.execute(
                    "insert into shifts values(%s,%s,%s,%s) on conflict (player,day,starttime) do update set endtime=excluded.endtime",
                    (n, day(), clock("start"), clock("end")),
                )
            elif a == "unshift":
                c.execute(
                    "delete from shifts where player=%s and day=%s and starttime=%s",
                    (n, day(), clock("start")),
                )
            elif a in (
                "propose",
                "agree",
                "reject",
                "arrive",
                "leave",
                "read",
                "uploadchat",
            ):
                o = required(
                    c,
                    "select * from orders where id=%s and %s in (owner,player) and status='paid' for update",
                    (k, n),
                )
                peer = o["owner"] if o["player"] == n else o["player"]
                if a == "propose":
                    check(not o["arrival"] and day() > today())
                    gate.available(c, o["player"], day(), clock("tee"), o["holes"], k)
                    c.execute(
                        "update orders set proposal=%s,newtee=%s,proposer=%s where id=%s",
                        (day(), clock("tee"), n, k),
                    )
                if a in ("agree", "reject"):
                    check(o["proposal"] and n != o["proposer"] and not o["arrival"])
                    if a == "agree":
                        check(o["proposal"] > today())
                        gate.available(
                            c, o["player"], o["proposal"], o["newtee"], o["holes"], k
                        )
                        c.execute(
                            "update orders set day=proposal,tee=newtee where id=%s",
                            (k,),
                        )
                    c.execute(
                        "update orders set proposal=null,newtee=null,proposer=null where id=%s",
                        (k,),
                    )
                if a == "arrive" and n not in o["arrival"]:
                    c.execute(
                        "update orders set arrival=array_append(arrival,%s) where id=%s",
                        (n, k),
                    )
                if a == "leave":
                    check(n in o["arrival"] and n not in o["departure"])
                    c.execute(
                        "update orders set departure=array_append(departure,%s) where id=%s",
                        (n, k),
                    )
                if a == "read":
                    c.execute(
                        "update chats set seen=true where booking=%s and author<>%s",
                        (k, n),
                    )
                    c.execute(
                        "update assets set seen=true where booking=%s and owner<>%s",
                        (k, n),
                    )
                elif a == "uploadchat":
                    check(not blocked(c, n, peer))
                    upload(c, n, "chat", k, d)
                if a != "read":
                    notify(c, peer, "球局更新 #" + str(k) + " · " + a)
            elif a == "upload":
                kind = v("kind")
                check(kind in ("identity", "experience", "album", "clip", "story"))
                check(role == "player" or kind in ("identity", "experience"))
                upload(c, n, kind, None, d)
            elif a == "review":
                check(v("status") in ("approved", "rejected"))
                asset = required(
                    c,
                    "update assets set status=%s where id=%s and kind<>'chat' returning owner",
                    (v("status"), k),
                )
                notify(c, asset["owner"], "審核更新 #" + str(k) + " · " + v("status"))
            elif a in ("grant", "revoke", "remove"):
                required(c, "select id from assets where owner=%s and id=%s", (n, k))
                if a == "grant":
                    required(
                        c,
                        "select name from members where name=%s and not disabled",
                        (target,),
                    )
                    c.execute(
                        "insert into grants values(%s,%s) on conflict do nothing",
                        (k, target),
                    )
                elif a == "revoke":
                    c.execute(
                        "delete from grants where asset=%s and viewer=%s", (k, target)
                    )
                else:
                    c.execute("delete from assets where id=%s", (k,))
            elif a in ("like", "reply"):
                required(
                    c,
                    "select 1 from posts p join players q on p.author=q.name where q.visible and p.id=%s",
                    (k,),
                )
                if a == "like":
                    if not c.execute(
                        "delete from reactions where post=%s and actor=%s returning post",
                        (k, n),
                    ).fetchone():
                        c.execute("insert into reactions values(%s,%s)", (n, k))
                else:
                    c.execute(
                        "insert into replies(actor,post,body) values(%s,%s,%s)",
                        (n, k, v("body")),
                    )
            elif a == "game":
                guests = [g.strip() for g in v("guests", True).split(",") if g.strip()]
                check(v("kind") in ("open", "private", "corporate"))
                c.execute(
                    "insert into games(host,course,day,kind,capacity,guests,participants) values(%s,%s,%s,%s,%s,%s,%s)",
                    (
                        n,
                        v("course"),
                        day(),
                        v("kind"),
                        integer("capacity", 2, 40),
                        guests,
                        [n],
                    ),
                )
                for g in guests:
                    notify(c, g, "收到揪團邀請 · " + v("course"))
            elif a == "join":
                g = required(
                    c,
                    "select * from games where id=%s and day>=current_date for update",
                    (k,),
                )
                check(
                    n != g["host"]
                    and (g["kind"] == "open" or n in g["guests"])
                    and not blocked(c, n, g["host"])
                )
                members = g["participants"]
                if n in members:
                    members.remove(n)
                else:
                    check(len(members) < g["capacity"], "已額滿")
                    members.append(n)
                c.execute("update games set participants=%s where id=%s", (members, k))
            elif a == "export":
                return dict(
                    account=required(
                        c,
                        "select name,phone,email,bio,joined,tier from members where name=%s",
                        (n,),
                    ),
                    orders=rows(
                        c,
                        "select id,course,day,tee,status from orders where owner=%s or player=%s",
                        n,
                        n,
                    ),
                    posts=rows(c, "select * from posts where author=%s", n),
                    messages=rows(
                        c, "select body,created from chats where author=%s", n
                    ),
                    tickets=rows(c, "select * from cases where actor=%s", n),
                )
            elif a == "erase":
                check(
                    not staff
                    and n == target
                    and not c.execute(
                        "select 1 from orders where %s in(owner,player) and status not in ('settled','cancelled','refunded')",
                        (n,),
                    ).fetchone(),
                    "請先完成所有訂單",
                )
                member = required(
                    c, "select * from members where name=%s for update", (n,)
                )
                check(
                    secrets.compare_digest(
                        member["hash"], digest(v("password"), member["salt"])
                    )
                )
                c.execute(
                    "delete from media where key in (select photo from players where name=%s)",
                    (n,),
                )
                c.execute(
                    "update games set guests=array_remove(guests,%s),participants=array_remove(participants,%s)",
                    (n, n),
                )
                for table, col in [
                    ("games", "host"),
                    ("visits", "player"),
                    ("offdays", "player"),
                    ("shifts", "player"),
                    ("deliveries", "recipient"),
                    ("grants", "viewer"),
                    ("reactions", "actor"),
                    ("consent", "member"),
                    ("favs", "player"),
                    ("sessions", "member"),
                    ("posts", "author"),
                    ("assets", "owner"),
                    ("replies", "actor"),
                    ("visits", "visitor"),
                    ("subscriptions", "member"),
                    ("crm", "member"),
                    ("inbox", "recipient"),
                    ("players", "name"),
                    ("favs", "actor"),
                    ("cases", "actor"),
                ]:
                    c.execute("delete from " + table + " where " + col + "=%s", (n,))
                c.execute(
                    "update members set email=null,phone=null,bio='',disabled=true,erased=true,totp=null,hash='',code=null where name=%s",
                    (n,),
                )
                log(c, n, a)
                return {"exit": True, "message": "已註銷，歷史交易保留稽核"}
            elif a == "subscribe":
                endpoint = d["info"]["endpoint"]
                check(
                    endpoint.startswith(
                        (
                            "https://fcm.googleapis.com/",
                            "https://updates.push.services.mozilla.com/",
                            "https://web.push.apple.com/",
                        )
                    )
                )
                c.execute(
                    "insert into subscriptions values(%s,%s,%s) on conflict(endpoint) do update set member=excluded.member,info=excluded.info",
                    (n, endpoint, Jsonb(d["info"])),
                )
            else:
                raise HTTPException(404)
            log(c, n, a, target or k)
            return {"message": "已完成"}


def upload(c, n, kind, k, d):
    check(d.get("consent") == "on", "需確認授權")
    try:
        data = base64.b64decode(d["file"], validate=True)
    except Exception:
        raise HTTPException(422, "檔案無效")
    mime, data = clean(data, kind == "clip")
    scope = (
        "private"
        if kind in ("identity", "experience", "chat") or d.get("scope") == "private"
        else "public"
    )
    caption = d.get("caption", "")[:120]
    check(isinstance(caption, str))
    signal = (
        "沙盒預審 · 影片需逐段複核" if kind == "clip" else "沙盒預審 · 等待人工確認"
    )
    if mime == "image/webp":
        with Image.open(io.BytesIO(data)) as sample:
            if (
                min(sample.size) < 200
                or sample.convert("L").getextrema()[1]
                - sample.convert("L").getextrema()[0]
                < 25
            ):
                signal = "沙盒預審 · 解析度或對比偏低"
    if re.search(r"https?://|加賴|私下匯款", caption):
        signal = "沙盒預審 · 說明含外部聯絡或交易關鍵字"
    expiry = (
        datetime.now(gate.TW) + timedelta(days=1 if kind == "story" else 30)
        if kind in ("story", "identity", "experience")
        else None
    )
    c.execute(
        "insert into assets(owner,kind,scope,mime,data,caption,status,expires,booking,screening) values(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)",
        (
            n,
            kind,
            scope,
            mime,
            data,
            caption,
            "approved" if k else "pending",
            expiry,
            k,
            signal,
        ),
    )
