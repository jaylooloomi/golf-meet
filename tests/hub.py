import os
from playwright.sync_api import sync_playwright

root = os.getenv("BASE_URL", "http://127.0.0.1:8080")
with sync_playwright() as p:
    b = p.chromium.launch(
        executable_path=os.getenv("BROWSER_PATH", "/usr/bin/chromium"),
        args=["--no-sandbox"],
    )
    for width, route, name in [
        (1440, "admin", "desk"),
        (390, "admin", "desk"),
        (390, "studio", "Mia"),
        (320, "club", "guest"),
        (390, "club-en", "guest"),
        (390, "club-ja", "guest"),
    ]:
        page = b.new_page(viewport={"width": width, "height": 920})
        page.set_default_timeout(8000)
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto(root + "/" + route)
        page.fill("[name=name]", name)
        page.fill("[name=password]", "ClubDemo88")
        page.locator('form[data-act="/login"] button').click()
        page.locator('[data-act="/logout"]').wait_for()
        if width <= 800:
            assert page.locator("nav").bounding_box()["height"] < 90, route
        if os.getenv("SCREEN") and route in ("admin", "studio"):
            page.screenshot(path="/workspace/" + route + str(width) + ".png")
        links = page.locator('nav a[href^="#"]').evaluate_all("xs=>xs.map(e=>e.hash)")
        for href in links:
            page.locator(f'nav a[href="{href}"]').click()
            page.locator(f'nav a.sel[href="{href}"]').wait_for()
            assert not page.locator("output").is_visible() or page.locator(
                "output"
            ).inner_text() in ("操作完成", "Done", "完了しました"), (
                name,
                href,
                page.locator("output").inner_text(),
            )
            assert page.evaluate("document.documentElement.scrollWidth<=innerWidth"), (
                name,
                href,
                width,
            )
            assert not errors, (route, href, errors)
        print(width, route, len(links), "pages PASS", flush=True)
        page.close()
