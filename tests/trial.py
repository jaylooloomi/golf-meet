import os

"""Only run against an isolated local demo project."""

from datetime import date, timedelta
import subprocess
import uuid, sys, requests, concurrent.futures
from playwright.sync_api import sync_playwright

url = os.environ.get("BASE_URL", "http://127.0.0.1:8080")


def act(c, a, ok=True, **d):
    r = c.post(url + "/api/" + a, json=d, headers={"X-Club": "1"}, timeout=10)
    assert r.status_code == (200 if ok else 409), (a, r.status_code, r.text)


def account(n, reg=False):
    c = requests.Session()
    act(c, "register" if reg else "login", name=n, password="ClubDemo88")
    return c


def state(c):
    return c.get(url + "/api/state", timeout=10).json()


def advance(i):
    assert type(i) == int
    subprocess.run(
        [
            "docker",
            "compose",
            "exec",
            "-T",
            "db",
            "psql",
            "-U",
            "postgres",
            "-v",
            "ON_ERROR_STOP=1",
            "-c",
            f"update orders set deadline=now()-interval '1 second' where id={i} and course in ('林口測試場','競爭場次')",
        ],
        stdout=subprocess.DEVNULL,
        check=True,
    )


def trial(j, browser):
    uid = uuid.uuid4().hex[:12]
    day = str(base_day + timedelta(days=j))
    w = [320, 390, 768, 1024, 1440][j % 5]
    page = browser.new_page(viewport={"width": w, "height": 850})
    page.set_default_timeout(15000)
    errors = []
    page.on("pageerror", lambda e: errors.append(e))
    page.goto(url)
    page.locator("article").first.wait_for()
    assert page.evaluate("document.documentElement.scrollWidth") == w
    assert page.evaluate(
        "Array.from(document.images).every(x=>x.naturalWidth>0 || !x.complete)"
    )

    def click(x):
        page.get_by_role("button", name=x, exact=True).click()

    assert page.evaluate(
        "Array.from(document.querySelectorAll('audio')).every(a=>a.paused)"
    )
    click("球場音樂")
    for idx in [1, 2, 0, 3, 4, 5]:
        page.locator(".mixer>button").nth([1, 2, 0, 3, 4, 5].index(idx)).click()
        page.wait_for_function(
            """i=>Array.from(document.querySelectorAll('audio')).every((a,k)=>k===i||k===5 ? !a.paused&&a.currentTime>0&&a.loop : a.paused)""",
            arg=idx,
        )
    click("球場自然聲")
    page.wait_for_function(
        "Array.from(document.querySelectorAll('audio')).every(a=>a.paused)"
    )
    click("收合音樂")
    click("登入 / 註冊")
    click("建立新帳號")
    page.fill("[name=name]", uid)
    page.fill("[name=password]", "ClubDemo88")
    page.check("[type=checkbox]")
    click("註冊")
    page.get_by_text("登出", exact=True).wait_for()
    click("關閉")
    click("收藏 Mia")
    click("我的收藏")
    assert page.locator("article").count() == 1
    page.locator(".card").first.click()
    click("邀請 Mia")
    page.fill("dialog [name=day]", day)
    page.fill("dialog [name=course]", "林口測試場")
    click("送出需求")
    page.locator("dialog section").first.wait_for()
    client = requests.Session()
    for cookie in page.context.cookies():
        client.cookies.set(cookie["name"], cookie["value"])
    admin = account("desk")
    player = account("Mia")
    other = account("u" + uid, True)
    order = state(client)["orders"][0]
    i = order["id"]
    assert order["owner"] == uid and order["day"] == day and not state(other)["orders"]
    act(other, "invite", False, id=i)
    act(client, "pay", False, id=i)

    def invite(k, ok=True):
        act(admin, "invite", ok, id=k, player="Mia", fee=3000 + j, extra=4000)

    act(player, "off", day=day)
    invite(i, False)
    act(player, "off", day=day)
    act(client, "block", target="Mia")
    invite(i, False)
    act(client, "block", target="Mia")
    invite(i)
    act(player, "declined", id=i)
    invite(i)
    act(other, "quoted", False, id=i)
    act(player, "quoted", id=i)
    act(client, "hold", id=i)
    advance(i)
    assert state(client)["orders"][0]["status"] == "expired"
    act(client, "pay", False, id=i)
    invite(i)
    act(player, "quoted", id=i)
    act(
        other,
        "book",
        area="新北",
        day=day,
        tee="08:00",
        holes=9,
        course="競爭場次",
        preference="Mia",
    )
    k = state(other)["orders"][0]["id"]
    invite(k)
    act(player, "quoted", id=k)

    def hold(pair):
        c, key = pair
        return c.post(
            url + "/api/hold", json={"id": key}, headers={"X-Club": "1"}, timeout=10
        ).status_code

    with concurrent.futures.ThreadPoolExecutor(2) as ex:
        results = list(ex.map(hold, [(client, i), (other, k)]))
    assert sorted(results) == [200, 409], results
    if results[1] == 200:
        client, other, i, k = other, client, k, i
    act(other, "cancelled", id=k)
    act(client, "pay", id=i)
    act(client, "pay", False, id=i)
    assert state(client)["orders"][0]["paid"] == round((3000 + j) * 1.2)
    act(player, "finish", id=i)
    act(client, "finish", id=i)
    assert state(client)["orders"][0]["status"] == "done"
    act(admin, "settle", False, id=i)
    if j % 2:
        act(client, "issue", id=i, reason="雨天")
        act(admin, "settle", False, id=i)
        act(admin, "refund", id=i, reason="停打")
        o = state(client)["orders"][0]
        assert o["status"] == "refunded" and o["paid"] == 0
    else:
        advance(i)
        act(admin, "settle", id=i)
        assert state(client)["orders"][0]["status"] == "settled"
        act(client, "review", id=i, stars=5, body="沙盒測試")
        act(client, "review", False, id=i, stars=5, body="沙盒測試")
    act(other, "apply", area="台北", bio="沙盒測試", years=4, consent="on")
    act(admin, "approve", player=state(other)["name"])
    assert state(other)["role"] == "player"
    assert not errors, errors
    page.close()
    print(f"{j:02d} PASS width={w} order={i} competing={k}", flush=True)


base_day = date.fromisoformat(
    os.environ.get("START_DAY")
    or subprocess.check_output(
        [
            "docker",
            "compose",
            "exec",
            "-T",
            "db",
            "psql",
            "-U",
            "postgres",
            "-Atc",
            "select greatest(current_date+10,max(day)+1) from orders",
        ],
        text=True,
    ).strip()
)
with sync_playwright() as p:
    browser = p.chromium.launch(
        executable_path=os.environ.get("BROWSER_PATH", "/usr/bin/chromium"),
        args=["--no-sandbox"],
    )
    for j in range(int(sys.argv[2]) if len(sys.argv) > 2 else 1, int(sys.argv[1]) + 1):
        trial(j, browser)
