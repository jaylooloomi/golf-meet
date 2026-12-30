"""A guest can recover from a failed directory request or an empty search."""

import os

from playwright.sync_api import expect, sync_playwright

base = os.getenv("BASE_URL", "http://127.0.0.1:8080")
locales = {
    "en": ("Retry", "Clear filters", "Match me"),
    "zh-Hant": ("重新載入", "清除篩選", "請專人配對"),
    "ja": ("再読み込み", "絞り込み解除", "手配を依頼"),
}


def check_layout(page):
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    assert page.locator(".partnerState").evaluate(
        """box => [box, ...box.querySelectorAll("button")].every(el => {
            const r = el.getBoundingClientRect();
            return r.left >= -1 && r.right <= innerWidth + 1
                && el.scrollWidth <= el.clientWidth + 1;
        })"""
    ), "Recovery message or action overflows"


def check_recovery(browser, width, lang, labels):
    retry_name, reset_name, match = labels
    page = browser.new_page(
        viewport={"width": width, "height": 844}, service_workers="block"
    )
    page.set_default_timeout(10000)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    unavailable = True

    def directory(route):
        if unavailable:
            route.fulfill(status=503, json={"detail": "Test outage"})
        else:
            route.continue_()

    page.route("**/api/state", directory)
    page.goto(f"{base}/?lang={lang}")
    expect(page.locator("html")).to_have_attribute("lang", lang)
    state = page.locator(".partnerState")
    cards = page.locator("#players .card")
    reset = state.locator(".resetFilters")
    retry = page.get_by_role("alert").get_by_role("button", name=retry_name, exact=True)
    expect(retry).to_be_visible()
    expect(reset).to_have_count(0)
    expect(cards).to_have_count(0)
    check_layout(page)

    unavailable = False
    # A periodic refresh must not mask a broken retry button.
    with page.expect_response("**/api/state", timeout=5000) as response:
        retry.click()
    assert response.value.ok
    expect(cards.first).to_be_visible()
    expect(state).to_have_count(0)
    count = cards.count()

    search = page.locator("#players .tools input")
    day = page.locator('.search [name="day"]')
    selected_day = day.get_attribute("min")
    day.fill(selected_day)
    date_filter = page.locator("#players .dateFilter")
    expect(date_filter).to_have_attribute("aria-pressed", "true")
    page.locator("#players .filter select").select_option("桃園")
    page.locator("#players .tabs button").nth(1).click()
    search.fill("no-player-xyz")
    expect(reset).to_have_text(reset_name)
    expect(cards).to_have_count(0)
    check_layout(page)
    state.get_by_role("button", name=match, exact=True).click()
    expect(page.locator("dialog [name=name]")).to_be_visible()
    page.keyboard.press("Escape")
    expect(search).to_have_value("no-player-xyz")
    reset.click()
    expect(search).to_have_value("")
    expect(day).to_have_value(selected_day)
    expect(date_filter).to_have_attribute("aria-pressed", "false")
    expect(page.locator("#players .filter select")).to_have_value("")
    expect(page.locator("#players .tabs button").first).to_have_class("active")
    expect(cards).to_have_count(count)
    expect(state).to_have_count(0)
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    assert not errors, errors
    print(f"PASS {width}px {lang} retry, empty search, match and reset ({count} cards)")
    page.close()


with sync_playwright() as pw:
    browser = pw.chromium.launch(
        executable_path=os.getenv("BROWSER_PATH", "/usr/bin/chromium"),
        args=["--no-sandbox"],
    )
    for width in (390, 1440):
        for lang, labels in locales.items():
            check_recovery(browser, width, lang, labels)
    browser.close()
