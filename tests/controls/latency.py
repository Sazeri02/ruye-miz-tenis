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
  let tick = 0, phase = 0, pending
  const labels = {Space:'Serve', KeyJ:'Drive', KeyK:'Loop', KeyL:'Push', KeyU:'Block', KeyI:'Smash'}
  const add = (event, label) => {
    if (!event.isTrusted || !label) return
    if (pending) throw Error('overlapping edge in sequential input probe')
    pending = {device:event.pointerType || 'key', label, tick, phase, physical:event.timeStamp, receipt:performance.now()}
    records.push(pending)
  }
  window.addEventListener('keyup', e=>add(e, labels[e.code]), true)
  window.addEventListener('pointerup', e=>add(e, e.target.closest('.tt-touch-shots button')?.textContent), true)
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
      pending.nextTick = tick
      pending = undefined
    } else if (args[6] || args[7]) window.unrelated++
    return ptr
  }
  return engine
}
"""
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path="/usr/bin/chromium", args=["--enable-unsafe-swiftshader"])
    p = browser.new_page(viewport={"width":640, "height":360}, has_touch=True)
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.route("**/wasm/studio.mjs", lambda route: route.fulfill(content_type="text/javascript", body=observer))
    port = int(os.getenv("CONTROLS_PORT", "4199"))
    for device in ("touch", "key"):
        p.goto(f"http://127.0.0.1:{port}/")
        p.wait_for_function("window.gameTick > 8")
        shots = [("j", "Drive"), ("k", "Loop"), ("l", "Push"), ("u", "Block"), ("i", "Smash")]
        rows = []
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
                p.get_by_role("button", name=button, exact=True).tap()
            p.wait_for_function("i=>records[i]?.nextTick",arg=i, timeout=15000)
            row = p.evaluate("records.at(-1)")
            assert row["device"] == device and row["label"] == button, row
            assert row["tick"] + 1 == row["nextTick"], row
            rows.append(row)
            print(device,button,row["tick"],row["phase"],"dispatch",round(row["receipt"]-row["physical"],1),
                  "poll",round(row["next"]-row["receipt"],1),"delivered",row["delivered"],flush=True)
        rally = [r for r in rows if r["phase"] == 1]
        if rally:
            dispatch = [r["receipt"] - r["physical"] for r in rally]
            poll = [r["next"] - r["receipt"] for r in rally]
            stale = sum(r["next"] - r["physical"] > 75 for r in rally)
            print(device, "rally", len(rally), "delivered", sum(r["delivered"] for r in rally),
                  "over 75ms at ABI", stale, "median dispatch and poll ms",
                  round(median(dispatch), 1), round(median(poll), 1), flush=True)
        assert not p.evaluate("unrelated"), "unmatched service or swing"
        assert not errors, errors
    browser.close()
