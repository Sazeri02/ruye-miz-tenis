"""Optional Chromium smoke test. Run with Vite at localhost:5173 and Python Playwright."""
import json
from os import getenv
from playwright.sync_api import sync_playwright, expect

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path="/usr/bin/chromium")
    page = browser.new_page(has_touch=True, viewport={"width": 320, "height": 568})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    port = int(getenv("CONTROLS_FIXTURE_PORT", "5173"))
    page.goto(f"http://127.0.0.1:{port}/tests/controls/fixture.html")
    out = page.locator("output")
    page.get_by_text("Loop", exact=True).wait_for()
    def expect_available_shots(*choices):
        panel = page.locator(".tt-touch-shots button")
        expect(panel).to_have_count(6)
        expect(page.locator('.tt-touch-shots [aria-disabled="false"]')).to_have_text(list(choices))
        assert panel.evaluate_all("""buttons => buttons.every(b =>
          b.tabIndex === (b.getAttribute('aria-disabled') === 'true' ? -1 : 0))""")
    expect_available_shots("Block", "Push", "Loop", "Drive", "Smash")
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
    expect_available_shots("Serve")
    page.locator("select").blur()
    disabled = page.get_by_role("button", name="Drive").bounding_box()
    page.touchscreen.tap(disabled["x"] + 15, disabled["y"] + 15)
    assert page.evaluate("document.activeElement.tagName !== 'BUTTON'")
    expect(out).to_have_text("0 strokes")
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
    page.locator(".tt-touch-move").evaluate("""pad => {
      const bounds = pad.getBoundingClientRect.bind(pad)
      window.moveReads = 0
      pad.getBoundingClientRect = () => { window.moveReads++; return bounds() }
    }""")
    touch("Start", [first])
    expect(page.locator(".tt-touch-move-label")).to_be_hidden()
    page.wait_for_function("JSON.parse(document.querySelector('pre').textContent).moveX < -0.5")
    first["x"] = move["x"] + .9 * move["width"]
    touch("Move", [first])
    page.wait_for_function("JSON.parse(document.querySelector('pre').textContent).moveX > .999")
    assert page.evaluate("moveReads") == 1, "read the movement pad only at contact"
    touch("Start", [first, second])
    touch("Move", [first, {"x": 318, "y": 566, "id": 2}])
    page.wait_for_function("""() => {
      const el = document.querySelector('.tt-touch-placing')
      return el && parseFloat(el.style.getPropertyValue('--aim-x')) > 80 &&
        parseFloat(el.style.getPropertyValue('--aim-y')) > 80
    }""", timeout=3000)
    held = page.locator(".tt-touch-placing")
    dot = held.evaluate("e => ['--aim-x','--aim-y'].map(k=>parseFloat(e.style.getPropertyValue(k)))")
    assert held.evaluate("e => getComputedStyle(e, '::before').animationDuration") == '0.36s'
    touch("End", [])
    expect(page.locator(".tt-touch-placing")).to_have_count(0)
    expect(page.locator(".tt-touch-move-label")).to_be_visible()
    expect(out).to_have_text("4 strokes")
    last = json.loads(out.get_attribute("data-last"))
    print("Two-finger release", last)
    assert last["aimX"] > 0.87 and last["aimZ"] > 0.87 and last["spin"] > 0.47
    assert abs(dot[0] - (50 + 40 * last["aimX"])) < 0.001
    assert abs(dot[1] - (50 + 38 * last["aimZ"])) < 0.001
    page.goto(page.url + "?press&left")
    page.get_by_label("Tap to set placement").tap(position={"x": 5, "y": 5})
    drive = page.get_by_role("button", name="Drive")
    drive.evaluate("""button => {
      const width = Object.getOwnPropertyDescriptor(Element.prototype, 'clientWidth')
      window.aimReads = 0
      Object.defineProperty(button, 'clientWidth', {get() {
        window.aimReads++
        return width.get.call(button)
      }})
    }""")
    drive.tap()
    expect(out).to_have_text("1 strokes")
    assert page.evaluate("aimReads") == 0, "tap-mode shots require no drag geometry"
    last = json.loads(out.get_attribute("data-last"))
    print("Left-handed single press", last)
    assert last["aimX"] < -0.8 and last["aimZ"] < -0.8
    page.set_viewport_size({"width": 640, "height": 360})
    page.get_by_label("Tap to set placement").tap(position={"x": 5, "y": 5})
    expect(page.get_by_role("button", name="Base spin")).to_have_attribute("aria-pressed", "true")
    # Both taps reach the left rail. The first tap's X is not evidence
    # that the fixture has polled the second tap's different depth.
    page.wait_for_function("""() => {
      const {aimX, aimZ} = JSON.parse(document.querySelector('pre').textContent)
      const dot = document.querySelector('.tt-touch-place').style
      return aimX < -0.7 && aimZ < -0.7 &&
        Math.abs(parseFloat(dot.getPropertyValue('--aim-y')) - (50 + 38 * aimZ)) < 0.001
    }""")
    page.set_viewport_size({"width": 320, "height": 568})
    place = page.get_by_label("Tap to set placement")
    expect(place).to_have_attribute("aria-description", "Left, deep")
    axes = json.loads(page.locator("pre").inner_text())
    dot = place.evaluate("e => ['--aim-x','--aim-y'].map(k=>parseFloat(e.style.getPropertyValue(k)))")
    assert abs(dot[0] - (50 + 40 * axes["aimX"])) < 0.001
    assert abs(dot[1] - (50 + 38 * axes["aimZ"])) < 0.001
    place.tap()
    expect(place).to_have_attribute("aria-description", "Centre, middle distance")
    expect(page.locator(".tt-touch-target")).to_have_count(0)
    place.focus()
    for key in ["ArrowLeft", "ArrowLeft", "ArrowUp", "ArrowUp"]:
        page.keyboard.press(key)
    expect(place).to_have_attribute("aria-description", "Left, deep")
    page.wait_for_function("JSON.parse(document.querySelector('pre').textContent).aimX < -0.7")
    page.keyboard.press("Home")
    expect(place).to_have_attribute("aria-description", "Centre, middle distance")
    expect(place).to_be_focused()
    place.tap()
    expect(place).not_to_be_focused()
    page.keyboard.down("d")
    page.wait_for_function("JSON.parse(document.querySelector('pre').textContent).moveX === 1")
    page.keyboard.up("d")
    expect(out).to_have_text("1 strokes")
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
    # A fresh axis change belongs after dismissal has rearmed the reader.
    expect(page.get_by_label("Table tennis controls")).to_be_visible()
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
    page.get_by_role("button", name="Topspin").click()
    page.get_by_role("button", name="Drive").hover()
    page.mouse.down()
    wait_for_power(True)
    page.set_viewport_size({"width": 568, "height": 320})
    expect(page.locator(".tt-touch-held")).to_have_count(0, timeout=1400)
    page.mouse.up()
    wait_for_power(False)
    expect(out).to_have_text("2 strokes")
    expect(page.get_by_role("button", name="Topspin")).to_have_attribute("aria-pressed", "true")
    page.get_by_role("button", name="Smash").click()
    expect(out).to_have_text("3 strokes")
    # Portrait height changes can also move the entire grid.
    page.set_viewport_size({"width": 375, "height": 750})
    expect(page.locator(".tt-touch-side")).to_have_count(0)
    page.get_by_role("button", name="Drive").hover()
    page.mouse.down()
    wait_for_power(True)
    page.set_viewport_size({"width": 375, "height": 725})
    expect(page.locator(".tt-touch-side")).to_have_count(1)
    page.mouse.up()
    wait_for_power(False)
    expect(out).to_have_text("3 strokes")
    expect(page.get_by_role("button", name="Topspin")).to_have_attribute("aria-pressed", "true")
    # The grid can also shift while staying in the same portrait layout.
    page.get_by_role("button", name="Drive").hover()
    page.mouse.down()
    wait_for_power(True)
    page.set_viewport_size({"width": 320, "height": 568})
    expect(page.locator(".tt-touch-side")).to_have_count(1)
    expect(page.locator(".tt-touch-held")).to_have_count(0)
    page.mouse.up()
    wait_for_power(False)
    expect(out).to_have_text("3 strokes")
    expect(page.get_by_role("button", name="Topspin")).to_have_attribute("aria-pressed", "true")
    page.goto(fixture + "?press")
    page.get_by_role("button", name="Drive").focus()
    for i in range(7):
        page.keyboard.down("Enter")
        page.evaluate("() => new Promise(resolve => requestAnimationFrame(resolve))")
    page.keyboard.up("Enter")
    expect(out).to_have_text("1 strokes")
    page.keyboard.press("Enter")
    expect(out).to_have_text("2 strokes")
    page.goto(fixture)
    page.locator("select").select_option("ready")
    service = page.get_by_role("button", name="Serve")
    for n, key in enumerate(["Enter", "Space"]):
        service.focus()
        page.keyboard.down(key)
        page.keyboard.down(key)
        if n == 0:
            page.get_by_role("button", name="Topspin").tap()
            expect(service).to_be_focused()
        page.wait_for_function("JSON.parse(document.querySelector('pre').textContent).power >= 0.759")
        expect(out).to_have_text(f"{n} strokes")
        page.keyboard.up(key)
        expect(out).to_have_text(f"{n + 1} strokes")
        assert json.loads(out.get_attribute("data-last"))["power"] == 0.76
    page.keyboard.down("Enter")
    wait_for_power(True)
    # Serve is the last available button in ready. Remain in the document.
    page.keyboard.press("Shift+Tab")
    expect(page.get_by_role("button", name="Topspin")).to_be_focused()
    wait_for_power(False)
    page.keyboard.up("Enter")
    expect(out).to_have_text("2 strokes")
    service.evaluate("el => el.click()")
    expect(out).to_have_text("3 strokes")
    service.focus()
    page.evaluate("document.querySelector('select').value = 'rally'")
    expect_available_shots("Block", "Push", "Loop", "Drive", "Smash")
    expect(service).not_to_be_focused()
    page.keyboard.down("d")
    page.wait_for_function("JSON.parse(document.querySelector('pre').textContent).moveX === 1")
    page.keyboard.up("d")
    expect(out).to_have_text("3 strokes")
    # Keep a movement finger and a serving finger down across the toss.
    page.goto(fixture + "?press")
    page.locator("select").select_option("ready")
    expect_available_shots("Serve")
    page.get_by_label("Tap to set placement").tap(position={"x": 5, "y": 5})

    def finger(control, idx):
        box = control.bounding_box()
        return {"x": box["x"] + 8, "y": box["y"] + box["height"]/2, "id": idx}

    moving = finger(page.get_by_label("Drag to move"), 1)
    tossing = finger(service, 2)
    returning = finger(page.get_by_role("button", name="Drive"), 3)
    # Secondary pointers can lift without generating a click. The next
    # shot must already see the spin while the movement thumb is down.
    top = page.get_by_role("button", name="Topspin")
    touch("Start", [moving])
    touch("Start", [moving, finger(top, 2)])
    expect(top).to_have_attribute("aria-pressed", "true")
    touch("End", [])
    touch("Start", [moving])
    touch("Start", [moving, tossing])
    expect(out).to_have_text("1 strokes")
    page.evaluate("document.querySelector('select').value = 'rally'")
    expect_available_shots("Block", "Push", "Loop", "Drive", "Smash")
    expect(page.locator(".tt-touch-held")).to_have_count(0)
    live = json.loads(page.locator("pre").inner_text())
    assert live["moveX"] < -.5 and live["aimX"] < -.7 and live["spin"] == .4, live
    touch("Start", [moving, tossing, returning])
    # Lift after the tap. Some browsers throttle interval callbacks during
    # an ongoing three-finger hold, even when pointerdown was dispatched.
    expect(page.locator(".tt-touch-held")).to_have_text("Drive")
    touch("End", [])
    expect(page.locator(".tt-touch-held")).to_have_count(0)
    expect(out).to_have_text("2 strokes")
    last = json.loads(out.get_attribute("data-last"))
    assert last["swing"] and last["aimX"] < -.7, last
    assert abs(last["spin"] - .66) < .00001, last
    page.wait_for_function("JSON.parse(document.querySelector('pre').textContent).moveX === 0")
    print("Three-finger tap retained spin and aim", last)
    # Refine a tap while moving, including the part of the drag beyond
    # the pad. A third finger must be able to shoot at the live target.
    place_box = place.bounding_box()
    centre = {"id": 2, "x": place_box["x"] + place_box["width"]/2,
              "y": place_box["y"] + place_box["height"]/2}
    corner = {"id": 2, "x": place_box["x"] + place_box["width"] + 5,
              "y": place_box["y"] + place_box["height"] + 5}
    touch("Start", [moving])
    touch("Start", [moving, centre])
    touch("Move", [moving, corner])
    expect(place).to_have_attribute("aria-description", "Right, short")
    touch("Start", [moving, corner, returning])
    touch("End", [])
    expect(out).to_have_text("3 strokes")
    last = json.loads(out.get_attribute("data-last"))
    assert last["swing"] and last["aimX"] > .879 and last["aimZ"] > .879, last
    assert abs(last["spin"] - .66) < .00001, last
    # Cancel an edit without losing that completed placement.
    touch("Start", [centre])
    expect(place).to_have_attribute("aria-description", "Centre, middle distance")
    touch("Cancel", [])
    expect(place).to_have_attribute("aria-description", "Right, short")
    expect(out).to_have_text("3 strokes")
    page.goto(fixture + "?never")
    page.wait_for_function("document.querySelector('pre').textContent.length > 0")
    expect(panel).to_have_count(0)
    touchscreen(False)
    touchscreen(True)
    expect(panel).to_have_count(0)
    page.keyboard.press("j")
    expect(out).to_have_text("1 strokes")
    result = page.evaluate("""async () => {
      const {readInputTiming} = await import(performance.getEntriesByType('resource')
                .find(e => new URL(e.name).pathname === '/src/controls/index.ts').name)
      const canvas = document.querySelector("canvas")
      const active = readInputTiming(canvas)
      dispatchEvent(new PageTransitionEvent("pagehide"))
      return [active, readInputTiming(canvas)]
    }""")
    assert result[0]["shot"] == "drive" and result[1] is None, result
    assert not errors, errors
    print("Touch detachment, reattachment, keyboard continuity and forced-off mode passed.")
    browser.close()
