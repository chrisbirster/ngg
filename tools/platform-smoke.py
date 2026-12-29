"""Mobile and desktop navigation checks against a disposable local Worker."""
import os
from playwright.sync_api import sync_playwright, expect

site = "http://127.0.0.1:" + str(int(os.getenv("PORT", "8787")))
errors = []
with sync_playwright() as driver:
    browser = driver.chromium.launch(executable_path=os.getenv("CHROMIUM"))
    for width in (390, 1440):
        page = browser.new_page(viewport={"width": width, "height": 850},
                                is_mobile=width < 600, has_touch=width < 600)
        page.set_default_timeout(8000)
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.on("response", lambda res: errors.append(f"{res.url} {res.status}")
                if res.status >= 400 else None)
        for route in ("/", "/shop", "/events", "/social", "/play", "/studio", "/profile", "/?game=chess"):
            page.goto(site + route)
            page.locator("button.member").first.wait_for()
            if route == "/shop":
                expect(page.locator(".rw-item")).to_have_count(6)
            if route == "/events":
                expect(page.locator(".rw-ranks")).to_have_count(2)
            if "?game=" in route:
                game = page.locator("dialog.game-popup[open]")
                game.wait_for()
                game.get_by_role("button", name="Close", exact=True).click()
                expect(game).to_have_count(0)
            page.wait_for_timeout(300)
            if folder := os.getenv("NGG_SCREENSHOTS"):
                page.screenshot(path=f"{folder}/ngg-{width}-{route[1:].split('?')[0]}.png")
            if page.evaluate("document.documentElement.scrollWidth > window.innerWidth + 2"):
                errors.append(f"{width} {route} overflows horizontally")
        page.close()
    browser.close()
assert not errors, errors
print("Platform navigation, layouts, shop, rankings and deep links passed")
