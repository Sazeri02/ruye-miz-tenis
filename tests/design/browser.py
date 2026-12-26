"""Optional integrated Vite smoke. Requires Playwright and browser binaries."""

import argparse

from playwright.sync_api import sync_playwright


def check(page, url, short_serve):
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(url)
    page.wait_for_function("Number(document.querySelector('canvas')?.dataset.tick) > 10")
    page.evaluate("""
      async () => {
        const modules = performance.getEntriesByType('resource')
        const design = modules.find(r => r.name.includes('/src/design/index.ts'))
        const { designFor } = await import(design.name)
        window.sessionUnderTest = designFor(document.querySelector('#app'))
        if (!window.sessionUnderTest) throw Error('Design session missing')
      }
    """)
    if short_serve:
        page.keyboard.down("ArrowDown")
        page.keyboard.down("KeyE")
    page.keyboard.press("Space")
    if short_serve:
        page.keyboard.up("KeyE")
        page.keyboard.up("ArrowDown")
    page.wait_for_function("sessionUnderTest.read().match.played > 0", timeout=90000)
    match = page.evaluate("sessionUnderTest.read().match")
    assert match["played"] == 1 and match["serving"]["played"] == 1, match
    if short_serve:
        samples = match["servicePatterns"]["serving"]
        assert samples["close"]["played"] == 1 and samples["beyond"]["played"] == 0, match
    assert not errors, errors
    print(page.viewport_size, match)


def restart_from_menu(page):
    page.keyboard.press("Escape")
    page.wait_for_function("document.querySelector('canvas').dataset.paused === 'true'")
    assert page.evaluate("sessionUnderTest.read().match.played") == 1
    # Tab traverses both columns when the compact menu uses a grid.
    for expected in ["Resume", "Keep playing"]:
        assert page.evaluate("document.activeElement.textContent") == expected
        count = page.locator("dialog[open] button").count()
        for _ in range(count):
            page.keyboard.press("Tab")
            if page.evaluate("document.activeElement.textContent") == "Restart match":
                break
        else:
            raise AssertionError("Restart match unreachable by keyboard")
        page.keyboard.press("Enter")
    page.wait_for_function("Number(document.querySelector('canvas').dataset.tick) < 300")
    assert page.evaluate("sessionUnderTest.read().match.played") == 0


def practice_after_restart(page):
    # The host currently provides the design API but no practice picker.
    page.evaluate("sessionUnderTest.configure({guidance:'practice'}, 'switch')")
    initial = page.evaluate("sessionUnderTest.read().practice.target")
    milestone = page.evaluate("sessionUnderTest.read().practice.milestone")
    assert milestone == {"goal": 1, "redirectDue": True, "reached": False, "reachable": True}
    for expected in (1, 2):
        page.wait_for_function("sessionUnderTest.read().practice.canServe", timeout=90000)
        page.keyboard.down("ArrowDown")
        page.keyboard.down("KeyE")
        page.keyboard.press("Space")
        page.keyboard.up("KeyE")
        page.keyboard.up("ArrowDown")
        page.wait_for_function(
            "n => {const p = sessionUnderTest.read().practice; return p.unanswered >= n || p.results.length > 0}",
            arg=expected, timeout=90000,
        )
        practice = page.evaluate("sessionUnderTest.read().practice")
        if practice["results"]:
            assert practice["unanswered"] == 0 and practice["feedCue"] is None
            print("Playable feed", practice["results"])
            break
        assert practice["target"] == initial and practice["hits"] == 0
        assert practice["unanswered"] == expected
        assert practice["milestone"] == milestone
        if expected == 1:
            assert "No return" in practice["feedCue"]
        else:
            assert any(cue in practice["feedCue"] for cue in ["deeper serve", "neutral serve"])
        print(expected, practice["feedCue"])


