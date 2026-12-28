"""Run with Python Playwright, system Chromium and a local release on port 4199.
Requires architecture's v1 bridge, native engine with service, and UI menu.
"""
from os import getenv
from playwright.sync_api import sync_playwright

# Observe the real app's ABI calls and returned state without changing commands or simulation.
observer = """
import create from './studio.mjs?real'
export default async function() {
  const engine = await create()
  const step = engine._tt_step
  window.calls = []
  window.impacts = []
  window.tosses = []
  engine._tt_step = (...args) => {
    if (window.lift) {gaps.push(performance.now()-lift); window.lift=0}
    if (window.padRelease && !window.padDelay) window.padDelay = performance.now() - padRelease
    const issued = window.issues?.at(-1)
    if (issued && !issued.stepTime) issued.stepTime = performance.now()
    const ptr = step(...args)
    const heap = engine.HEAPF64
    const i = ptr / 8
    for (let n=0; n<heap[i+38]; n++) {
      const e = i+39+7*n
      if (heap[e+1] === 4 && heap[e+2] === 0) tosses.push(heap[i+2])
      if (heap[e+1] === 0 && heap[e+2] === 0) impacts.push(heap[i+15])
    }
    calls.push({args, tick: heap[i+2], phase: heap[i+3], x: heap[i+18]})
    return ptr
  }
  return engine
}
"""
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path="/usr/bin/chromium", args=["--enable-unsafe-swiftshader"])
    p = browser.new_page(viewport={"width": 640, "height": 360}, has_touch=True)
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.route("**/wasm/studio.mjs", lambda route: route.fulfill(content_type="text/javascript", body=observer))
    p.add_init_script("""
      window.pad = {index:0, id:'sample', connected:true, mapping:'standard', axes:[0,0,0,0], buttons:[]}
      window.idlePad = {...pad, id:'spare', axes:[0,0,0,0], buttons:[]}
      Object.defineProperty(navigator, 'getGamepads', {value: () => pad.index ? [idlePad, pad] : [pad]})
    """)
    p.add_init_script("""window.gaps=[]; window.addEventListener("keyup", e=>{if(e.code==="Space") window.lift=e.timeStamp})""")
    # Optional test of dropped display frames. Keep input events and Wasm unmodified.
    if getenv("DROP_FRAMES"):
        p.add_init_script("""
          const schedule = window.requestAnimationFrame.bind(window)
          window.requestAnimationFrame = callback => schedule(function deliver(t) {
            if (window.lift && t - lift < 100) return schedule(deliver)
            if (window.padRelease && t - padRelease < 450) return schedule(deliver)
            callback(t)
          })
        """)
    port = int(getenv("CONTROLS_PORT", "4199"))
    p.goto(f"http://127.0.0.1:{port}/")
    p.wait_for_function("window.calls?.length > 8")

    def advance():
        p.wait_for_function("n => calls.length > n", arg=p.evaluate("calls.length") + 40)

    def verify_toss(command):
        # A moving server may still be planting both feet after the command.
        # Require one real toss, a matching rally transition and no replay.
        tick = command["tick"]
        p.wait_for_function("t => tosses.length || calls.at(-1).tick >= t+480", arg=tick, timeout=60000)
        result = p.evaluate("""t => ({
          tosses,
          first: calls.find(c => c.tick >= t && c.phase === 1)?.tick,
          commands: calls.filter(c => c.args[7]).length,
        })""", tick)
        assert result["commands"] == 1 and len(result["tosses"]) == 1, result
        toss = result["tosses"][0]
        assert result["first"] == toss and 0 <= toss - tick <= 480, result
        print("Native preparation ticks", toss - tick, "command", tick, "toss", toss)

    if getenv("CONTROLS_CONTEXT"):
        p.keyboard.down("Space")
        advance()
        assert p.evaluate("calls.at(-1).args[4] > 0")
        p.evaluate("""() => {
          const canvas = document.querySelector('canvas[data-tick]')
          window.ext = canvas.getContext('webgl2').getExtension('WEBGL_lose_context')
          window.lost = false
          canvas.addEventListener('webglcontextlost', () => { window.lost = true }, { once: true })
          ext.loseContext()
        }""")
        p.wait_for_function('window.lost')
        assert not p.get_by_role("button", name="Serve").is_visible()
        p.evaluate("ext.restoreContext()")
        advance()
        assert p.evaluate("calls.at(-1).args[4] === 0")
        p.keyboard.up("Space")
        advance()
        assert p.evaluate("calls.every(c => !c.args[7])")
        print("Context restoration discarded a held service.")
    p.keyboard.down("d")
    advance()
    p.keyboard.up("d")
    advance()
    moved = p.evaluate("calls.at(-1).x")
    assert moved > 0
    p.evaluate("""window.edges=['keydown','keyup'].map(type =>
      new KeyboardEvent(type,{ key:' ', code:'Space', bubbles:true }))""")
    p.keyboard.press("Escape")
    p.locator("dialog[open]").wait_for()
    # Older hosts continue stepping under the menu. Newer hosts pause simulation.
    paused = p.locator("canvas[data-tick]").get_attribute("data-paused") == "true"
    def advance_menu():
        if paused:
            p.evaluate("() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))")
        else:
            advance()
    advance_menu()
    p.evaluate("window.start=calls.length; pad.axes=[-1,0,0,0]; pad.buttons[5]={pressed:true,value:1}")
    advance_menu()
    p.evaluate("pad.axes=[0,0,0,0]; pad.buttons=[]")
    advance_menu()
    if paused:
        assert p.evaluate("calls.length === start")
    else:
        assert p.evaluate("calls.slice(start).every(c => c.args.every(n => n === 0))")
    # Matched triggers cancel numerically. Both still need to rearm independently.
    p.evaluate("pad.buttons[6]=pad.buttons[7]={pressed:true,value:1}")
    p.keyboard.press("Escape")
    advance()
    p.evaluate("pad.buttons[6]={pressed:false,value:0}")
    advance()
    print("After menu, remaining trigger spin", p.evaluate("calls.at(-1).args[5]"))
    assert p.evaluate("calls.at(-1).args[5] === 0")
    p.evaluate("pad.buttons=[]")
    p.evaluate("() => { for (const e of edges) document.body.dispatchEvent(e) }")
    advance()
    assert p.evaluate("calls.every(c => !c.args[7])"), "a pre-menu release started play"
    p.evaluate("window.start=calls.length")
    p.keyboard.down("ArrowRight")
    p.keyboard.down("q")
    p.keyboard.down("Space")
    advance()
    # A rally-only action is illegal in ready and must not displace the toss.
    p.keyboard.press("j")
    advance()
    assert p.evaluate("calls.at(-1).args[4] > 0")
    p.keyboard.up("Space")
    p.keyboard.up("q")
    p.keyboard.up("ArrowRight")
    advance()
    serves = p.evaluate("calls.slice(start).filter(c => c.args[7])")
    print("Event age (ms)",p.evaluate("gaps"),"serve count", len(serves), "errors", errors)
    assert len(serves) == 1
    assert serves[0]["args"][2] == 0.88 and serves[0]["args"][5] == -1
    verify_toss(serves[0])
    assert not errors, errors
    print("Moved to", moved, "metres. Menu inputs neutral. One serve entered rally.", serves)
    if getenv("CONTROLS_PAD"):
        p.reload()
        p.wait_for_function("window.calls?.length > 8")
        p.evaluate("pad.buttons[5]={pressed:true,value:1}")
        advance()
        assert p.evaluate("calls.at(-1).args[4] > 0")
        # Replace the pressed device with an identical one before the next poll.
        p.evaluate("""() => {
          const event = new Event('gamepaddisconnected')
          Object.defineProperty(event, 'gamepad', {value:{...pad, connected:false}})
          window.dispatchEvent(event)
          window.pad = {...pad, buttons:[], axes:[0,0,0,0]}
        }""")
        advance()
        assert p.evaluate("calls.every(c=>!c.args[7]) && calls.at(-1).args[4] === 0")
        print("Reused controller slot cleared a held serve.")
        p.evaluate("pad.index = 1")
        advance()
        p.evaluate("""() => {
          pad.axes = [0, 0, -1, -1]
          pad.buttons[5] = {pressed: true, value: 1}
          pad.buttons[6] = {pressed: true, value: 1}
        }""")
        advance()
        p.evaluate("pad.axes=[0,0,0,0]; pad.buttons=[]; window.padRelease=pad.timestamp=performance.now()")
        advance()
        if getenv("DROP_FRAMES"):
            delay = p.evaluate("padDelay")
            assert delay >= 450, delay
            print("Gamepad sample age (ms)", delay)
        pad_serves = p.evaluate("calls.filter(c => c.args[7])")
        assert len(pad_serves) == 1
        verify_toss(pad_serves[0])
        shot = pad_serves[0]["args"]
        assert shot[2:4] == [-0.88, -0.88] and shot[5] == -1
        print("Simultaneous stick, trigger and service release passed.", shot)
        assert not errors, errors
    if getenv("CONTROLS_MIXED"):
        p.reload()
        p.wait_for_function("window.calls?.length > 8")
        # Older RB is first observed by the app after a newer keyboard press.
        p.evaluate("""() => {
          pad.buttons[5] = {pressed:true, value:1}
          pad.timestamp = performance.now() - 0.5
          window.dispatchEvent(new KeyboardEvent('keydown', {code:'Space'}))
        }""")
        advance()
        p.evaluate("window.dispatchEvent(new KeyboardEvent('keyup', {code:'Space'}))")
        advance()
        assert p.evaluate("calls.filter(c => c.args[7]).length === 1")
        p.evaluate("pad.buttons=[]")
        advance()
        assert p.evaluate("calls.filter(c => c.args[7]).length === 1")
        assert not errors, errors
        print("Newer keyboard release served once before the older controller released.")
    if getenv("CONTROLS_TAP"):
        p.goto(f"http://127.0.0.1:{port}/?controlMode=tap&controlHand=left")
        p.wait_for_function("window.calls?.length > 8")
        place = p.get_by_label("Tap to set placement")
        assert place.is_visible()
        assert p.get_by_role("button", name="Serve").bounding_box()["x"] < 140
        place.tap(position={"x": 5, "y": 5})
        p.keyboard.down("Space")
        advance()
        attempts = p.evaluate("calls.filter(c => c.args[7])")
        assert len(attempts) == 1
        verify_toss(attempts[0])
        cmd = attempts[0]["args"]
        assert cmd[2] < -0.7 and cmd[3] < -0.7 and cmd[5] == 0, cmd
        p.keyboard.up("Space")
        advance()
        assert p.evaluate("calls.filter(c => c.args[7]).length === 1")
        assert not errors, errors
        print("Sequential touch placement, keyboard tap mode and left-handed layout passed.", cmd)
        # Supply a synthetic controller sequence indexed by completed Wasm
        # calls. Releasing an already-used modifier must not prime the Drive.
        p.reload()
        p.wait_for_function("window.calls?.length > 8")
        p.evaluate("""() => {
          const start = calls.length
          Object.defineProperty(pad, 'buttons', {get(){
            const n = calls.length-start
            const ids = n<3?[5,7]:n<5?[]:n<10?[0]:[]
            return Array.from({length:16},(_,i)=>({pressed:ids.includes(i),value:+ids.includes(i)}))
          }})
          Object.defineProperty(pad, 'axes', {get(){
            return [0,0,calls.length-start < 3?1:0,0]
          }})
        }""")
        advance()
        serve = p.evaluate("calls.filter(c => c.args[7])")
        drive = p.evaluate("calls.filter(c => c.args[6])")
        assert len(serve) == len(drive) == 1
        assert serve[0]["args"][2] == 0.88 and serve[0]["args"][5] == 1
        assert drive[0]["args"][2] == 0 and drive[0]["args"][5] == 0.26
        assert not errors, errors
        print("Releasing a used trigger and aim left the next Drive neutral.")
        p.reload()
        p.wait_for_function("window.calls?.length > 8")
        # Model successive readings from a spring-loaded aiming stick. No
        # movement or shot edges are generated by the controls themselves.
        p.evaluate("""() => {
          const start = calls.length
          Object.defineProperty(pad, 'buttons', {get(){
            const n = calls.length - start
            return n >= 9 && n < 12 ? {5:{pressed:true,value:1}} : []
          }})
          Object.defineProperty(pad, 'axes', {get(){
            const x = [1, 1, 1, 0.8, 0.6, 0.4, 0.2][calls.length - start] ?? 0
            return [0, 0, x, 0]
          }})
        }""")
        advance()
        flick = p.evaluate("calls.filter(c => c.args[7])")
        assert len(flick) == 1 and flick[0]["args"][2] == 0.88, flick
        print("Sequential stick selection retained the target through spring return.")
        p.goto(f"http://127.0.0.1:{port}/?controlHand=left")
        p.wait_for_function("window.calls?.length > 8")
        p.get_by_role("button", name="Serve").focus()
        p.keyboard.down("Enter")
        p.wait_for_function("calls.at(-1).args[4] >= 0.759")
        assert p.evaluate("calls.every(c => !c.args[7])")
        p.keyboard.up("Enter")
        advance()
        focused = p.evaluate("calls.filter(c => c.args[7])")
        assert len(focused) == 1 and focused[0]["args"][4] == 0.76
        assert not errors, errors
        verify_toss(focused[0])
        p.evaluate("window.start=calls.length")
        p.keyboard.down("d")
        advance()
        p.keyboard.up("d")
        assert p.evaluate("calls.slice(start).some(c => c.phase === 1 && c.args[0] === 1)")
        assert p.evaluate("calls.filter(c => c.args[7]).length === 1")
        print("Focused Enter served only on release, then D reached the rally.")
    if getenv("CONTROLS_SPIN"):
        # Matched full holds stay pressed until the physical service is complete.
        # A tap sequence then asks for the same spin without holding the modifier.
        for query in ["", "?controlMode=tap"]:
            rotations = []
            for key, sign in (("q", -1), ("e", 1)):
                # A fresh page is required even if only the query changed.
                p.goto(f"http://127.0.0.1:{port}/{query}")
                p.wait_for_function("window.calls?.length > 8")
                if query:
                    p.keyboard.press(key)
                else:
                    p.keyboard.down(key)
                p.keyboard.down("Space")
                if not query:
                    p.wait_for_function("calls.at(-1).args[4] >= 0.759")
                    assert p.evaluate("calls.every(c => !c.args[7])")
                p.keyboard.up("Space")
                p.wait_for_function("window.impacts?.length")
                if not query:
                    p.keyboard.up(key)
                serves = p.evaluate("calls.filter(c => c.args[7])")
                assert len(serves) == 1 and serves[0]["args"][5] == sign, serves
                rotations.append(p.evaluate("impacts[0]"))
            print("Tap" if query else "Held", "service spin.x for -1 / +1", rotations, flush=True)
            assert rotations[0] > rotations[1]
            if getenv("CONTROLS_REQUIRE_REVERSAL"):
                assert rotations[0] > 0 > rotations[1], rotations
        assert not errors, errors
    if getenv("CONTROLS_TOUCH"):
        # Trusted Chromium contacts through the shipped panel, with the
        # command and eventual toss observed separately at the ABI.
        p.set_viewport_size({"width": 480, "height": 270})
        p.goto(f"http://127.0.0.1:{port}/?controlMode=tap&controlHand=left")
        p.wait_for_function("window.calls?.length > 8")
        client = p.context.new_cdp_session(p)

        def contact(element, identifier, x=.5, y=.5):
            box = element.bounding_box()
            return {"x": box["x"] + x * box["width"], "y": box["y"] + y * box["height"],
                    "id": identifier}

        def touches(kind, *fingers):
            client.send("Input.dispatchTouchEvent", {"type": "touch" + kind, "touchPoints": fingers})

        move = contact(p.get_by_label("Drag to move"), 1, y=.1)
        top = contact(p.get_by_role("button", name="Topspin"), 2)
        touches("Start", move)
        touches("Start", move, top)
        advance()
        live = p.evaluate("calls.at(-1).args")
        assert live[1] < -.999 and live[5] == .4, live
        touches("End")
        place = p.get_by_label("Tap to set placement")
        touches("Start", contact(place, 1))
        touches("Move", contact(place, 1, .1, .1))
        advance()
        live = p.evaluate("calls.at(-1).args")
        assert live[:2] == [0, 0] and live[2] < -.879 and live[3] < -.879, live
        touches("End")
        p.get_by_role("button", name="Serve").tap()
        advance()
        serves = p.evaluate("calls.filter(c => c.args[7])")
        assert len(serves) == 1, serves
        command = serves[0]["args"]
        assert command[2:4] == live[2:4] and command[5] == 1, command
        verify_toss(serves[0])
        assert not errors, errors
        print("Short landscape movement, two-finger spin and drag placement passed.", command)
        p.set_viewport_size({"width": 640, "height": 360})
    if getenv("CONTROLS_RALLY"):
        # Observe the same production buttons as an assistive activation.
        # Schedule in a frame callback so the slow software renderer does not
        # turn a command-mapping check into a host scheduling benchmark.
        p.add_init_script("""
          window.issues = []
          function checkFrame() {
            if (issues.length >= 6) return
            requestAnimationFrame(checkFrame)
            if (!window.calls?.length || !document.querySelector('.tt-touch-shots')) return
            const state = calls.at(-1)
            const age = state.tick - (issues[0]?.tick ?? 0)
            if (!issues.length && state.tick < 50) return
            if (issues.length && age < issues.length * 54 + 60) return
            const label = ['Serve', 'Drive', 'Loop', 'Push', 'Block', 'Smash'][issues.length]
            const button = Array.from(document.querySelectorAll('.tt-touch-shots button'))
              .find(b => b.textContent === label)
            button.focus()
            issues.push({label, tick:state.tick, t:performance.now()})
            button.click()
          }
          requestAnimationFrame(checkFrame)
        """)
        p.goto(f"http://127.0.0.1:{port}/?controlMode=tap&controlHand=left")
        p.wait_for_function("issues.length === 6 && calls.at(-1).tick > issues.at(-1).tick + 16",
                            timeout=90000)
        commands = p.evaluate("calls.filter(c => c.args[6] || c.args[7])")
        issues = p.evaluate("issues")
        delays = [round(e["stepTime"] - e["t"], 2) for e in issues]
        print("Frame-aligned activations to step (ms)", delays, "commands", len(commands))
        assert len(commands) == 6, commands
        profiles = [(0.456, 0), (0.51, 0.26), (0.48, 0.82), (0.312, -0.72), (0.252, -0.04), (0.6, 0.08)]
        for i, (c, issued, (power, spin)) in enumerate(zip(commands, issues, profiles)):
            assert c["tick"] == issued["tick"] + 1
            assert c["args"][6:] == ([0, 1] if i == 0 else [1, 0])
            assert abs(c["args"][4] - power) < 1e-9 and c["args"][5] == spin
        assert not errors, errors
    browser.close()
