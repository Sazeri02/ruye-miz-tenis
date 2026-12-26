"""Observe real browser input edges through one local release. No frame or clock interception."""
import os
from statistics import median
from playwright.sync_api import sync_playwright

observer = """
import create from './studio.mjs?real'
export default async function() {
  const engine = await create()
  const step = engine._tt_step
  window.records = []
  window.unrelated = 0
  // Read existing task boundaries without wrapping timers or synchronizing
  // input with a frame. The browser may omit short or cross-process tasks.
  const tasks = []
  const collect = list => {
    for (const e of list) tasks.push([e.startTime, e.startTime + e.duration])
  }
  if (PerformanceObserver.supportedEntryTypes.includes('longtask')) {
    const monitor = new PerformanceObserver(list => collect(list.getEntries()))
    monitor.observe({type:'longtask', buffered:true})
    window.readTasks = () => {
      collect(monitor.takeRecords())
      return tasks
    }
  }
  if (PerformanceObserver.supportedEntryTypes.includes('long-animation-frame')) {
    const frames = [], callbacks = []
    const save = entries => {
      for (const frame of entries) {
        frames.push([frame.startTime, frame.startTime + frame.duration])
        for (const script of frame.scripts ?? []) {
          if (script.invoker.includes('requestAnimationFrame')) {
            callbacks.push([script.startTime, script.startTime + script.duration])
          }
        }
      }
    }
    const monitor = new PerformanceObserver(list => save(list.getEntries()))
    monitor.observe({type:'long-animation-frame', buffered:true})
    window.readFrames = () => {
      save(monitor.takeRecords())
      return {frames, callbacks}
    }
  }
  let tick = 0, phase = 0, pending
  const labels = {Space:'Serve', KeyJ:'Drive', KeyK:'Loop', KeyL:'Push', KeyU:'Block', KeyI:'Smash'}
  let start
  const begin = (event, label) => {
    if (!event.isTrusted || !label || event.repeat) return
    start = {label, down:event.timeStamp, downReceipt:performance.now()}
  }
  const add = (event, label) => {
    if (!event.isTrusted || !label) return
    if (pending) throw Error('overlapping edge in sequential input probe')
    if (!start) throw Error('unpaired stroke release')
    if (start.label !== label) label = 'Outside'
    pending = {...start, device:event.pointerType || 'key', label, tick, phase, physical:event.timeStamp, receipt:performance.now()}
    records.push(pending)
    start = undefined
  }
  window.addEventListener('keydown', e=>begin(e, labels[e.code]), true)
  window.addEventListener('pointerdown', e=>begin(e, e.target.closest('.tt-touch-shots button')?.textContent || 'Outside'), true)
  window.addEventListener('keyup', e=>add(e, labels[e.code]), true)
  window.addEventListener('pointerup', e=>add(e, e.target.closest('.tt-touch-shots button')?.textContent || 'Outside'), true)
  window.addEventListener('pointercancel', e=>add(e, 'Outside'), true)
  engine._tt_step = (...args) => {
    const before = performance.now()
    const ptr = step(...args)
    const data = engine.HEAPF64
    tick = data[ptr / 8 + 2]
    phase = data[ptr / 8 + 3]
    window.gameTick = tick
    window.gamePhase = phase
    if (pending) {
      pending.next = before
      pending.delivered = !!args[pending.label === 'Serve' ? 7 : 6]
      pending.power = args[4]
      pending.spin = args[5]
      pending.nextTick = tick
      pending = undefined
    } else if (args[6] || args[7]) window.unrelated++
    return ptr
  }
  return engine
}
"""
def overlap(intervals, edges):
    # Only count the part of each task intersecting a release wait.
    # Multiple script entries in a frame can share a boundary or overlap.
    busy = 0
    for edge in edges:
        time, stop = edge["physical"], edge["receipt"]
        for start, end in sorted(intervals):
            busy += max(0, min(end, stop) - max(time, start))
            time = max(time, end)
            if time >= stop:
                break
    return busy


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path="/usr/bin/chromium", args=["--enable-unsafe-swiftshader"])
    p = browser.new_page(viewport={"width":640, "height":360}, has_touch=True)
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.route("**/wasm/studio.mjs", lambda route: route.fulfill(content_type="text/javascript", body=observer))
    port = int(os.getenv("CONTROLS_PORT", "4199"))
    tier = "?render=low" if os.getenv("CONTROLS_LOW") else ""
    for device in ("touch", "key"):
        p.goto(f"http://127.0.0.1:{port}/{tier}")
        p.wait_for_function("window.gameTick > 8")
        inspect = os.getenv("CONTROLS_DEV")
        if inspect:
            p.evaluate("""async () => {
              const {readInputTiming} = await import(performance.getEntriesByType('resource')
                .find(e => new URL(e.name).pathname === '/src/controls/index.ts').name)
              window.readTiming = () => readInputTiming(document.querySelector('canvas[data-tick]'))
            }""")
            assert p.evaluate('readTiming()') is None
        shots = [("j", "Drive"), ("k", "Loop"), ("l", "Push"), ("u", "Block"), ("i", "Smash")]
        rows = []
        targets = p.locator(".tt-touch-shots button").evaluate_all("""buttons =>
          Object.fromEntries(buttons.map(b => {
            const box = b.getBoundingClientRect()
            return [b.textContent, [box.x + box.width/2, box.y + box.height/2]]
          }))""")
        profiles = {"Serve": (0.76, 0), "Drive": (0.85, 0.26), "Loop": (0.8, 0.82),
                    "Push": (0.52, -0.72), "Block": (0.42, -0.04), "Smash": (1, 0.08)}
        def trials():
            for _ in range(3):
                yield "Space", "Serve"
                if p.evaluate("gamePhase === 1"):
                    break
            for shot in shots * 2:
                if p.evaluate("gamePhase !== 1"):
                    break
                yield shot

        for i, (key, button) in enumerate(trials()):
            if device == "key":
                p.keyboard.press(key)
            else:
                # Read button centres once. Repeated role lookups wait on
                # layout stability and can span the entire rally on software GL.
                p.touchscreen.tap(*targets[button])
            p.wait_for_function("i=>records[i]?.nextTick",arg=i, timeout=15000)
            row = p.evaluate("records.at(-1)")
            if row["label"] == "Outside":
                print(device, button, "lost touch target", row, flush=True)
                assert not row["delivered"], row
                break
            assert row["device"] == device and row["label"] == button, row
            assert row["tick"] + 1 == row["nextTick"], row
            held = row["physical"] - row["down"]
            assert held >= 0
            if row["delivered"]:
                power, spin = profiles[button]
                expected = power * (0.28 + 0.72 * min(1, held / 360))
                assert abs(row["power"] - expected) < 1e-8 and row["spin"] == spin, row
            if inspect and row["phase"] == (0 if button == "Serve" else 1):
                timing = p.evaluate("readTiming()")
                assert timing and timing["shot"] == button.lower(), (row, timing)
                assert timing["source"] == ("keyboard" if device == "key" else "touch")
                assert (timing["outcome"] == "delivered") == row["delivered"], (row, timing)
                age = timing["dispatchMs"] + timing["pollMs"]
                assert timing["dispatchMs"] + .2 >= row["receipt"] - row["physical"], (row, timing)
                assert age <= row["next"] - row["physical"] + .2, (row, timing)
                assert (age <= timing["budgetMs"]) == row["delivered"], (row, timing)
            rows.append(row)
            print(device, button, row["tick"], row["phase"], "held", round(held, 1),
                  "dispatch down/up", round(row["downReceipt"]-row["down"], 1),
                  round(row["receipt"]-row["physical"],1),
                  "poll",round(row["next"]-row["receipt"],1),"delivered",row["delivered"],flush=True)
        rally = [r for r in rows if r["phase"] == 1]
        if rally:
            dispatch = [r["receipt"] - r["physical"] for r in rally]
            poll = [r["next"] - r["receipt"] for r in rally]
            stale = sum(r["next"] - r["physical"] > 75 for r in rally)
            print(device, "rally", len(rally), "delivered", sum(r["delivered"] for r in rally),
                  "over 75ms at ABI", stale, "median dispatch and poll ms",
                  round(median(dispatch), 1), round(median(poll), 1), flush=True)
            spans = p.evaluate("({tasks: window.readTasks?.(), ...window.readFrames?.()})")
            for name, intervals in spans.items():
                if intervals is None:
                    continue
                waits = sum(dispatch)
                busy = overlap(intervals, rally)
                print(device, "dispatch ms overlapping", name, round(busy, 1),
                      "of", round(waits, 1), "total ms", flush=True)
                assert 0 <= busy <= waits + 1e-6
        assert not p.evaluate("unrelated"), "unmatched service or swing"
        assert not errors, errors
    # Same browser and touch path without the scene or the native loop.
    # A comparison only, never a substitute for the game check above.
    fixture = os.getenv("CONTROLS_FIXTURE_PORT")
    if fixture:
        p.goto(f"http://127.0.0.1:{int(fixture)}/tests/controls/fixture.html")
        drive = p.get_by_role("button", name="Drive").bounding_box()
        p.evaluate("""async () => {
          // Use the document's actual module URL, including Vite's revision.
          // A second import under a bare path mounts another input panel.
          const fixture = document.querySelector('script[type="module"][src*="fixture.ts"]')
          const {inspectControls} = await import(fixture.src)
          window.inspectControls = inspectControls
          window.dispatches = []
          addEventListener('pointerup', e => {
            if (e.isTrusted) dispatches.push(performance.now() - e.timeStamp)
          }, true)
        }""")
        assert p.locator(".tt-touch").count() == 1, "duplicate latency fixture"
        for i in range(10):
            p.touchscreen.tap(drive["x"] + drive["width"]/2, drive["y"] + drive["height"]/2)
            p.wait_for_function("""n => {
              const {delivered, expired, superseded} = inspectControls()
              return delivered + expired + superseded >= n
            }""", arg=i+1, timeout=3000)
            result = p.evaluate("inspectControls()")
            assert result["count"] == result["delivered"] and not result["superseded"], result
            assert result["delivered"] + result["expired"] == i + 1, result
            timing = result["timing"]
            assert timing["source"] == "touch" and timing["shot"] == "drive", result
            expired = timing["dispatchMs"] + timing["pollMs"] > timing["budgetMs"]
            assert expired == (timing["outcome"] == "expired"), result
            if expired:
                print("fixture late tap", timing)
        delays = p.evaluate("dispatches")
        print("fixture touch delivered", result["delivered"], "expired", result["expired"],
              "median dispatch ms", round(median(delays), 1))
        assert len(delays) == 10 and not errors, errors
    browser.close()
