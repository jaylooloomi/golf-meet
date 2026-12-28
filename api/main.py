import gate, portal, os
from pathlib import Path
import club
from fastapi import FastAPI, Request, Response, HTTPException
from psycopg import connect, errors
from psycopg.rows import dict_row
from datetime import date, datetime, timedelta, timezone
import secrets, hashlib

app = FastAPI(docs_url=None, redoc_url=None)


def db():
    return connect(row_factory=dict_row)


def check(ok, msg="無法執行，請確認身分與最新狀態"):
    if not ok:
        raise HTTPException(409, msg)


def digest(p, s):
    return hashlib.scrypt(p.encode(), salt=s.encode(), n=16384, r=8, p=1).hex()


def user(c, n, p, role):
    s = secrets.token_hex(16)
    check(
        c.execute(
            "insert into members(name,salt,hash,role) values(%s,%s,%s,%s) on conflict do nothing returning name",
            (n, s, digest(p, s), role),
        ).fetchone(),
        "帳號已使用",
    )


@app.on_event("startup")
def init():
    if os.getenv("LIVE_MODE"):
        raise RuntimeError(
            "Sandbox seed accounts disabled for live deployment. Provision a reviewed production environment first."
        )
    with db() as c:
        c.execute(
            """create table if not exists members(name text primary key,salt text,hash text,role text);
  create table if not exists sessions(token text primary key,member text,expires timestamptz);
  create table if not exists players(name text primary key,pic int,area text,bio text,years int,approved boolean default false);
  create table if not exists offdays(player text,day date,primary key(player,day));
  create table if not exists orders(id serial primary key,owner text,area text,day date,course text,tee text,holes int,preference text,player text,status text,fee int,extra int,deadline timestamptz,paid int default 0,reason text default '',customer_done boolean default false,player_done boolean default false);
  create unique index if not exists one_day on orders(player,day) where status in ('hold','paid','done','settled','issue');
  create table if not exists blocks(actor text,target text,primary key(actor,target));
  create table if not exists reviews(booking int primary key,player text,stars int,body text);
  create table if not exists events(id serial primary key,actor text,action text,ref text,created timestamptz default now());"""
        )
        if not c.execute("select 1 from members where name='desk'").fetchone():
            user(c, "desk", "ClubDemo88", "admin")
            user(c, "guest", "ClubDemo88", "member")
            for i, (n, a, b, y) in enumerate(
                [
                    (
                        "Mia",
                        "新北",
                        "新手友善｜喜歡早場，陪你熟悉第一次下場的節奏。",
                        6,
                    ),
                    ("Ethan", "桃園", "穩定快打｜享受每一次精準的短桿。", 10),
                    ("Ariel", "新北", "輕鬆聊天｜喜歡林口的風和球道上的好故事。", 5),
                    ("Chloe", "台北", "新手友善｜中英雙語，慢慢讀懂果嶺。", 8),
                ]
            ):
                user(c, n, "ClubDemo88", "player")
                c.execute(
                    "insert into players values(%s,%s,%s,%s,%s,true)", (n, i, a, b, y)
                )

        club.migrate(c, user)
        c.execute(Path("v3.sql").read_text())


def identity(c, r):
    c.execute(
        "update orders set status='expired' where status='hold' and deadline<=now()"
    )
    return c.execute(
        "select name,role from members join sessions on member=name where token=%s and expires>now() and not disabled",
        (r.cookies.get("sid"),),
    ).fetchone() or dict(name="", role="")


