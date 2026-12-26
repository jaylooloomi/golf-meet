from playwright.sync_api import sync_playwright
import os

with sync_playwright() as p:
    browser = p.chromium.launch(
        executable_path=os.getenv("BROWSER_PATH", "/usr/bin/chromium"),
        args=["--no-sandbox"],
    )
    t = browser.new_page(viewport={"width": 390, "height": 844})
    t.set_default_timeout(20000)
    errors = []
    t.on("pageerror", lambda e: errors.append(e))
    t.goto(os.getenv("BASE_URL", "http://127.0.0.1:8080"))
    t.locator("article").first.wait_for()
    for scene in ["午後", "黃昏", "晨光"]:
        t.get_by_role("button", name=scene).click()
        assert (
            t.get_by_role("button", name=scene).get_attribute("aria-pressed") == "true"
        )
    t.get_by_text("深淺色", exact=True).click()
    assert t.locator("body").get_attribute("class") == "night"
    t.get_by_text("深淺色", exact=True).click()
    t.locator(".login").click()
    t.fill("[name=name]", "desk")
    t.fill("[name=password]", "ClubDemo88")
    t.locator("dialog .solid").click()
    t.get_by_text("營運中心", exact=True).click()
    t.get_by_placeholder("搜尋球場、地區、客戶或仲介").fill("林口")
    with t.expect_download() as download:
        t.get_by_text("匯出 Excel 用 CSV", exact=True).click()
    assert "訂單,球場,日期" in download.value.path().read_text()
    assert not errors, errors
    print("PASS scene switching, dark theme, dashboard filtering and CSV")
