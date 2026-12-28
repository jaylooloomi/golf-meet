"""Run only in demo: docker compose exec -T api python - --sandbox < ops/seed_club.py"""

import os
import sys
from datetime import timedelta
from main import db, user

if sys.argv[1:] != ["--sandbox"] or os.getenv("LIVE_MODE"):
    sys.exit("Sandbox only")
profiles = [
    ("林柏宇", "Black", "果嶺速度快時想練距離控制，偏好早場。"),
    ("沈怡安", "Gold", "第一次下場，想先打九洞熟悉禮儀。"),
    ("許文傑", "Member", "平日午後方便，步調穩定即可。"),
    ("郭佳穎", "Member", "平常在練習場，想開始記錄桿數。"),
    ("趙廷皓", "Gold", "朋友三缺一，希望能協助控場。"),
    ("張嘉欣", "Black", "招待日本客戶，需要日文同行。"),
    ("鄭以辰", "Member", "喜歡研究球道攻略與選桿。"),
    ("徐雅雯", "Gold", "常打桃園，喜歡輕鬆交流。"),
    ("陳品睿", "Member", "週間晨練，下午需回公司。"),
    ("何子晴", "Member", "週末球聚，不趕速度。"),
    ("王宥翔", "Gold", "準備業餘賽，希望比照正式規則。"),
    ("吳明珊", "Member", "想改善短桿和沙坑救球。"),
]
players = [
    (
        "若晴",
        "新北",
        "中文、日文",
        "林口",
        9,
        4200,
        "熟悉林口三區，擅長日文球場禮儀與商務組。",
    ),
    (
        "子維",
        "桃園",
        "中文、英文",
        "大溪",
        12,
        3800,
        "習慣早場，喜歡討論逆風選桿和果嶺判讀。",
    ),
    (
        "小禾",
        "台北",
        "中文",
        "北投國華",
        5,
        2600,
        "新手九洞同行，從報到流程到安全站位一起熟悉。",
    ),
    (
        "安迪",
        "新北",
        "中文、英文",
        "八里",
        7,
        3200,
        "輕鬆打球，熟悉海風下的低彈道打法。",
    ),
]
# owner index, course, days from today, tee, stage, candidate
fixtures = [
    (0, 0, -42, "07:20", "settled", "Mia"),
    (7, 1, -24, "08:00", "settled", "子維"),
    (0, 0, -12, "06:50", "settled", "Mia"),
    (4, 3, -9, "08:30", "refunded", "安迪"),
    (2, 1, -6, "12:10", "cancelled", None),
    (10, 0, -4, "07:10", "done", "Ariel"),
    (11, 1, -1, "09:20", "issue", "Ivy"),
    (8, 3, 2, "06:35", "paid", "Sean"),
    (6, 1, 3, "08:10", "paid", "Ethan"),
    (3, 2, 4, "12:20", "expired", "小禾"),
    (9, 3, 5, "10:30", "declined", "安迪"),
    (7, 1, 6, "09:00", "quoted", "子維"),
    (1, 2, 7, "12:30", "invited", "小禾"),
    (5, 0, 8, "08:30", "invited", "若晴"),
    (4, 1, 10, "07:40", "new", None),
    (2, 1, 12, "12:00", "new", None),
    (0, 0, 14, "07:00", "new", None),
    (None, 4, 11, "07:35", "hold", "Mia"),
]
courses = [
    ("林口高爾夫球場", "新北"),
    ("大溪高爾夫俱樂部", "桃園"),
    ("北投國華高爾夫俱樂部", "台北"),
    ("八里國際高爾夫球場", "新北"),
    ("美麗華高爾夫鄉村俱樂部", "新北"),
]
with db() as c:
    q = c.execute
    q("select pg_advisory_xact_lock(527012)")
    q("create table if not exists sandbox_batches(name text primary key)")
    if not q(
        "insert into sandbox_batches values('club-scenarios-1') on conflict do nothing returning name"
    ).fetchone():
        print("Already seeded. Existing progress preserved.")
        sys.exit(0)
    today = q("select (now() at time zone 'Asia/Taipei')::date d").fetchone()["d"]
    for n in ["橙子", "周森"]:
        user(c, n, "ClubDemo88", "broker")
    for i, (n, tier, bio) in enumerate(profiles):
        user(c, n, "ClubDemo88", "member")
        q(
            "update members set tier=%s,bio=%s,joined=now()-%s*interval '1 day' where name=%s",
            (tier, bio, 95 - i * 5, n),
        )
        q(
            "insert into crm(member,agent,note,tags) values(%s,'desk',%s,%s)",
            (
                n,
                bio,
                [
                    "早場",
                    "新手",
                    "午後",
                    "練習",
                    "三缺一",
                    "商務日文",
                    "策略",
                    "回訪",
                    "晨練",
                    "週末",
                    "比賽",
                    "短桿",
                ][i],
            ),
        )
    for n, area, lang, course, years, fee, bio in players:
        user(c, n, "ClubDemo88", "player")
        q("insert into consent values(%s,true,true,true)", (n,))
        q(
            "insert into players(name,pic,area,language,course,years,price,bio,approved,visible) values(%s,-1,%s,%s,%s,%s,%s,%s,true,true)",
            (n, area, lang, course, years, fee, bio),
        )
        for delta in (6, 7, 8, 10, 14):
            q(
                "insert into shifts(player,day,starttime,endtime) values(%s,%s,'06:00','18:00')",
                (n, today + timedelta(days=delta)),
            )
    for i, (idx, k, delta, tee, state, p) in enumerate(fixtures):
        n, _, pref = (
            profiles[idx]
            if idx is not None
            else (
                "guest",
                "Member",
                "兩人同行，偏好早場，想請熟悉球場的球友協助掌握速度。",
            )
        )
        course, area = courses[k]
        day = today + timedelta(days=delta)
        fee = (
            q("select price from players where name=%s", (p,)).fetchone()["price"]
            if p
            else None
        )
        done = state in ("done", "settled")
        reason = {
            "issue": "球場因雷雨中止，請協助確認已完成洞數與費用。",
            "refunded": "球場臨時封場，已取消並退費。",
        }.get(state, "")
        age = max(0, -delta) + (6 if delta < 0 else 0)
        assigned = "橙子" if i == 14 else "周森" if i == 15 else "desk" if p else None
        oid = q(
            """insert into orders(owner,course,area,day,tee,holes,preference,status,player,fee,extra,rate,paid,customer_done,player_done,reason,broker,assigned,created,deadline)
        values(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,20,%s,%s,%s,%s,%s,%s,now()-%s*interval '1 day',%s) returning id""",
            (
                n,
                course,
                area,
                day,
                tee,
                9 if k == 2 else 18,
                pref,
                state,
                p,
                fee,
                3600 if p else None,
                fee * 6 // 5 if done or state in ("paid", "issue") else 0,
                done,
                done,
                reason,
                "desk" if p else None,
                assigned,
                age,
                day + timedelta(days=2) if done else None,
            ),
        ).fetchone()["id"]
        if state == "hold":
            q(
                "update orders set deadline=now()+interval '15 minutes' where id=%s",
                (oid,),
            )
        if p:
            outcome = {"declined": "no", "invited": "pending"}.get(state, "yes")
            q(
                "insert into quotes(booking,player,fee,rate,extra,agent,outcome,created) select id,player,fee,rate,extra,broker,%s,created from orders where id=%s",
                (outcome, oid),
            )
        if state == "settled":
            q(
                "insert into reviews values(%s,%s,%s,%s)",
                (
                    oid,
                    p,
                    [5, 4, 5][i],
                    [
                        "提前到場，節奏掌握得很好。",
                        "逆風選桿的建議很有幫助。",
                        "第二次同組，推桿穩定許多。",
                    ][i],
                ),
            )
        if state == "paid":
            for actor, msg in [
                (n, "方便提前半小時在會館報到處碰面嗎？"),
                (p, "可以，我會先確認出發台再過去。"),
            ]:
                q(
                    "insert into chats(booking,author,body) values(%s,%s,%s)",
                    (oid, actor, msg),
                )
        if state == "issue":
            q(
                "insert into cases(actor,kind,body) values(%s,'球局爭議',%s)",
                (n, f"#{oid} {reason}"),
            )
        q(
            "insert into events(actor,action,ref) select 'desk','sandbox.'||status,id::text from orders where id=%s",
            (oid,),
        )
        print(oid, n, course, state, p)
    q(
        "insert into cases(actor,kind,body) values('張嘉欣','VIP 專員','想在開球前先確認日文同行的集合地點。')"
    )
