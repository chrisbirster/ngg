"""Optional UI regression test. Run against pnpm dev:arcade:mail on loopback.

Install Python Playwright and its Chromium build. Set CHROMIUM to use a local
executable. Run from the repository root. Tests use an isolated browser per
player and a fresh, fictional email address. No inbox or hosted endpoint needed.
"""
import os
import time
from playwright.sync_api import expect, sync_playwright

site = "http://127.0.0.1:" + str(int(os.getenv("PORT", "8787")))
email = f"ngg-smoke-{time.time_ns()}@example.com"
errors = []


def visit(browser, width):
    page = browser.new_page(viewport={"width": width, "height": 860},
                            is_mobile=width < 600, has_touch=width < 600)
    page.set_default_timeout(12000)
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on("response", lambda res: errors.append(f"{res.url} {res.status}")
            if res.status >= 400 else None)
    page.goto(site)
    page.locator("button.member").wait_for()
    return page


def hit(page, name):
    page.get_by_role("button", name=name, exact=True).click()


def wait(page, expression):
    # The app's CSP blocks Playwright's eval-based wait_for_function.
    for _ in range(120):
        if page.evaluate(expression):
            return
        page.wait_for_timeout(100)
    raise AssertionError(expression)


def login(page):
    hit(page, "Sign in")
    page.locator("input[type=email]").fill(email)
    hit(page, "Email me a magic link")
    page.get_by_text("Test link · local only").click()
    hit(page, "Finish sign-in")
    page.wait_for_url(site + "/profile")
    expect(page.locator(".pv-bio")).to_contain_text("BeachRunner")
    expect(page.locator(".pv-bio")).to_contain_text("low tide")
    expect(page.locator(".pv-cover").first).to_contain_text("Midnight Chess")
    wait(page, 'document.querySelector(".pv-sky img")?.src.startsWith("blob:")')


def play(page):
    hit(page, "Watch")
    page.locator(".film").first.click()
    for index in range(3):
        if index:
            hit(page, "Next short →")
        wait(page, 'document.querySelector("video").currentTime > 0.1')
        assert page.locator("video").evaluate("v=>v.videoWidth>0 && v.duration===12")
    hit(page, "Close video")
    hit(page, "Explore all 37 games →")
    games = page.locator(".game-link")
    expect(games).to_have_count(37)
    number = None
    for game in games.all()[1:]:
        name = game.get_attribute("aria-label")
        game.click()
        dialog = page.locator("dialog.game-popup[open]")
        dialog.wait_for()
        expect(dialog).not_to_contain_text("Loading game")
        expect(dialog).not_to_contain_text("Couldn’t start")
        assert dialog.evaluate("el=>el.scrollWidth <= el.clientWidth+2"), name
        if name == "Play Sudoku Shores":
            first = page.locator(".q-sudoku button:not(.fixed)").first
            first.click()
            hit(page, "Hint")
            number = first.inner_text()
            assert number
        if name == "Play Five Alive":
            page.locator(".q-body input").fill("lemon")
            hit(page, "Enter")
        if name == "Play Four Glow":
            dialog.locator("button.tb-item").first.click()
        hit(dialog, "Close")
        expect(dialog).to_have_count(0)
    assert number
    hit(page, "Favorite Midnight Chess")
    # Wait for the actual server write before leaving the page.
    wait(page, """document.querySelector(".member-window small")?.innerText.includes("Saved")""")
    return number


def smoke(browser):
    page = visit(browser, 390)
    number = play(page)
    page.goto(site + "/profile")
    hit(page, "Customize")
    name = page.get_by_label("Display name")
    name.fill("BeachRunner")
    name.press("Tab")
    page.get_by_label("Bio", exact=True).fill("I only play at low tide.")
    page.locator("input[type=file]").first.set_input_files("arcade/public/chess.webp")
    wait(page, 'document.querySelector(".pv-sky img")?.src.startsWith("blob:")')
    hit(page, "Done")
    login(page)
    page.goto(site + "/arcade")
    wait(page, 'document.querySelector(".cell")?.disabled===false')
    page.locator(".cell").first.click()
    board = 'Array.from(document.querySelectorAll(".cell")).filter(x=>x.disabled).length===2'
    wait(page, board)
    room = page.url

    other = visit(browser, 1440)
    login(other)
    other.locator("button.member").click()
    other.locator(".saved-room").first.click()
    wait(other, board)
    assert other.url == room
    other.goto(site)
    hit(other, "Saved")
    hit(other, "Play Sudoku Shores")
    expect(other.locator(".q-sudoku button:not(.fixed)").first).to_have_text(number)
    hit(other.locator("dialog[open]"), "Close")
    other.locator("button.member").click()
    hit(other, "Sign out")
    other.get_by_role("button", name="Sign in").wait_for()
    other.goto(site + "/profile")
    expect(other.locator(".pv-bio")).not_to_contain_text("BeachRunner")
    assert not errors, errors


if __name__ == "__main__":
    with sync_playwright() as playwright:
        chromium = playwright.chromium.launch(executable_path=os.getenv("CHROMIUM"))
        smoke(chromium)
        chromium.close()
    print("37 games, three shorts, profile, second-browser saves and logout passed")
