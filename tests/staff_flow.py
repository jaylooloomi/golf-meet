"""Administrator delegates a new ticket to a temporary support account."""

import os
import uuid
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright

root = os.getenv("BASE_URL", "http://127.0.0.1:8080").rstrip("/")
assert urlparse(root).hostname in ("localhost", "127.0.0.1")
name = "StaffQA" + uuid.uuid4().hex[:8]
password = "ClubDemo88"
headers = {"X-Club": "1"}

with sync_playwright() as pw:
    b = pw.chromium.launch(
        executable_path=os.getenv("BROWSER_PATH", "/usr/bin/chromium"),
        args=["--no-sandbox"],
    )
    admin = b.new_page(viewport={"width": 390, "height": 844})
    staff = b.new_page(viewport={"width": 1280, "height": 900})
    guest = b.new_page()

    def post(page, key, **fields):
        return page.request.post(root + "/api/" + key, headers=headers, data=fields)

    def portal(page):
        return page.request.get(root + "/api/v3/portal").json()

    def login(page, who, lang, tab):
        page.set_default_timeout(12000)
        page.on("dialog", lambda d: d.accept())
        page.goto(f"{root}/admin?lang={lang}#{tab}")
        page.fill("[name=name]", who)
        page.fill("[name=password]", password)
        page.locator('[data-act="/login"] button').click()
        page.locator(f'nav .sel[href="#{tab}"]').wait_for()
        assert page.evaluate("document.documentElement.lang") == lang

    assert post(staff, "register", name=name, password=password).ok
    assert post(staff, "logout").ok
    assert post(guest, "login", name="guest", password=password).ok
    assert post(guest, "v3/ticket", kind="客服", body=name).ok
    login(admin, "desk", "en", "crm")

    def submit(page, form, key):
        with page.expect_response(root + "/api/v3/" + key) as response:
            form.locator("button").click()
        assert response.value.ok, response.value.text()

    def record():
        admin.fill("#search", name)
        row = admin.locator("details:visible").filter(has_text=name).first
        if not row.evaluate("x=>x.open"):
            row.locator("summary").click()
        return row

    try:
        row = record()
        form = row.locator('[data-act="role"]')
        form.locator("select").select_option("support")
        admin.locator('[data-locale="2"]').click()
        assert form.locator("select").input_value() == "support"
        submit(admin, form, "role")
        login(staff, name, "ja", "cases")
        assert (
            staff.locator(
                'nav [href="#orders"],nav [href="#audit"],nav [href="#cms"]'
            ).count()
            == 0
        )
        assert not portal(staff).get("checks")
        assert post(staff, "v3/role", target=name, role="admin").status == 409
        assert post(staff, "v3/assign", id=1, target=name).status == 409
        ticket = staff.locator("section").filter(has_text=name).first
        ticket.locator("[name=answer]").fill("Resolved " + name)
        staff.locator('[data-locale="1"]').click()
        submit(staff, ticket.locator("form"), "answer")
        assert any(
            t["body"] == name and t["answer"] == "Resolved " + name
            for t in portal(guest)["cases"]
        )
        admin.locator('nav [href="#audit"]').click()
        admin.locator('nav .sel[href="#audit"]').wait_for()
        assert name in admin.locator("#content").inner_text()
    finally:
        assert post(admin, "v3/disable", target=name).ok
        assert not staff.request.get(root + "/api/state").json()["name"]
    b.close()
    print("PASS admin role delegation, support scope, case reply, audit and revocation")
