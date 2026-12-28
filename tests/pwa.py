"""Verify a fresh browser can register the PWA and navigate offline."""
import os
from playwright.sync_api import sync_playwright

root = os.getenv("BASE_URL", "http://127.0.0.1:8080")
with sync_playwright() as p:
    browser = p.chromium.launch(
        executable_path=os.getenv("BROWSER_PATH", "/usr/bin/chromium"),
        args=["--no-sandbox"],
    )
    page = browser.new_page()
    page.goto(root)
    page.wait_for_function("navigator.serviceWorker.controller !== null || navigator.serviceWorker.getRegistration().then(r => !!r?.active)")
    page.evaluate("navigator.serviceWorker.ready.then(r => r.scope)")
    page.reload()
    assert page.evaluate("!!navigator.serviceWorker.controller")
    manifest = page.evaluate("""async () => (await fetch(document.querySelector('link[rel=manifest]').href)).json()""")
    assert manifest["display"] == "standalone" and manifest["start_url"] == "/"
    icons = page.evaluate("""async icons => Promise.all(icons.map(async i=>{
      const image = new Image(); image.src=i.src; await image.decode();
      return [image.naturalWidth,image.naturalHeight];
    }))""", manifest["icons"])
    assert [192, 192] in icons and [512, 512] in icons
    fallback = page.request.get(root + "/offline.html").text()
    page.context.set_offline(True)
    assert page.goto(root + "/club").text() == fallback
    browser.close()
    print("PASS PWA manifest, icons, worker and offline fallback")
