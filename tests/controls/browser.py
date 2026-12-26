"""Optional Chromium smoke test. Run with Vite at localhost:5173 and Python Playwright."""
import json
from playwright.sync_api import sync_playwright, expect

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path="/usr/bin/chromium")
    page = browser.new_page(has_touch=True, viewport={"width": 320, "height": 568})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto("http://127.0.0.1:5173/tests/controls/fixture.html")
    out = page.locator("output")
    page.get_by_text("Loop", exact=True).wait_for()
    page.keyboard.down("ArrowRight")
    page.keyboard.press("k")
    page.keyboard.up("ArrowRight")
    expect(out).to_have_text("1 strokes")
    last = json.loads(out.get_attribute("data-last"))
    assert last["spin"] == 0.82 and last["aimX"] == 0.88 and last["swing"]
    page.locator("input").press("j")
    page.get_by_role("button", name="Push").tap()
    expect(out).to_have_text("2 strokes")
    assert json.loads(out.get_attribute("data-last"))["spin"] == -0.72
    page.locator("select").select_option("ready")
    page.locator("canvas").click()
    page.keyboard.press("Space")
    expect(out).to_have_text("3 strokes")
    assert json.loads(out.get_attribute("data-last"))["serve"]
    assert page.evaluate("document.documentElement.scrollWidth") <= 320
    assert not errors, errors
    print("Keyboard, text entry, touch, serve and 320px layout passed.")
    browser.close()
