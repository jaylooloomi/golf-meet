"""Sandbox-only V3 API acceptance across separate accounts."""

from datetime import date, timedelta
import requests, os, base64, uuid, subprocess, tempfile

base = os.getenv("BASE_URL", "http://127.0.0.1:8080") + "/api/"


def post(c, a, ok=True, **d):
    r = c.post(
        base + (a[1:] if a.startswith("/") else "v3/" + a),
        json=d,
        headers={"x-club": "1"},
        timeout=60,
    )
    assert r.status_code == (200 if ok else 409), (a, r.status_code, r.text[:200])
    return r.json()


def login(name, new=False):
    c = requests.Session()
    post(c, "/register" if new else "/login", name=name, password="ClubDemo88")
    return c


def hub(c):
    r = c.get(base + "v3/portal")
    assert r.ok, r.text
    return r.json()


def state(c):
    return c.get(base + "state").json()


uid = uuid.uuid4().hex[:10]
a = login("desk")
p = login("Mia")
u = login(uid, True)
other = login("guest")
assert not hub(u).get("people")
post(u, "crm", False, target="desk", note="denied")
post(a, "crm", target=uid, note="早場", tags="回訪")
assert next(x for x in hub(a)["people"] if x["name"] == uid)["note"] == "早場"
post(a, "disable", target=uid)
assert not state(u)["name"]
post(a, "enable", target=uid)
u = login(uid)
ref = hub(u)["self"]["code"]
b = requests.Session()
post(b, "/register", name="b" + uid, password="ClubDemo88", referral=ref)
assert hub(u)["referrals"] == 1
post(a, "role", target="b" + uid, role="broker")
b = login("b" + uid)
post(b, "disable", False, target=uid)
post(u, "ticket", kind="客服", body="測試")
t = hub(u)["cases"][0]
post(a, "answer", id=t["id"], answer="收到")
assert hub(u)["cases"][0]["answer"] == "收到"
post(u, "visit", target="Mia")
assert any(x["visitor"] == uid for x in hub(p)["visits"])
pic = base64.b64encode(open("web/public/p1.webp", "rb").read()).decode()
post(p, "upload", consent="on", kind="album", scope="private", file=pic, caption="測試")
asset = hub(p)["assets"][0]["id"]
url = base + "v3/file/" + str(asset)
assert u.get(url).status_code == 409
post(a, "review", id=asset, status="approved")
assert u.get(url).status_code == 409
post(p, "grant", id=asset, target=uid)
assert u.get(url).ok
post(p, "revoke", id=asset, target=uid)
assert u.get(url).status_code == 409
post(p, "remove", id=asset)
post(p, "upload", kind="story", consent="on", file=pic)
assert hub(p)["assets"][0]["expires"]
post(u, "upload", kind="identity", consent="on", file=pic, scope="public")
e = hub(u)["assets"][0]
assert e["scope"] == "private"
assert (
    a.get(base + "v3/file/" + str(e["id"])).ok
    and not b.get(base + "v3/file/" + str(e["id"])).ok
)
if os.getenv("VIDEO_FIXTURE"):
    data = base64.b64encode(open(os.environ["VIDEO_FIXTURE"], "rb").read()).decode()
    post(p, "upload", kind="clip", consent="on", file=data, scope="public")
    clip = hub(p)["assets"][0]
    post(a, "review", id=clip["id"], status="approved")
    assert (
        u.get(base + "v3/file/" + str(clip["id"])).headers["content-type"]
        == "video/mp4"
    )
post(p, "/post", body=uid)
pid = state(u)["posts"][0]["id"]
post(u, "like", id=pid)
post(u, "reply", id=pid, body="邀球")
assert any(x["post"] == pid and x["mine"] for x in hub(u)["likes"])
day = str(date.today() + timedelta(days=720 + int(uid[:5], 16) % 5000))
newday = str(date.fromisoformat(day) + timedelta(days=1))
post(u, "game", course="北部", kind="private", capacity=2, day=day, guests="Mia")
g = next(x for x in hub(p)["games"] if x["host"] == uid)
post(other, "join", False, id=g["id"])
post(p, "join", id=g["id"])
for t in ["06:00", "12:00"]:
    post(p, "shift", day=day, start=t, end="12:00" if t == "06:00" else "18:00")


def order(tee, ok=True):
    post(
        u,
        "/book",
        area="新北",
        course="測試",
        day=day,
        tee=tee,
        holes=18,
        preference="Mia",
    )
    i = state(u)["orders"][0]["id"]
    post(a, "assign", id=i, target="b" + uid)
    post(b, "/invite", ok, id=i, player="Mia", rate=20, fee=3000, extra=1000)
    if ok:
        post(p, "/quoted", id=i)
        post(u, "/hold", id=i)
        post(u, "/pay", id=i)
    else:
        post(u, "/cancelled", id=i)
    return i


i = order("06:00")
j = order("12:00")
order("09:00", False)
post(u, "propose", id=i, day=newday, tee="07:00")
post(u, "agree", False, id=i)
post(p, "agree", id=i)
assert next(x for x in state(u)["orders"] if x["id"] == i)["day"] == newday
post(p, "arrive", id=i)
post(p, "leave", id=i)
post(u, "uploadchat", id=i, file=pic, consent="on")
post(u, "/chat", id=i, body="早安")
post(p, "read", id=i)
assert next(x for x in state(u)["chats"] if x["booking"] == i)["seen"]
assert len(hub(b)["quotes"]) == 2
for x in (i, j):
    post(a, "/refund", id=x, reason="驗收")
post(u, "export")
mail = uid + "@example.invalid"
otp = post(u, "request", channel="email", target=mail)["sample"]
post(u, "confirm", channel="email", target=mail, otp=otp)
otp = post(other, "recover", name=uid)["sample"]
post(other, "reset", name=uid, otp=otp, password="Sandbox8888")
assert not state(u)["name"]
post(u, "/login", name=uid, password="Sandbox8888")
post(u, "erase", target=uid, password="Sandbox8888")
assert not state(u)["name"]
print("V3 API PASS")
