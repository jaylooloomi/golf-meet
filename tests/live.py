import os
from playwright.sync_api import sync_playwright
from datetime import date, timedelta
import requests, subprocess, time

url = os.environ.get("BASE_URL", "http://127.0.0.1:8080")


def call(c, a, **d):
    r = c.post(url + "/api/" + a, json=d, headers={"X-Club": "1"})
    assert r.ok, r.text


def login(n):
    c = requests.Session()
    call(c, "login", name=n, password="ClubDemo88")
    return c


guest, admin, player = map(login, ["guest", "desk", "Ethan"])


def state(c):
    return c.get(url + "/api/state").json()


def new(day):
    call(
        guest,
        "book",
        area="桃園",
        day=str(date.today() + timedelta(days=day)),
        course="桃園測試",
        tee="09:00",
        holes=18,
        preference="Ethan",
    )
    i = state(guest)["orders"][0]["id"]
    call(admin, "invite", id=i, player="Ethan", fee=3000, extra=3200)
    call(player, "quoted", id=i)
    call(guest, "hold", id=i)
    return i


i = new(27)


def sql(q):
    return subprocess.check_output(
        ["docker", "compose", "exec", "-T", "db", "psql", "-U", "postgres", "-Atc", q],
        text=True,
    ).strip()


sql(
    f"update orders set deadline=now()-interval '1 minute' where id={i} and course='桃園測試'"
)
time.sleep(3)
assert sql(f"select status from orders where id={i}") == "expired"
call(guest, "cancelled", id=i)
print("Worker expiry PASS", flush=True)
i = new(29)
call(guest, "pay", id=i)
with sync_playwright() as p:
    b = p.chromium.launch(
        executable_path=os.environ.get("BROWSER_PATH", "/usr/bin/chromium"),
        args=["--no-sandbox"],
    )
    t = b.new_page()
    t.set_default_timeout(20000)
    t.goto(url)
    t.locator("article").first.wait_for()
    t.locator(".login").click()
    t.fill("[name=name]", "Ethan")
    t.fill("[name=password]", "ClubDemo88")
    t.locator("dialog .solid").click()
    t.get_by_text("球局邀請卡與對話", exact=True).click()
    time.sleep(1)
    start = time.monotonic()
    call(guest, "chat", id=i, body="我們在大廳見")
    t.get_by_text("同組球友 · 我們在大廳見", exact=True).wait_for(timeout=10000)
    print("WebSocket refresh PASS %.2fs" % (time.monotonic() - start), flush=True)
call(admin, "refund", id=i, reason="通訊驗收")
