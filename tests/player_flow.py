"""Player acceptance on an isolated sandbox order; existing bookings are left untouched."""

import os
from datetime import date, timedelta
from uuid import uuid4
from urllib.parse import urlparse

import requests
from playwright.sync_api import sync_playwright

base = os.getenv("BASE_URL", "http://127.0.0.1:8080").rstrip("/")
assert urlparse(base).hostname in {"localhost", "127.0.0.1"}, "Use a local sandbox"
api = base + "/api/"
headers = {"X-Club": "1"}
token = uuid4().hex[:8]
course = f"Studio QA {token}"
day = (date.today() + timedelta(days=120 + int(token, 16) % 500)).isoformat()


def post(session, path, **data):
    response = session.post(api + path, json=data, headers=headers, timeout=20)
    assert response.ok, (path, response.status_code, response.text[:100])


def login(name):
    session = requests.Session()
    post(session, "login", name=name, password="ClubDemo88")
    return session


def booking(session):
    state = session.get(api + "state", timeout=20).json()
    return next(o for o in state["orders"] if o["course"] == course)


def as_player(oid):
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(
            executable_path=os.getenv("BROWSER_PATH", "/usr/bin/chromium"),
            args=["--no-sandbox"],
        )
        page = browser.new_page(viewport={"width": 390, "height": 844})
        page.set_default_timeout(15000)
        errors = []
        page.on("pageerror", lambda err: errors.append(str(err)))
        page.on("dialog", lambda dialog: dialog.accept())
        page.goto(base + "/studio#rounds")
        page.fill("[name=name]", "Mia")
        page.fill("[name=password]", "ClubDemo88")
        page.locator('form[data-act="/login"] button').click()
        page.locator('a.sel[href="#rounds"]').wait_for()
        page.locator('[data-locale="1"]').click()
        assert page.evaluate("document.documentElement.lang") == "en"

        def player_order():
            state = page.request.get(api + "state").json()
            assert state["role"] == "player" and not state["events"]
            return next(o for o in state["orders"] if o["id"] == oid)

        assert player_order()["status"] == "invited"
        assert not page.request.get(api + "v3/portal").json().get("people")
        assert not page.locator('nav a[href="#crm"],nav a[href="#orders"]').count()
        for action, data in [
            ("v3/assign", {"id": oid, "target": "desk"}),
            ("hold", {"id": oid}),
            ("refund", {"id": oid, "reason": "QA"}),
        ]:
            response = page.request.post(api + action, data=data, headers=headers)
            assert response.status == 409, (action, response.status)

        def submit(action, message=None):
            form = page.locator(f'form[data-act="{action}"]').filter(
                has=page.locator(f'input[name=id][value="{oid}"]')
            )
            if message:
                form.locator("[name=body]").fill(message)
            endpoint = action[1:] if action.startswith("/") else "v3/" + action
            button = form.locator("button").element_handle()
            expected = {
                "/quoted": "Accept",
                "/chat": "送信",
                "arrive": "チェックイン",
                "leave": "チェックアウト",
                "/finish": "終了確認",
            }
            assert button.inner_text().strip() == expected[action], (
                action,
                button.inner_text(),
            )
            with page.expect_response(api + endpoint) as response:
                button.click()
            assert response.value.ok, (action, response.value.status)
            button.wait_for_element_state("hidden")

        submit("/quoted")
        assert booking(customer)["status"] == "quoted"
        post(customer, "hold", id=oid)
        post(customer, "pay", id=oid)
        page.reload()
        page.locator('a.sel[href="#rounds"]').wait_for()
        page.locator('[data-locale="2"]').click()
        assert page.evaluate("document.documentElement.lang") == "ja"
        assert player_order()["status"] == "paid"
        submit("/chat", "Meet at the clubhouse 30 minutes before tee time.")
        state = customer.get(api + "state", timeout=20).json()
        assert any(
            m["booking"] == oid and "clubhouse" in m["body"] for m in state["chats"]
        )
        submit("arrive")
        assert "Mia" in player_order()["arrival"]
        submit("leave")
        assert "Mia" in player_order()["departure"]
        submit("/finish")
        assert player_order()["player_done"]
        post(customer, "finish", id=oid)
        assert booking(customer)["status"] == "done"
        page.locator('a[href="#schedule"]').click()
        page.locator('a.sel[href="#schedule"]').wait_for()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        assert not errors, errors
        browser.close()


customer, admin = login("guest"), login("desk")
post(
    customer,
    "book",
    area="新北",
    day=day,
    course=course,
    tee="07:05",
    holes=9,
    preference="Mia",
)
oid = booking(customer)["id"]
try:
    post(admin, "invite", id=oid, player="Mia", fee=3100, extra=2500)
    as_player(oid)
finally:
    status = booking(customer)["status"]
    if status in ("paid", "done", "issue"):
        post(admin, "refund", id=oid, reason="Sandbox QA")
    elif status in ("new", "invited", "quoted", "hold", "expired", "declined"):
        post(customer, "cancelled", id=oid)
assert booking(customer)["status"] == "refunded"
print(
    f"PASS player #{oid}: EN/JA invitation, role boundaries, chat, check-in/out, finish, schedule"
)
