import os
from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    for kind, model in [("webkit", "iPhone 13"), ("chromium", "Pixel 5")]:
        browser = getattr(p, kind).launch(
            **(
                {
                    "executable_path": os.environ.get(
                        "BROWSER_PATH", "/usr/bin/chromium"
                    ),
                    "args": ["--no-sandbox"],
                }
                if kind == "chromium"
                else {}
            )
        )
        t = browser.new_page(**p.devices[model])
        t.set_default_timeout(12000)
        errors = []
        t.on("pageerror", lambda e: errors.append(str(e)))
        t.goto(os.environ.get("BASE_URL", "http://127.0.0.1:8080"))
        t.locator("article").first.wait_for()
        assert t.evaluate("document.documentElement.scrollWidth<=innerWidth")
        t.get_by_label("搜尋球友").fill("Mia")
        assert t.locator("article").count() == 1
        t.locator(".card").first.click()
        t.get_by_text("邀請 Mia", exact=True).click()
        t.fill("[name=name]", "guest")
        t.fill("[name=password]", "ClubDemo88")
        t.locator("dialog .solid").click()
        t.locator("dialog [name=course]").wait_for()
        t.locator("dialog [aria-label=關閉]").click()
        t.locator(".login").click()
        t.get_by_text("會員中心", exact=True).click()
        t.get_by_text("會員等級 · 免費模擬", exact=True).click()
        assert not errors, errors
        print(kind, browser.version, model, "PASS")
        browser.close()
