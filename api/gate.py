"""Provider settings are inert until separately provisioned. Sandbox never sends externally."""

import os, secrets, pyotp, club, re, json, hashlib, time
from fastapi import HTTPException
from datetime import datetime, timedelta, timezone

TW = timezone(timedelta(hours=8))


def today():
    return datetime.now(TW).date()


def check(ok, msg="狀態或權限不符"):
    if not ok:
        raise HTTPException(409, msg)


def log(c, n, a, target=""):
    c.execute(
        "insert into events(actor,action,ref) values(%s,%s,%s)",
        (n, a, str(target)[:100]),
    )


def notify(c, n, msg):
    c.execute("insert into inbox(recipient,body) values(%s,%s)", (n, msg))


def required(c, q, args=()):
    row = c.execute(q, args).fetchone()
    check(row)
    return row


def totp(secret, code, n):
    check(pyotp.TOTP(secret).verify(code), "動態碼錯誤")
    check(club.cache.set("used:" + n + ":" + code, "1", ex=31, nx=True), "動態碼已使用")


def auth(c, n, a, d, val, digest):
    if a in ("request", "confirm", "recover", "reset"):
        reset = a in ("recover", "reset")
        if reset:
            n = val("name")
        channel = "email" if reset else val("channel")
        check(channel in ("email", "phone"))
        row = c.execute(
            "select * from members where name=%s and not disabled", (n,)
        ).fetchone()
        if not reset:
            check(row)
        key = "recover" if reset else channel
        target = None if reset else val("target")
        if not reset:
            check(
                (
                    re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", target)
                    if channel == "email"
                    else re.fullmatch(r"\+?\d{8,15}", target)
                ),
                "聯絡資料格式錯誤",
            )
            key += ":" + target
        if a in ("request", "recover"):
            if reset and (
                not row
                or not row["email"]
                or row["role"] != "member"
                and row["role"] != "player"
            ):
                return {"message": "若為已綁定信箱的球友帳號，請查看信箱"}
            code = club.otp(n, key)
            return {"sample": code, "message": "沙盒收件匣 · 5 分鐘有效，未對外發送"}
        club.verify(n, key, val("otp"))
        if reset:
            check(row and row["role"] in ("member", "player") and row["email"])
            pw = val("password")
            check(len(pw) >= 10, "密碼至少十字")
            salt = secrets.token_hex(16)
            c.execute(
                "update members set salt=%s,hash=%s where name=%s",
                (salt, digest(pw, salt), n),
            )
            c.execute("delete from sessions where member=%s", (n,))
        else:
            c.execute(
                "update members set " + channel + "=%s where name=%s", (target, n)
            )
        log(c, n, a, channel)
        return {"message": "已更新"}
    if a == "enroll":
        row = required(c, "select * from members where name=%s", (n,))
        check(
            not row["totp"]
            and secrets.compare_digest(
                row["hash"], digest(val("password"), row["salt"])
            ),
            "請核對密碼或現有驗證器",
        )
        secret = pyotp.random_base32()
        club.cache.set("enroll:" + n, secret, ex=300)
        return {"message": "將設定金鑰加入驗證器，接著填寫動態碼。", "secret": secret}
    if a == "activate":
        secret = club.cache.get("enroll:" + n)
        check(secret)
        totp(secret, val("otp"), n)
        check(
            c.execute(
                "update members set totp=%s,mfa=false where name=%s and totp is null returning name",
                (secret, n),
            ).fetchone()
        )
        club.cache.delete("enroll:" + n)
        c.execute("delete from sessions where member=%s", (n,))
        log(c, n, a)
        return {"message": "已啟用，請重新登入", "exit": True}


def available(c, p, day, tee, holes, skip=-1):
    required(c, "select 1 from players where name=%s for update", (p,))
    check(
        not c.execute(
            """select 1 from offdays where player=%s and day=%s union all select 1 from orders where player=%s and id<>%s and status in ('hold','paid','done','settled','issue') and club_time(day,tee,holes) && club_time(%s,%s,%s)""",
            (p, day, p, skip, day, tee, holes),
        ).fetchone(),
        "時段已預約或休假",
    )
    shifts = c.execute(
        "select * from shifts where player=%s and day=%s", (p, day)
    ).fetchall()
    if shifts:
        start = datetime.strptime(tee, "%H:%M")
        check(
            any(
                str(r["starttime"])[:5] <= tee
                and (start + timedelta(hours=3 if holes == 9 else 6)).day == start.day
                and (start + timedelta(hours=3 if holes == 9 else 6)).time()
                <= r["endtime"]
                for r in shifts
            ),
            "不在開放時段內",
        )
