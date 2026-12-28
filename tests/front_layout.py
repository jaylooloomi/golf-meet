"""Exercise a guest's booking draft and switch languages without losing state."""

import os
from playwright.sync_api import sync_playwright

base = os.getenv("BASE_URL", "http://127.0.0.1:8080")


def geometry(page):
    return page.evaluate("""() => {
      const selectors = ['.logo','header .locale','.login','nav > a',
        '.scene button','h1','.hero p','.explore','.search label',
        '.search .solid','#players h2','.tabs button','.grid','.grid article',
        '.grid article:last-child','footer'];
      return Object.fromEntries(selectors.map(selector => {
        const r = document.querySelector(selector).getBoundingClientRect();
        return [selector,[r.x,r.y,r.width,r.height].map(Math.round)];
      }));
    }""")


with sync_playwright() as pw:
    b = (
        pw.webkit.launch()
        if os.getenv("BROWSER_ENGINE") == "webkit"
        else pw.chromium.launch(
            executable_path=os.getenv("BROWSER_PATH", "/usr/bin/chromium"),
            args=["--no-sandbox"],
        )
    )
    p = b.new_page(viewport={"width": 390, "height": 844})
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.set_default_timeout(15000)
    p.goto(base + "/?lang=en")
    p.locator("article").first.wait_for()
    p.locator("html[lang=en]").wait_for()
    assert "Golf partners" in p.title()
    assert p.evaluate("localStorage.clubLang") == "en"
    for width in [320, 390, 470, 480, 750, 768, 960, 961, 1024, 1280, 1341, 1440]:
        p.set_viewport_size({"width": width, "height": 844})
        before = geometry(p)
        for lang, name in [
            ("ja", "手配を依頼"),
            ("zh-Hant", "請專人配對"),
            ("en", "Match me"),
        ]:
            p.select_option("header .locale", lang)
            p.locator(f'html[lang="{lang}"]').wait_for()
            assert p.locator(".search .solid").inner_text().strip() == name
            assert p.evaluate("document.documentElement.scrollWidth<=innerWidth"), (
                width,
                lang,
            )
            after = geometry(p)
            assert before == after, (
                width,
                lang,
                [(k, r, after[k]) for k, r in before.items() if after[k] != r],
            )
    p.set_viewport_size({"width": 390, "height": 844})
    p.fill("#players .tools input", "Mia")
    p.locator(".card").first.click()
    p.get_by_text("Invite Mia", exact=True).click()
    p.fill("[name=name]", "guest")
    p.fill("[name=password]", "ClubDemo88")
    p.select_option("dialog .locale", "ja")
    assert p.input_value("[name=name]") == "guest"
    p.locator("dialog .solid").click()
    p.locator("dialog [name=course]").wait_for()
    p.fill("dialog [name=course]", "Shin Course")
    p.select_option("dialog .locale", "en")
    assert p.input_value("dialog [name=course]") == "Shin Course"
    assert p.input_value("dialog [name=area]") == "新北"
    p.keyboard.press("Escape")
    p.locator(".login").click()
    p.get_by_text("My account", exact=True).click()
    p.get_by_text("Membership · Free demo", exact=True).click()
    p.keyboard.press("Escape")
    p.select_option("header .locale", "zh-Hant")
    p.get_by_role("button", name="球場音樂").click()
    p.get_by_role("button", name="露台 Bossa").click()
    p.wait_for_function("document.querySelectorAll('audio')[1].currentTime>0")
    p.select_option("header .locale", "ja")
    p.get_by_role("button", name="テラスのボサノバ").wait_for()
    assert p.evaluate("!document.querySelectorAll('audio')[1].paused")
    assert not errors, errors
    print(
        "PASS member profile, login, booking draft, audio and locale geometry across 12 widths"
    )
    b.close()