@app.get("/api/state")
def state(request: Request, response: Response):
    response.headers["Cache-Control"] = "private,no-store"
    with db() as c:
        me = identity(c, request)
        admin = me["role"] == "admin"
        n = me["name"]
        return dict(
            **me,
            **club.state(c, n, admin),
            options=c.execute(
                """select f.*,o.course,o.day,o.tee,o.holes from options f join orders o on o.id=f.booking where o.status in ('invited','quoted','declined') and (%s or f.candidate=%s or (o.owner=%s and reply='yes'))""",
                (admin, n, n),
            ).fetchall(),
            busy=c.execute(
                "select player,day,tee,holes from orders where status in ('paid','hold','done','settled','issue') and day>=current_date and player in(select name from players where visible and approved)"
            ).fetchall(),
            reviews=c.execute("select * from reviews order by booking desc").fetchall(),
            blocked=[
                b["target"]
                for b in c.execute("select target from blocks where actor=%s", (n,))
            ],
            players=c.execute(
                "select * from players where name not in (select name from members where disabled) and (approved and visible) or %s or name=%s order by pic,name",
                (admin, n),
            ).fetchall(),
            off=c.execute("select * from offdays where day>=current_date").fetchall(),
            orders=c.execute(
                "select id,rate,broker,assigned,arrival,departure,proposal,newtee,proposer,created,area,day,course,tee,holes,preference,player,status,fee,extra,deadline,paid,reason,customer_done,player_done,case when %s or owner=%s then owner else null end as owner from orders where %s or owner=%s or player=%s or (assigned=%s and %s) order by (select case tier when 'Black' then 2 when 'Gold' then 1 else 0 end from members where name=owner) desc,id desc",
                (admin, n, admin, n, n, n, me["role"] == "broker"),
            ).fetchall(),
            events=(
                c.execute("select * from events order by id desc limit 50").fetchall()
                if admin
                else []
            ),
        )


