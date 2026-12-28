import os
import requests, uuid, base64, time
from datetime import date, timedelta

url = os.environ.get("BASE_URL", "http://127.0.0.1:8080")


def action(c, a, ok=True, **d):
    r = c.post(url + "/api/" + a, headers={"X-Club": "1"}, json=d, timeout=10)
    assert r.status_code == (200 if ok else 409), (a, r.status_code, r.text)
    return r.json()


def state(c):
    return c.get(url + "/api/state", timeout=10).json()


def account(n, create=False):
    c = requests.Session()
    action(c, "register" if create else "login", name=n, password="ClubDemo88")
    return c


uid = "qa" + uuid.uuid4().hex[:9]
c = account(uid, True)
p = account("Ivy")
a = account("desk")
other = account("guest")
action(c, "favorite", player="Ivy", on=True)
assert "Ivy" in state(account(uid))["favorites"]
action(c, "tier", tier="Black")
assert state(c)["account"]["tier"] == "Black"
code = action(c, "code")["code"]
action(c, "verify", code=code, mfa=True)
action(c, "verify", False, code=code)
z = requests.Session()
creds = dict(name=uid, password="ClubDemo88")
code = action(z, "login", **creds)["code"]
assert not state(z)["name"]
action(z, "login", **creds, code=code)
assert state(z)["name"] == uid
photo = base64.b64encode(open("web/public/p4.webp", "rb").read()).decode()
action(p, "media/upload", False, image=photo, consent=False)
action(p, "media/upload", image=photo, consent=True)
key = next(x["photo"] for x in state(c)["players"] if x["name"] == "Ivy")
path = url + "/api/media/" + key
assert requests.get(path).headers["content-type"] == "image/webp"
action(p, "post", body=uid)
post = state(c)["posts"][0]
assert post["body"] == uid
profile = dict(bio="測試", course="桃園", language="中文")
action(p, "profile", **profile)
assert requests.get(path).status_code == 409 and not any(
    x["author"] == "Ivy" for x in state(c)["posts"]
)
action(p, "profile", **profile, visible="on")
action(p, "deletepost", id=post["id"])
action(c, "report", target="Ivy", reason="測試")
r = state(a)["reports"][0]
assert not state(other)["reports"]
action(a, "resolve", id=r["id"])
assert not state(a)["reports"]
day = str(date.today() + timedelta(days=90))
action(
    c,
    "book",
    area="桃園",
    day=day,
    holes=9,
    tee="08:10",
    course="桃園",
    preference="Ivy",
)
i = state(c)["orders"][0]["id"]
action(c, "reschedule", id=i, day=str(date.today() + timedelta(days=91)))
action(a, "invite", player="Ivy", id=i, rate=15, fee=3000, extra=3200)
action(c, "chat", False, id=i, body="未成立")
action(p, "quoted", id=i)
action(c, "hold", id=i)
action(c, "pay", id=i)
assert state(c)["orders"][0]["paid"] == 3450
action(c, "chat", id=i, body="測試")
assert state(p)["chats"][0]["body"] == "測試"
assert not any(x["booking"] == i for x in state(other)["chats"])
action(other, "chat", False, id=i, body="越權")
action(p, "protect", id=i)
action(c, "chat", False, id=i, body="封鎖後")
action(a, "refund", id=i, reason="測試")
time.sleep(2)
assert state(c)["inbox"][0]["sent"]
print(
    "PASS favorites, tier, OTP replay, MFA simulation, media consent, visibility, posts, reports, rescheduling, commission, chat, notification"
)
for provider in ["Google", "LINE"]:
    d = requests.Session()
    action(d, "social", provider=provider)
    assert state(d)["name"] == "Demo-" + provider
action(
    c,
    "book",
    area="新北",
    course="林口",
    day=day,
    tee="08:30",
    holes=18,
    preference="穩定快打",
)
i = state(c)["orders"][0]["id"]
action(a, "invite", id=i, player="Mia", fee=3000, extra=4000)
action(a, "alternative", id=i, player="Ariel", fee=3600)
action(a, "alternative", id=i, player="Naomi", fee=2800)
action(a, "alternative", False, id=i, player="Leo", fee=3000)
action(other, "reply", False, id=i, reply="yes")
action(account("Ariel"), "reply", id=i, reply="yes")
action(account("Naomi"), "reply", id=i, reply="no")
assert [x["candidate"] for x in state(c)["options"] if x["booking"] == i] == ["Ariel"]
action(c, "choose", False, id=i, player="Naomi")
action(c, "choose", id=i, player="Ariel")
assert state(c)["orders"][0]["fee"] == 3600
action(c, "cancelled", id=i)
print("PASS social simulation, multiple candidates, declined quote isolation")
