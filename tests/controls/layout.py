"""Check active controls clearance and tap targets in both handed layouts."""
from os import getenv
from playwright.sync_api import sync_playwright

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path="/usr/bin/chromium")
    page = browser.new_page(has_touch=True)
    port = int(getenv("CONTROLS_FIXTURE_PORT", "5173"))
    sizes = [(320, 320), (360, 360), (375, 410), (320, 439), (320, 440), (375, 740), (375, 741), (320, 568), (360, 640), (375, 667), (390, 844), (568, 320), (600, 360), (640, 360),
             (720, 360), (844, 390), (960, 540), (1280, 720),
             (568, 240), (640, 260), (568, 279), (568, 280)]
    for mode in ["", "?left", "?press", "?press&left"]:
        page.goto(f"http://127.0.0.1:{port}/tests/controls/fixture.html" + mode)
        page.get_by_role("button", name="Drive").wait_for()
        for w, h in sizes:
            page.set_viewport_size({"width": w, "height": h})
            side = w <= h and 440 <= h <= 740
            page.wait_for_function("side => document.querySelector('.tt-touch').classList.contains('tt-touch-side') === side", arg=side)
            compact = h < 280 or max(w, h) < 440
            page.wait_for_function("v => document.querySelector('.tt-touch').classList.contains('tt-touch-compact') === v", arg=compact)
            faults = page.evaluate("""() => {
              const faults = []
              const controls = document.querySelectorAll('.tt-touch button,.tt-touch-move,.tt-touch-place')
              for (const el of controls) {
                const r = el.getBoundingClientRect()
                if (r.x < 0 || r.y < 0 || r.right > innerWidth || r.bottom > innerHeight ||
                    r.width < 44 || r.height < 44 || el.clientWidth < el.scrollWidth)
                  faults.push(el.textContent + ' bounds')
                if (innerWidth > innerHeight && r.left < innerWidth * .745 && r.right > innerWidth * .255)
                  faults.push(el.textContent + ' court')
                if (innerHeight <= 280 && r.top < 94)
                  faults.push(el.textContent + ' scoreboard')
                if (innerWidth <= innerHeight && innerHeight >= 440 && innerHeight <= 740 &&
                    el.closest('.tt-touch-shots') &&
                    r.left < innerWidth * .80 && r.right > innerWidth * .20)
                  faults.push(el.textContent + ' near athlete')
                if (innerWidth <= innerHeight && innerHeight < 440 &&
                    r.left < innerWidth * .60 && r.right > innerWidth * .40)
                  faults.push(el.textContent + ' square court')
                if (!el.contains(document.elementFromPoint(r.x + r.width/2, r.y + r.height/2)))
                  faults.push(el.textContent + ' occluded')
              }
              return faults
            }""")
            assert not faults, (mode, w, h, faults)
    print(len(sizes) * 4, "layout checks passed.")
    browser.close()
