"""Run against a seeded sandbox only. Leaves one cancelled test booking."""

import os, requests, uuid
from playwright.sync_api import sync_playwright
from datetime import datetime, timedelta, timezone
from urllib.parse import urlparse

base = os.getenv("BASE_URL", "http://127.0.0.1:8080").rstrip("/")
assert urlparse(base).hostname in ("localhost", "127.0.0.1")


def call(s, a, ok=True, **kwargs):
    r = s.post(base + "/api/" + a, json=kwargs, headers={"X-Club": "1"}, timeout=10)
    assert r.status_code == (200 if ok else 409), (a, r.status_code, r.text[:100])


def get(s):
    return s.get(base + "/api/state", timeout=15).json()["orders"]


def login(n):
    s = requests.Session()
    call(s, "login", name=n, password="ClubDemo88")
    return s


a = login("desk")
b = login("橙子")
g = login("guest")
day = (
    (datetime.now(timezone(timedelta(hours=8))) + timedelta(days=126))
    .date()
    .isoformat()
)
pref = "Broker QA " + uuid.uuid4().hex[:10]
call(
    g,
    "book",
    area="桃園",
    day=day,
    course="大溪高爾夫俱樂部",
    tee="08:15",
    holes=18,
    preference=pref,
)
i = next(x["id"] for x in get(g) if x["preference"] == pref and x["status"] == "new")
print("Created", i, flush=True)
try:
    assert not any(x["id"] == i for x in get(b))
    call(b, "invite", False, id=i, player="子維", fee=3800, rate=20, extra=3600)
    call(b, "v3/assign", False, id=i, target="橙子")
    call(a, "v3/assign", id=i, target="橙子")
    assert all(x["assigned"] == "橙子" for x in get(b))
    print(
        "Scope, rejection before assignment, rejection of self-assignment and admin assignment PASS",
        flush=True,
    )
    with sync_playwright() as pw:
        browser = pw.chromium.launch(
            executable_path=os.environ.get("BROWSER_PATH", "/usr/bin/chromium"),
            args=["--no-sandbox"],
        )
        p = browser.new_page(viewport={"width": 390, "height": 870})
        p.set_default_timeout(18000)
        errors = []
        p.on("pageerror", lambda e: errors.append(str(e)))
        p.goto(base + "/admin#orders")
        p.fill("[name=name]", "橙子")
        p.fill("[name=password]", "ClubDemo88")
        p.locator('[data-act="/login"] button').click()
        p.locator('[data-act="/logout"]').wait_for()
        assert not p.locator('[data-act="assign"]').count()
        assert p.locator("details").count() == len(get(b))
        form = p.locator('form[data-act="/invite"]').filter(
            has=p.locator(f'input[name=id][value="{i}"]')
        )
        form.locator("xpath=ancestor::details/summary").click()
        form.locator("select").select_option("子維")
        form.locator("[name=fee]").fill("3800")
        form.locator("[name=extra]").fill("3600")
        for lang in (1, 2, 0):
            p.locator(f'[data-locale="{lang}"]').click()
            assert form.locator("select").input_value() == "子維"
            assert form.locator("[name=fee]").input_value() == "3800"
            assert p.evaluate("document.documentElement.scrollWidth <= innerWidth")
        with p.expect_response(base + "/api/invite") as response:
            form.locator("button").click()
        assert response.value.ok, response.value.text()
        o = next(x for x in get(g) if x["id"] == i)
        assert (
            o["broker"] == "橙子"
            and o["status"] == "invited"
            and o["player"] == "子維"
            and o["fee"] == 3800
        )
        print("Broker invite saved, player and member assignment PASS", flush=True)
        p.locator('nav a[href="#crm"]').click()
        p.locator("#search").wait_for()
        p.locator("#search").fill("林柏宇")
        assert p.locator("details:visible").count() == 1
        assert not p.locator('[data-act="role"]').count()
        print("CRM search and non-admin controls PASS", flush=True)
        assert not errors, errors
        browser.close()
finally:
    call(g, "cancelled", id=i)
    print("Cancelled own temporary order", i)