@app.post("/api/{action}")
def update(action: str, d: dict, request: Request, response: Response):
    check(request.headers.get("x-club") == "1")

    def val(k):
        v = d.get(k, "")
        check(isinstance(v, str) and 0 < len(v.strip()) <= 160, "請填妥所有欄位")
        return v.strip()

    def num(k, lo, hi):
        x = str(d.get(k, ""))
        check(
            x.isascii() and x.isdigit() and len(x) < 9 and lo <= int(x) <= hi,
            "數值超出範圍",
        )
        return int(x)

    def day():
        try:
            t = date.fromisoformat(val("day"))
        except ValueError:
            raise HTTPException(422, "日期錯誤")
        check(
            t > datetime.now(timezone(timedelta(hours=8))).date(), "請選明天以後的日期"
        )
        return t

    check(not d.get("website"), "拒絕自動填寫")
    club.throttle("writes:" + request.cookies.get("sid", "anon")[:64], 300)
    with db() as c:
        m = identity(c, request)
        n, role = m["name"], m["role"]
        admin = role == "admin"
        if action == "register":
            check(
                val("name") not in ("desk", "guest")
                and not val("name").startswith("Demo-"),
                "保留帳號",
            )
        if action == "logout" and n:
            gate.log(c, n, "logout")
        if action == "social":
            check(not os.getenv("LIVE_MODE"), "模擬登入已關閉")
            provider = val("provider")
            check(provider in ("LINE", "Google"))
            n = "Demo-" + provider
            if not c.execute("select 1 from members where name=%s", (n,)).fetchone():
                user(c, n, secrets.token_urlsafe(32), "member")
            check(
                c.execute(
                    "select 1 from members where name=%s and not disabled", (n,)
                ).fetchone()
            )
            gate.log(c, n, action)
            token = secrets.token_urlsafe(40)
            c.execute(
                "insert into sessions values(%s,%s,now()+interval '1 hour')", (token, n)
            )
            response.set_cookie("sid", token, httponly=True, samesite="strict")
            return True
        if action in ("login", "register", "logout"):
            c.execute(
                "delete from sessions where token=%s or expires<=now()",
                (request.cookies.get("sid"),),
            )
            if action == "logout":
                response.delete_cookie("sid")
                return True
            n, p = val("name"), val("password")
            check(len(n) <= 28 and len(p) >= 8, "帳號最多 28 字，密碼至少 8 字")
            club.throttle("login:" + n, 120)
            if action == "register":
                check(not n.startswith("Demo-"), "保留名稱")
                user(c, n, p, "member")
                if d.get("referral"):
                    inviter = gate.required(
                        c,
                        "select name from members where code=%s and not disabled",
                        (val("referral"),),
                    )["name"]
                    c.execute(
                        "update members set referred=%s where name=%s", (inviter, n)
                    )
            u = c.execute("select * from members where name=%s", (n,)).fetchone()
            check(
                u and secrets.compare_digest(u["hash"], digest(p, u["salt"])),
                "帳號或密碼錯誤",
            )
            check(not u["disabled"], "帳號暫停使用")
            if u["totp"]:
                club.throttle("totp:" + n, 8)
                if not d.get("code"):
                    return {"code": "請輸入驗證器動態碼"}
                gate.totp(u["totp"], val("code"), n)
            elif u["mfa"]:
                if not d.get("code"):
                    return {"code": club.otp(n, "login")}
                club.verify(n, "login", val("code"))
            check(
                c.execute(
                    "select 1 from members where name=%s and not disabled", (n,)
                ).fetchone()
            )
            gate.log(c, n, action)
            token = secrets.token_urlsafe(40)
            c.execute(
                "insert into sessions values(%s,%s,now()+interval '8 hours')",
                (token, n),
            )
            response.set_cookie("sid", token, httponly=True, samesite="strict")
            return True
        check(n, "請先登入")
        if role == "admin" and action in ("pay", "book"):
            check(False, "請使用客戶帳號")
        a = action
        if a == "apply":
            check(not n.startswith("Demo-"))
        if a == "tier":
            check(not os.getenv("LIVE_MODE"))
        if a == "invite" or a == "alternative":
            check(admin or role == "broker")
            if role == "broker":
                check(
                    c.execute(
                        "select 1 from orders where id=%s and assigned=%s",
                        (num("id", 1, 99999999), n),
                    ).fetchone()
                )
                admin = True
        result = club.action(c, n, role, a, d, val, num)
        if result is not None:
            gate.log(c, n, a, d.get("id", ""))
            return result
        if a == "block":
            target = val("target")
            check(
                n != target
                and c.execute(
                    "select 1 from players where approved and name=%s", (target,)
                ).fetchone()
            )
            if not c.execute(
                "delete from blocks where actor=%s and target=%s returning actor",
                (n, target),
            ).fetchone():
                c.execute("insert into blocks values(%s,%s)", (n, target))
        elif a == "apply":
            check(role == "member")
            check(val("area") in ("桃園", "台北", "新北"))
            check(d.get("consent") == "on", "請確認成年、經歷與公開授權")
            c.execute(
                "insert into consent values(%s,true,true,true) on conflict do nothing",
                (n,),
            )
            check(
                c.execute(
                    "insert into players(name,pic,area,bio,years) values(%s,-1,%s,%s,%s) on conflict do nothing returning name",
                    (n, val("area"), val("bio"), num("years", 1, 60)),
                ).fetchone(),
                "已申請",
            )
        elif a == "approve":
            check(admin)
            # A pending or rejected document can never be ignored.
            check(
                not c.execute(
                    "select 1 from assets where owner=%s and kind in ('identity','experience') and status<>'approved' and expires>now()",
                    (val("player"),),
                ).fetchone(),
                "請先完成證明審核",
            )
            check(
                c.execute(
                    "update players set approved=true where name=%s and not approved returning name",
                    (val("player"),),
                ).fetchone()
            )
            c.execute(
                "update members set role='player' where name=%s", (val("player"),)
            )
        elif a == "off":
            check(role == "player")
            c.execute("select 1 from players where name=%s for update", (n,))
            if not c.execute(
                "delete from offdays where player=%s and day=%s returning day",
                (n, day()),
            ).fetchone():
                check(
                    not c.execute(
                        "select 1 from orders where player=%s and day=%s and status in ('hold','paid','issue')",
                        (n, day()),
                    ).fetchone(),
                    "當日已有預約",
                )
                c.execute("insert into offdays values(%s,%s)", (n, day()))
        elif a == "book":
            h = num("holes", 9, 18)
            check(h in (9, 18) and val("area") in ("新北", "台北", "桃園"))
            try:
                datetime.strptime(val("tee"), "%H:%M")
            except ValueError:
                raise HTTPException(422, "開球時間錯誤")
            c.execute(
                "insert into orders(owner,area,day,course,tee,holes,preference,status) values(%s,%s,%s,%s,%s,%s,%s,'new')",
                (
                    n,
                    val("area"),
                    day(),
                    val("course"),
                    val("tee"),
                    h,
                    val("preference"),
                ),
            )
        else:
            i = num("id", 1, 99999999)
            o = c.execute(
                "select * from orders where id=%s for update", (i,)
            ).fetchone()
            check(o)
            owner = n == o["owner"]
            player = n == o["player"]
            s = o["status"]

            def available(p):
                check(
                    o["day"] >= datetime.now(timezone(timedelta(hours=8))).date(),
                    "日期已過",
                )
                check(
                    not c.execute(
                        "select 1 from blocks where (actor=%s and target=%s) or (actor=%s and target=%s)",
                        (p, o["owner"], o["owner"], p),
                    ).fetchone(),
                    "無法安排此組合",
                )
                check(
                    p != o["owner"]
                    and c.execute(
                        "select 1 from players where name=%s and approved and visible and (area=%s or position(%s in travel)>0) for update",
                        (p, o["area"], o["area"]),
                    ).fetchone(),
                    "球友或地區不符",
                )
                gate.available(c, p, o["day"], o["tee"], o["holes"])
                check(
                    c.execute(
                        "select 1 from members where name=%s and not disabled", (p,)
                    ).fetchone()
                )

            if role == "broker" and a in ("invite", "alternative"):
                check(o["assigned"] == n)
            if a in ("quoted", "declined", "reply"):
                decision = (
                    val("reply") if a == "reply" else ("yes" if a == "quoted" else "no")
                )
                c.execute(
                    "update quotes set outcome=%s where id=(select max(id) from quotes where booking=%s and player=%s)",
                    (decision, i, n),
                )
            if a in ("invite", "alternative"):
                c.execute(
                    "insert into quotes(booking,player,fee,rate,extra,agent) values(%s,%s,%s,%s,%s,%s)",
                    (
                        i,
                        val("player"),
                        num("fee", 100, 100000),
                        (
                            o["rate"]
                            if a == "alternative"
                            else int(num("rate", 0, 50) if "rate" in d else 20)
                        ),
                        o["extra"] if a == "alternative" else num("extra", 0, 100000),
                        n,
                    ),
                )
            if a == "alternative":
                check(
                    admin
                    and s in ("invited", "quoted")
                    and val("player") != o["player"]
                )
                check(
                    c.execute(
                        "select count(*) as n from options where booking=%s", (i,)
                    ).fetchone()["n"]
                    < 2,
                    "最多三位候選",
                )
                available(val("player"))
                check(
                    c.execute(
                        "insert into options values(%s,%s,%s,%s,%s,'pending') on conflict do nothing returning candidate",
                        (
                            i,
                            val("player"),
                            num("fee", 100, 100000),
                            o["extra"],
                            o["rate"],
                        ),
                    ).fetchone()
                )
                c.execute(
                    "insert into inbox(recipient,body) values(%s,%s)",
                    (val("player"), f"#{i} · 新的候選邀請"),
                )
            elif a == "reply":
                check(
                    s in ("invited", "quoted", "declined")
                    and val("reply") in ("yes", "no")
                )
                check(
                    c.execute(
                        "update options set reply=%s where candidate=%s and booking=%s and reply='pending' returning booking",
                        (val("reply"), n, i),
                    ).fetchone()
                )
                c.execute(
                    "insert into inbox(recipient,body) values(%s,%s)",
                    (o["owner"], f"#{i} · 推薦名單更新"),
                )
            elif a == "choose":
                check(owner and s in ("invited", "quoted", "declined"))
                f = c.execute(
                    "select * from options where booking=%s and candidate=%s and reply='yes'",
                    (i, val("player")),
                ).fetchone()
                check(f)
                available(f["candidate"])
                c.execute(
                    "update orders set player=%s,fee=%s,status='hold',deadline=now()+interval '15 minutes' where id=%s",
                    (f["candidate"], f["fee"], i),
                )
                c.execute("delete from options where booking=%s", (i,))
            elif a == "review":
                check(owner and s == "settled")
                check(
                    c.execute(
                        "insert into reviews values(%s,%s,%s,%s) on conflict do nothing returning booking",
                        (i, o["player"], num("stars", 1, 5), val("body")),
                    ).fetchone(),
                    "已評價",
                )
            elif a == "protect":
                check(player)
                c.execute(
                    "insert into blocks values(%s,%s) on conflict do nothing",
                    (n, o["owner"]),
                )
            elif a == "invite":
                check(admin and s in ("new", "expired", "declined"))
                available(val("player"))
                c.execute("delete from options where booking=%s", (i,))
                c.execute(
                    "update orders set player=%s,status='invited',fee=%s,extra=%s,rate=%s,broker=%s where id=%s",
                    (
                        val("player"),
                        num("fee", 100, 100000),
                        num("extra", 0, 100000),
                        num("rate", 0, 50) if "rate" in d else 20,
                        n,
                        i,
                    ),
                )
            elif a == "finish":
                check(s == "paid" and (owner or player))
                if owner:
                    c.execute("update orders set customer_done=true where id=%s", (i,))
                else:
                    c.execute("update orders set player_done=true where id=%s", (i,))
                c.execute(
                    "update orders set status='done',deadline=now()+interval '24 hours' where id=%s and player_done and customer_done",
                    (i,),
                )
            elif a == "hold":
                check(owner and s == "quoted")
                available(o["player"])
                c.execute("delete from options where booking=%s", (i,))
                c.execute(
                    "update orders set status='hold',deadline=now()+interval '15 minutes' where id=%s",
                    (i,),
                )
            elif a == "pay":
                check(owner and s == "hold")
                check(
                    c.execute(
                        "update orders set status='paid',paid=fee+round(fee*rate/100.0) where id=%s and deadline>now() returning id",
                        (i,),
                    ).fetchone()
                )
            elif a == "issue":
                check((owner or player) and s in ("paid", "done"))
                c.execute(
                    "update orders set status='issue',reason=%s where id=%s",
                    (val("reason"), i),
                )
            elif a == "refund":
                check(admin and s in ("paid", "issue", "done"))
                c.execute(
                    "update orders set status='refunded',reason=%s,paid=0 where id=%s",
                    (val("reason"), i),
                )
            elif a == "settle":
                check(
                    admin
                    and s == "done"
                    and o["deadline"] <= datetime.now(timezone.utc)
                )
                c.execute("update orders set status='settled' where id=%s", (i,))
            else:
                check(
                    (player and s == "invited" and a in ("quoted", "declined"))
                    or (
                        a == "cancelled"
                        and (admin or owner)
                        and s
                        in ("new", "invited", "quoted", "hold", "expired", "declined")
                    )
                )
                c.execute("update orders set status=%s where id=%s", (a, i))
        c.execute(
            "insert into events(actor,action,ref) values(%s,%s,%s)",
            (n, a, str(d.get("id", d.get("player", "")))[:50]),
        )
    return True


club.routes(app, db, identity)
portal.routes(app, db, identity, digest)
