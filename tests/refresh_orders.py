"""Two open workspaces, one real invitation. Use only a seeded local sandbox."""

import os
from datetime import datetime, timedelta, timezone
from urllib.parse import urlparse
from uuid import uuid4

import requests
from playwright.sync_api import expect, sync_playwright

base = os.getenv("BASE_URL", "http://127.0.0.1:8080").rstrip("/")
assert urlparse(base).hostname in {"localhost", "127.0.0.1"}
api = base + "/api/"
headers = {"X-Club": "1"}
course = "Refresh QA " + uuid4().hex[:10]
errors = []


def post(session, action, **data):
    r = session.post(api + action, json=data, headers=headers, timeout=15)
    assert r.ok, (action, r.status_code, r.text[:120])


def login(name):
    session = requests.Session()
    post(session, "login", name=name, password="ClubDemo88")
    return session


def booking():
    response = owner.get(api + "state", timeout=15)
    response.raise_for_status()
    return next(o for o in response.json()["orders"] if o["course"] == course)


def workspace(browser, name, path, width):
    page = browser.new_page(viewport={"width": width, "height": 850})
    page.set_default_timeout(20000)
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("dialog", lambda d: d.accept())
    page.goto(base + path)
    page.fill("[name=name]", name)
    page.fill("[name=password]", "ClubDemo88")
    page.locator('form[data-act="/login"] button').click()
    page.locator(f'nav a.sel[href="#{path.split("#")[1]}"]').wait_for()
    # Any reload or cross-document navigation would erase the marker.
    page.evaluate("token => window.testDocument = token", course)
    return page


def changed(page):
    page.bring_to_front()
    button = page.locator("[data-refresh-orders]")
    expect(button).to_be_visible(timeout=20000)
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    button.click()
    expect(button).to_be_hidden(timeout=10000)


def exercise(browser, oid):
    broker = workspace(browser, "橙子", "/admin?lang=en#orders", 1280)
    studio = workspace(browser, "Mia", "/studio?lang=ja#rounds", 390)
    order = broker.locator("details").filter(has_text=course)
    target = f'input[name=id][value="{oid}"]'
    invitation = studio.locator('form[data-act="/quoted"]').filter(
        has=studio.locator(target)
    )
    expect(invitation).to_have_count(0)
    broker.bring_to_front()
    order.locator("summary").click()
    form = order.locator('form[data-act="/invite"]')
    form.locator("select").select_option("Mia")
    form.locator("[name=fee]").fill("3210")
    with broker.expect_response(api + "invite") as sent:
        form.locator("button").click()
    assert sent.value.ok, sent.value.status
    expect(order.locator("summary")).to_contain_text("Invited")
    changed(studio)
    expect(invitation).to_be_visible()
    with studio.expect_response(api + "quoted") as accepted:
        invitation.locator("button").click()
    assert accepted.value.ok, accepted.value.status
    expect(invitation).to_have_count(0)
    changed(broker)
    expect(order.locator("summary")).to_contain_text("Awaiting approval")
    assert booking()["status"] == "quoted"
    for page in (studio, broker):
        assert page.evaluate("window.testDocument") == course
    assert not errors, errors


owner, admin = login("guest"), login("desk")
day = datetime.now(timezone(timedelta(hours=8))).date() + timedelta(days=790)
post(
    owner, "book", area="新北", day=day.isoformat(), tee="08:30",
    course=course, holes=9, preference="Mia",
)
oid = booking()["id"]
try:
    post(admin, "v3/assign", id=oid, target="橙子")
    with sync_playwright() as pw:
        browser = pw.chromium.launch(
            executable_path=os.getenv("BROWSER_PATH", "/usr/bin/chromium"),
            args=["--no-sandbox"],
        )
        exercise(browser, oid)
        browser.close()
finally:
    post(owner, "cancelled", id=oid)

print(f"PASS #{oid} broker → player → broker, EN/JA, no reload")
