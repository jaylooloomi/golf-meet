"""Seeded admin smoke test. Change only browser responses, never the database."""
import os
from playwright.sync_api import expect, sync_playwright

base = os.getenv("BASE_URL", "http://127.0.0.1:8080")
with sync_playwright() as pw:
    browser = pw.chromium.launch(
        executable_path=os.getenv("BROWSER_PATH", "/usr/bin/chromium"),
        args=["--no-sandbox"],
    )
    page = browser.new_page(viewport={"width": 390, "height": 844})
    page.set_default_timeout(10000)
    page.goto(base + "/admin#overview")
    page.fill("[name=name]", "desk")
    page.fill("[name=password]", "ClubDemo88")
    page.locator('form[data-act="/login"] button').click()
    page.locator(".taskLink").first.wait_for()
    items = page.request.get(base + "/api/state").json()["orders"]
    work = [o for o in items if o["status"] in ("new", "declined", "expired", "issue")]
    assert any(o["status"] == "declined" for o in work[:10])
    assert page.locator(".taskLink").evaluate_all("els=>els.map(e=>e.hash)") == [
        f"#orders:{o['id']}" for o in work[:10]
    ]
    oid = next(o["id"] for o in work[:10] if o["status"] == "declined")
    page.locator(f'a[href="#orders:{oid}"]').click()
    fee = page.locator(f'details[data-order="{oid}"][open] [name=fee]')
    fee.fill("3780")
    page.route("**/api/state", lambda route: route.abort())
    page.evaluate("pollOrders()")
    banner = page.locator("#orderUpdate")
    expect(banner).to_contain_text("暫時無法同步")
    expect(banner).to_be_visible()
    page.unroute("**/api/state")
    page.evaluate("pollOrders()")
    expect(banner).to_be_hidden()

    def updated(route):
        response = route.fetch()
        data = response.json()
        next(o for o in data["orders"] if o["id"] == oid)["status"] = "invited"
        route.fulfill(response=response, json=data)

    page.route("**/api/state", updated)
    page.evaluate("pollOrders()")
    expect(banner).to_be_visible()
    for width in [320, 390, 768, 1440]:
        page.set_viewport_size({"width": width, "height": 844})
        for i, text in enumerate(["預約有新進度", "Booking updates", "予約に更新があります"]):
            page.locator(f'[data-locale="{i}"]').click()
            expect(banner).to_contain_text(text)
            assert banner.evaluate("e=>e.scrollWidth <= e.clientWidth")
            expect(fee).to_have_value("3780")
            if os.getenv("CAPTURE") and i == 0 and width in (390, 1440):
                fee.scroll_into_view_if_needed()
                page.screenshot(path=f"/tmp/order-{width}.png")
    prompts = []
    def dismiss(dialog):
        prompts.append(dialog.message)
        dialog.dismiss()
    page.once("dialog", dismiss)
    banner.locator("button").click()
    assert prompts == ["未送信の内容を破棄して更新しますか？"]
    expect(fee).to_have_value("3780")
    page.unroute_all(behavior="wait")
    browser.close()
    print("PASS declined deep link, sync failure, draft and localized refresh")
