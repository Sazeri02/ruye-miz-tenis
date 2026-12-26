"""Synthetic clock compatibility regression, separate from natural measurements."""
import os
from playwright.sync_api import sync_playwright

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path="/usr/bin/chromium", args=["--enable-unsafe-swiftshader"])
    p = browser.new_page(viewport={"width":640, "height":360}, has_touch=True)
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.route("**/wasm/studio.mjs", lambda route: route.fulfill(content_type="text/javascript", body="""
        import create from './studio.mjs?real'
        export default async function() {
          const engine = await create()
          const step = engine._tt_step
          window.calls = []
          engine._tt_step = (...args) => {
            calls.push(args)
            return step(...args)
          }
          return engine
        }"""))
    port = int(os.getenv("CONTROLS_PORT", "4199"))
    for target in ("keyboard", "button"):
        p.goto(f"http://127.0.0.1:{port}/")
        p.wait_for_function("window.calls?.length > 8")
        p.evaluate("""target => {
          const host = target === 'keyboard' ? window : [...document.querySelectorAll('.tt-touch-shots button')]
              .find(b => b.textContent === 'Serve')
          const at = performance.now()
          const emit = (type, stamp) => {
            const event = new KeyboardEvent(type, {key:' ', code:'Space', bubbles:true, cancelable:true})
            Object.defineProperty(event, 'timeStamp', {value:stamp})
            host.dispatchEvent(event)
          }
          emit('keydown', at + 50000)
          emit('keyup', at + 50001)
          emit('keydown', performance.timeOrigin + at - 180)
          emit('keyup', performance.timeOrigin + at)
          window.after = calls.length
        }""", target)
        p.wait_for_function("calls.length > after + 5")
        serves = p.evaluate("calls.filter(c => c[7])")
        print(target, "epoch serve count", len(serves), "powers", [c[4] for c in serves])
        assert len(serves) == 1 and abs(serves[0][4] - .76 * .64) < .00001, serves
    assert not errors, errors
    browser.close()
