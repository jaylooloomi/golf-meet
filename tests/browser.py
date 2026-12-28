import os
from playwright.sync_api import sync_playwright
from uuid import uuid4
from datetime import date, timedelta

course = "測試球場" + uuid4().hex[:8]
with sync_playwright() as p:
    b = p.chromium.launch(
        executable_path=os.environ.get("BROWSER_PATH", "/usr/bin/chromium"),
        args=["--no-sandbox"],
    )

    def login(n):
        t = b.new_page()
        t.set_default_timeout(8000)
        t.goto(os.environ.get("BASE_URL", "http://127.0.0.1:8080"))
        t.locator("article").first.wait_for()
        t.locator(".login").click()
        t.fill("[name=name]", n)
        t.fill("[name=password]", "ClubDemo88")
        t.locator("dialog .solid").click()
        t.get_by_text("登出", exact=True).wait_for()
        return t

    def section(t):
        return t.locator("dialog section").filter(has_text=course)

    def refresh(t):
        t.reload()
        t.locator("article").first.wait_for()
        t.locator(".login").click()

    c = login("guest")
    c.get_by_label("關閉", exact=True).click()
    c.locator(".search .solid").click()
    c.fill("dialog [name=day]", str(date.today() + timedelta(days=5)))
    c.fill("dialog [name=course]", course)
    c.locator("dialog .solid").click()
    section(c).wait_for()
    a = login("desk")
    section(a).locator("select").select_option(label="Ariel")
    section(a).get_by_text("發送邀請").click()
    section(a).get_by_text("等待球友回覆", exact=False).wait_for()
    g = login("Ariel")
    section(g).get_by_text("接受邀請").click()
    section(g).get_by_text("待確認報價", exact=False).wait_for()
    refresh(c)
    for x in ["接受報價", "模擬付款", "確認完賽"]:
        section(c).get_by_text(x, exact=True).click()
    section(c).get_by_text("等待雙方確認", exact=False).wait_for()
    refresh(g)
    section(g).get_by_text("確認完賽").click()
    section(g).get_by_text("完賽待結算", exact=False).wait_for()
    refresh(a)
    section(a).locator("[name=reason]").fill("沙盒驗收")
    section(a).get_by_text("全額退款").click()
    section(a).get_by_text("已退款", exact=False).wait_for()
    print("UI PASS")
