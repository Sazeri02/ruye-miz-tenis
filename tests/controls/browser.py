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
    def wait_for_power(active):
        page.wait_for_function("active => (JSON.parse(document.querySelector('pre').textContent).power > 0) === active",
                               arg=active)
    page.keyboard.down("j")
    wait_for_power(True)
    page.locator("input").focus()
    page.keyboard.up("j")
    wait_for_power(False)
    page.locator("input").blur()
    page.keyboard.down("k")
    wait_for_power(True)
    page.locator("select").select_option("ready")
    wait_for_power(False)
    page.locator("select").select_option("rally")
    page.keyboard.up("k")
    page.locator("canvas").click()
    expect(out).to_have_text("0 strokes")
    page.keyboard.down("j")
    wait_for_power(True)
    page.locator("select").select_option("point")
    expect(page.get_by_label("Table tennis controls")).to_be_hidden()
    page.keyboard.up("j")
    page.locator("select").select_option("rally")
    expect(page.get_by_label("Table tennis controls")).to_be_visible()
    page.locator("canvas").click()
    expect(out).to_have_text("0 strokes")
    page.keyboard.down("l")
    wait_for_power(True)
    page.keyboard.press("r")
    wait_for_power(False)
    page.keyboard.up("l")
    expect(out).to_have_text("0 strokes")
    page.keyboard.down("k")
    wait_for_power(True)
    page.locator("canvas").evaluate("canvas => canvas.dispatchEvent(new Event('webglcontextlost'))")
    expect(page.get_by_label("Table tennis controls")).to_be_hidden(timeout=1200)
    wait_for_power(False)
    page.locator("canvas").evaluate("canvas => canvas.dispatchEvent(new Event('webglcontextrestored'))")
    page.keyboard.up("k")
    expect(page.get_by_label("Table tennis controls")).to_be_visible()
    expect(out).to_have_text("0 strokes")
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
    page.get_by_role("button", name="Backspin").tap()
    assert page.evaluate("document.activeElement.tagName !== 'BUTTON'")
    page.keyboard.press("Space")
    expect(out).to_have_text("3 strokes")
    assert json.loads(out.get_attribute("data-last"))["serve"]
    assert json.loads(out.get_attribute("data-last"))["spin"] == -1
    base = page.get_by_role("button", name="Base spin")
    base.focus()
    page.keyboard.press("Enter")
    expect(base).to_be_focused()
    expect(base).to_have_attribute("aria-pressed", "true")
    assert page.evaluate("document.documentElement.scrollWidth") <= 320
    page.locator("select").select_option("rally")
    spin = page.get_by_role("group", name="Spin adjustment")
    expect(spin.locator("[aria-pressed=true]")).to_have_accessible_name("Base spin")
    page.get_by_role("button", name="Topspin").tap()
    expect(spin.locator("[aria-pressed=true]")).to_have_accessible_name("Topspin")
    client = page.context.new_cdp_session(page)
    def touch(event, points):
        client.send("Input.dispatchTouchEvent", {"type": "touch" + event, "touchPoints": points})
    move = page.get_by_label("Drag to move").bounding_box()
    shot = page.get_by_role("button", name="Smash").bounding_box()
    first = {"x": move["x"] + 6, "y": move["y"] + move["height"] / 2, "id": 1}
    second = {"x": shot["x"] + 27, "y": shot["y"] + 24, "id": 2}
    touch("Start", [second])
    touch("Move", [{"x": 75, "y": second["y"], "id": 2}])
    expect(page.locator(".tt-touch-abort")).to_have_count(1)
    touch("End", [])
    wait_for_power(False)
    expect(out).to_have_text("3 strokes")
    touch("Start", [first])
    expect(page.locator(".tt-touch-move-label")).to_be_hidden()
    page.wait_for_function("JSON.parse(document.querySelector('pre').textContent).moveX < -0.5")
    touch("Start", [first, second])
    touch("Move", [first, {"x": 318, "y": 566, "id": 2}])
    page.wait_for_function("""() => {
      const el = document.querySelector('.tt-touch-placing')
      return el && parseFloat(el.style.getPropertyValue('--aim-x')) > 80 &&
        parseFloat(el.style.getPropertyValue('--aim-y')) > 80
    }""", timeout=3000)
    touch("End", [])
    expect(page.locator(".tt-touch-placing")).to_have_count(0)
    expect(page.locator(".tt-touch-move-label")).to_be_visible()
    expect(out).to_have_text("4 strokes")
    last = json.loads(out.get_attribute("data-last"))
    print("Two-finger release", last)
    assert last["aimX"] > 0.87 and last["aimZ"] > 0.87 and last["spin"] > 0.47
    page.goto(page.url + "?press&left")
    page.get_by_label("Tap to set placement").tap(position={"x": 5, "y": 5})
    page.get_by_role("button", name="Drive").tap()
    expect(out).to_have_text("1 strokes")
    last = json.loads(out.get_attribute("data-last"))
    print("Left-handed single press", last)
    assert last["aimX"] < -0.8 and last["aimZ"] < -0.8
    # Browser API double. Check the integrated polling path without physical hardware.
    page.evaluate("""() => {
        window.pad = { index: 0, id: 'test', mapping: 'standard', connected: true,
          axes: [-1,0,0,0], buttons: [] };
        Object.defineProperty(navigator, 'getGamepads', { value: () => [window.pad] });
    }""")
    page.wait_for_function("JSON.parse(document.querySelector('pre').textContent).moveX === -1")
    page.evaluate("""() => {
        window.pad.buttons = Array.from({length: 16}, (_, i) => ({pressed: [2,12,15].includes(i)}));
    }""")
    expect(out).to_have_text("2 strokes")
    last = json.loads(out.get_attribute("data-last"))
    assert last["aimX"] == 0.88 and last["aimZ"] == -0.88 and last["spin"] == 0.82
    print("Polled simulated controller", last)
    page.evaluate("document.querySelector('dialog').showModal()")
    expect(page.get_by_label("Table tennis controls")).to_be_hidden()
    page.evaluate("window.pad.buttons = [{pressed:true}]")
    page.wait_for_function("JSON.parse(document.querySelector('pre').textContent).moveX === 0")
    page.get_by_role("button", name="Return").click()
    page.evaluate("window.pad.axes = [-1,0,1,0]")
    page.wait_for_function("JSON.parse(document.querySelector('pre').textContent).aimX === 0.88")
    assert json.loads(page.locator("pre").inner_text())["moveX"] == 0
    page.evaluate("window.pad.axes = [0,0,0,0]")
    page.wait_for_function("JSON.parse(document.querySelector('pre').textContent).aimX === 0")
    page.evaluate("window.pad.axes = [-1,0,0,0]")
    page.wait_for_function("JSON.parse(document.querySelector('pre').textContent).moveX === -1")
    expect(out).to_have_text("2 strokes")
    expect(page.get_by_label("Table tennis controls")).to_be_visible()
    assert not errors, errors
    print("Keyboard, text entry, touch, serve and 320px layout passed.")
    # Simulate docking and undocking without navigating away from a match.
    fixture = page.url.split("?")[0]
    page.goto(fixture + "?auto")
    panel = page.get_by_label("Table tennis controls")
    expect(panel).to_have_count(1)
    page.get_by_role("button", name="Loop").hover()
    page.mouse.down()
    wait_for_power(True)

    def touchscreen(available):
        client.send("Emulation.setTouchEmulationEnabled", {"enabled": available})
        page.wait_for_function("v => matchMedia('(any-pointer: coarse)').matches === v", arg=available)
    touchscreen(False)
    expect(panel).to_have_count(0)
    page.mouse.up()
    wait_for_power(False)
    expect(out).to_have_text("0 strokes")
    page.keyboard.down("j")
    wait_for_power(True)
    for available in [True, False, True]:
        touchscreen(available)
        expect(panel).to_have_count(int(available))
        wait_for_power(True)
    page.keyboard.up("j")
    expect(out).to_have_text("1 strokes")
    page.get_by_role("button", name="Drive").click()
    expect(out).to_have_text("2 strokes")
    page.goto(fixture + "?never")
    page.wait_for_function("document.querySelector('pre').textContent.length > 0")
    expect(panel).to_have_count(0)
    touchscreen(False)
    touchscreen(True)
    expect(panel).to_have_count(0)
    assert not errors, errors
    print("Touch detachment, reattachment, keyboard continuity and forced-off mode passed.")
    browser.close()
