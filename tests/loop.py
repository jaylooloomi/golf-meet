import os
from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    b = p.chromium.launch(
        executable_path=os.environ.get("BROWSER_PATH", "/usr/bin/chromium"),
        args=["--no-sandbox"],
    )
    t = b.new_page(viewport={"width": 320, "height": 820})
    t.goto(os.environ.get("BASE_URL", "http://127.0.0.1:8080"))
    t.locator("article").first.wait_for()
    t.get_by_label("球場音樂").click()
    t.locator(".mixer input[type=checkbox]").uncheck()
    for i, track in enumerate(
        [
            "晨霧鋼琴",
            "露台 Bossa",
            "午後爵士",
            "日落 Lounge",
            "林間木吉他",
            "球場自然聲",
        ]
    ):
        t.get_by_role("button", name=track).click()
        t.wait_for_function(
            'i=>document.querySelectorAll("audio")[i].currentTime>0',
            arg=i,
            timeout=5000,
        )
        t.evaluate(
            'i=>{const a=document.querySelectorAll("audio")[i];a.currentTime=a.duration-.35}',
            i,
        )
        t.wait_for_function(
            'i=>{const a=document.querySelectorAll("audio")[i];return !a.paused&&a.currentTime>.05&&a.currentTime<1}',
            arg=i,
            timeout=4000,
        )
        print(track, "looped", flush=True)