def replay(page):
    # Spin up a second engine instance without interrupting the app's live match.
    data = page.evaluate("""
      async () => {
        const modules = performance.getEntriesByType('resource')
        const design = modules.find(r => r.name.includes('/src/design/index.ts'))
        const { createModule } = await import(design.name)
        const { loadEngine } = await import('/src/app/engine.ts')
        const engine = await loadEngine()
        const { trainingSession } = await import('/tests/design/session.mjs')
        const controls = await import('/src/controls/index.ts')
        const training = trainingSession(engine, { createModule }, controls, 0)
        const delayed = [0, 3].map(seed => trainingSession(engine, { createModule }, controls, seed, 35))
        const session = createModule({ root: document.createElement('div') })
        function run(swing) {
          engine.reset(0)
          let received = false
          let contact = false
          let expected = null
          for (let tick = 1; tick <= 800; tick++) {
            const strike = tick === swing
            const next = engine.step({
              serve: tick === 1, swing: strike, power: strike ? 0.1 : 0.55,
              spin: strike ? -1 : 0, aimX: strike ? -1 : 0, aimZ: 0, moveX: 0, moveZ: 0,
            })
            for (const event of next.events) {
              session.event(event, next.state)
              if (event.kind === 'paddle' && event.side === 1) received = true
              if (!received || expected !== null) continue
              if (event.kind === 'paddle' && event.side === 0) contact = true
              if (contact && event.kind === 'table') {
                const { x, z } = event.position
                expected = z > 0 ? 'fault' : z <= -0.81 && Math.abs(x) <= 0.52 ? 'target' : 'outside'
              }
              if (event.kind === 'point' && expected === null) expected = contact ? 'fault' : 'miss'
            }
            if (session.read().practice?.results.length || next.state.phase === 'point') break
          }
          return { ...session.read(), expected }
        }
        const matches = [run(-1).match.played, run(-1).match.played]
        session.configure({ guidance: 'practice' }, 'depth')
        // A bounded release sweep includes an early miss, low fault,
        // off-target legal return and deep target on the integrated serve.
        const attempts = [-1, 359, 369, 379, 389, 399].map(run)
        const blocks = attempts.map(run => run.practice.results)
        const expected = attempts.map(run => [run.expected])
        session.dispose()
        return { matches, blocks, expected, training, delayed }
      }
    """)
    print(data)
    assert data["matches"] == [1, 1], data
    assert len(data["training"]["blocks"]) >= 2 and not data["training"]["staleReady"], data
    for delayed in data["delayed"]:
        assert delayed["points"] > 32 and not delayed["staleReady"], data
        assert delayed["received"] >= 16 and delayed["receiveWins"] < delayed["received"] / 2, data
        assert delayed["level"] == "club", data
    assert {r["basis"] for r in data["delayed"]} == {"points", "receive"}, data
    assert data["blocks"] == data["expected"], data
    assert {row[0] for row in data["blocks"]} == {"miss", "fault", "target", "outside"}, data


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--url", default="http://127.0.0.1:5173/")
    parser.add_argument("--chromium")
    parser.add_argument("--short-serve", action="store_true", help="Hold short aim and topspin until Space release")
    parser.add_argument("--compact", action="store_true", help="Use a 640×360 wide view for software rendering")
    parser.add_argument("--menu", action="store_true", help="Exercise the integrated UI restart")
    parser.add_argument("--practice", action="store_true", help="Test practice after a menu restart")
    args = parser.parse_args()
    with sync_playwright() as driver:
        browser = driver.chromium.launch(
            executable_path=args.chromium, args=["--enable-unsafe-swiftshader"]
        )
        wide = (640, 360) if args.compact else (1280, 720)
        for width, height in [wide, (390, 844)]:
            tab = browser.new_page(viewport={"width": width, "height": height})
            check(tab, args.url, args.short_serve)
            if args.menu or args.practice:
                restart_from_menu(tab)
            if args.practice:
                practice_after_restart(tab)
            replay(tab)
            tab.close()
        browser.close()
