"""Exercise the three locales without changing any bookings."""

import os
from playwright.sync_api import sync_playwright

base = os.environ.get("BASE_URL", "http://127.0.0.1:8080")
with sync_playwright() as pw:
    b = pw.chromium.launch(
        executable_path=os.getenv("BROWSER_PATH", "/usr/bin/chromium"),
        args=["--no-sandbox"],
    )
    for route, name, tab in [
        ("admin", "desk", "orders"),
        ("club", "guest", "rounds"),
        ("studio", "Mia", "schedule"),
    ]:
        p = b.new_page()
        p.set_default_timeout(6000)
        p.goto(f"{base}/{route}#{tab}")
        p.fill("[name=name]", name)
        p.fill("[name=password]", "ClubDemo88")
        p.locator('form[data-act="/login"] button').click()
        p.locator(f'nav a.sel[href="#{tab}"]').wait_for()
        draft = p.locator('form[data-act="/invite"] [name=fee]').first
        editing = route == "admin" and draft.count()
        if editing:
            draft.locator("xpath=ancestor::details/summary").click()
            draft.fill("3780")
        for w in [320, 390, 768, 1024, 1440]:
            p.set_viewport_size({"width": w, "height": 820})
            p.evaluate(
                "() => {scrollTo(0,location.pathname==='/admin'?240:0); document.querySelector('nav').scrollLeft=85}"
            )

            def geometry():
                return p.evaluate("""() => {
                  let selectors = ['header','#session','#languages','nav','nav a.sel','#banner','#content','main details[open] input[name=fee]','main details[open] form[data-act="/invite"] button'];
                  return Object.fromEntries(selectors.map(s=>[s,document.querySelector(s)]).filter(([s,e])=>e).map(([s,e])=>{let r=e.getBoundingClientRect();return [s,[r.x,r.y,r.width,s==='#content'?0:r.height]]}))
                }""")

            before = geometry()
            for i, lang in [(1, "en"), (2, "ja"), (0, "zh-Hant")]:
                p.locator(f'[data-locale="{i}"]').click()
                assert p.evaluate("document.documentElement.lang") == lang
                assert p.url.endswith("#" + tab)
                assert p.evaluate("document.documentElement.scrollWidth<=innerWidth"), (
                    w,
                    route,
                    lang,
                )
                if editing:
                    assert draft.input_value() == "3780"
                after = geometry()
                assert before == after, (
                    w,
                    route,
                    lang,
                    [(k, v, after[k]) for k, v in before.items() if v != after[k]],
                )
        print(route, "PASS", flush=True)
        p.close()
    page = b.new_page(viewport={"width": 390, "height": 840})
    page.goto(base + "/?lang=en")
    page.locator("html[lang=en]").wait_for()
    page.goto(base + "/legal")
    page.get_by_text("Terms of use · Demo draft", exact=True).wait_for()
    page.locator('[data-locale="2"]').click()
    page.get_by_text("利用規約 · デモ版草案", exact=True).wait_for()
    page.goto(base + "/missing-sandbox-route")
    page.get_by_text("ページが見つかりません", exact=True).wait_for()
    page.goto(base + "/")
    page.locator("html[lang=ja]").wait_for()
    page.wait_for_function(
        "navigator.serviceWorker.getRegistration().then(r=>!!r?.active)"
    )
    page.context.set_offline(True)
    page.goto(base + "/club")
    page.get_by_text("オフラインです", exact=True).wait_for()
    print("PASS stored language across home, legal, missing page and offline fallback")
    b.close()
