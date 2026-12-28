"""Test the actual service worker with its local HTTP origin stopped."""

from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread
from pathlib import Path
from playwright.sync_api import sync_playwright

handler = partial(
    SimpleHTTPRequestHandler,
    directory=str(Path(__file__).resolve().parents[1] / "web" / "public"),
)
with sync_playwright() as pw:
    browser = pw.webkit.launch()
    p = browser.new_page()
    p.set_default_timeout(12000)
    with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        base = f"http://127.0.0.1:{server.server_port}"
        p.goto(base + "/offline.html")
        p.evaluate("""async () => {
            localStorage.setItem('clubLang','ja');
            await navigator.serviceWorker.register('/sw.js');
            await navigator.serviceWorker.ready;
        }""")
        p.wait_for_function("!!navigator.serviceWorker.controller")
        server.shutdown()
    p.goto(base + "/club")
    p.get_by_text("オフラインです", exact=True).wait_for()
    browser.close()
    print("PASS WebKit offline Japanese page after server shutdown")
