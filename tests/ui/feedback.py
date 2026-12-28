"""Run against Vite with python tests/ui/feedback.py http://localhost:5173.

The overlay fixture supplies controlled events. The design observer and the HUD
run in host order. Production WASM entry checks are separate.
"""
import os
import sys
from playwright.sync_api import sync_playwright

origin = sys.argv[1].rstrip('/') + '/tests/ui/fixture.html'
with sync_playwright() as api:
    browser = api.chromium.launch(executable_path=os.getenv('CHROMIUM'),
                                  args=['--enable-unsafe-swiftshader'])
    errors = []
    for touch, tap, gamepad, expected in [
        (False, False, False, 'Drive · Hold J'),
        (False, True, True, 'Drive · Press A'),
        (True, False, False, 'Hold Drive'),
        (True, True, False, 'Tap Drive'),
    ]:
        page = browser.new_page(has_touch=touch, viewport=dict(width=640, height=360))
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.goto(origin + ('?controlMode=tap' if tap else ''))
        page.wait_for_function('!!window.fixture')
        page.evaluate("""async pad => {
            const { createModule } = await import('/src/design/index.ts')
            const design = createModule({root:document.querySelector('main')})
            const { ui, state, paint } = fixture
            if (pad) navigator.getGamepads = () => [{
                mapping:'standard', connected:true, index:0, id:'Test', axes:[], buttons:[]
            }]
            fixture.miss = (mode = '') => {
                if (mode !== 'continue') {
                    design.configure({guidance: mode === 'off' ? 'off' : 'between-points'})
                    Object.assign(state, {tick:0, games:[0,0], score:[0,0], phase:'ready'})
                    paint()
                }
                state.phase = 'rally'
                paint()
                const emit = (kind, side, z, speed = 0) => {
                    const event = {tick:++state.tick, kind, side, speed, position:{x:0,y:.78,z}}
                    design.event(event, state)
                    ui.event(event, state)
                }
                emit('serve', 0, 1.5, 3)
                emit('paddle', 0, 1.5, 6)
                emit('table', 0, 1)
                emit('table', 0, -1)
                emit('paddle', 1, -1.5, 9)
                emit('table', 1, 1)
                if (mode === 'swing') ui.input({swing:true}, state)
                if (mode === 'held') ui.input({power:.4}, state)
                emit('table', 1, 1.25)
                state.phase = 'point'
                state.score[1]++
                emit('point', 1, 0)
                paint()
            }
            fixture.miss()
        }""", gamepad)
        hint = page.locator('.tt-hint')
        flash = page.locator('.tt-flash')
        assert hint.text_content() == expected
        assert page.locator('.tt-cue').text_content() == ''
        assert page.locator('.tt-call').text_content() == 'Point · S. Ventura'
        assert page.locator('.tt-shots').text_content() == '2 shots · Peak 32 km/h'
        score, help_text = page.locator('.tt-board').get_by_role('status').all_text_contents()
        assert 'A. Kaya 0, S. Ventura 1' in score and 'after the bounce' in help_text
        assert ('release' in help_text) != tap
        assert page.locator('.tt-heading').evaluate('el => el.scrollWidth <= el.clientWidth')
        page.evaluate('fixture.state.tick += 220; fixture.paint()')
        opacity = 'el => Number(getComputedStyle(el).opacity)'
        assert .4 < flash.evaluate(opacity) < .5
        assert page.evaluate("""() => {
            const observer = new MutationObserver(() => {})
            observer.observe(document.querySelector('.tt-hud'), {subtree:true, attributes:true, childList:true})
            for (let i=0; i<100; ++i) fixture.ui.frame(fixture.state, 0, 0)
            return observer.takeRecords().length
        }""") == 0
        page.emulate_media(reduced_motion='reduce')
        assert flash.evaluate(opacity) == 1
        page.emulate_media(reduced_motion='no-preference', forced_colors='active')
        assert flash.evaluate(opacity) == 1
        page.emulate_media(forced_colors='none')
        page.evaluate('fixture.state.tick += 20; fixture.state.phase="ready"; fixture.paint()')
        assert flash.is_hidden() and hint.is_hidden()
        # A review holds the live packet but advances presentation time.
        page.evaluate('fixture.miss(); fixture.ui.frame(fixture.state,1.4,0)')
        assert flash.is_hidden() and hint.is_hidden()
        for mode in ['continue', 'swing', 'held', 'off']:
            page.evaluate('mode => fixture.miss(mode)', mode)
            assert hint.is_hidden() and flash.is_visible(), mode
        # The engine publishes both awards together on game point. The title
        # should change once, preserving the deciding rally through the break.
        title_changes = page.evaluate("""() => {
            const { state, ui, paint } = fixture
            fixture.finishGame = () => {
                Object.assign(state, {phase:'game', games:[1,0], score:[11,8]})
                const send = (kind, side, speed = 0) => ui.event({kind, side, speed, tick:state.tick}, state)
                state.tick++
                send('serve', 0)
                state.tick++
                send('paddle', 0, 10)
                state.tick++
                send('point', 0)
                send('game', 0)
                paint()
            }
            const observer = new MutationObserver(() => {})
            observer.observe(document.querySelector('.tt-call'), {childList:true})
            fixture.finishGame()
            const changes = observer.takeRecords().length
            observer.disconnect()
            return changes
        }""")
        assert title_changes == 1
        assert page.locator('.tt-call').text_content() == 'Game · A. Kaya'
        assert page.locator('.tt-shots').inner_text() == '1 shot · Peak 36 km/h'
        page.evaluate('fixture.state.tick += 460; fixture.paint()')
        assert .4 < flash.evaluate(opacity) < .5
        page.evaluate("""() => {
            const { state, ui, paint } = fixture
            Object.assign(state, {phase:'point', tick:state.tick+30})
            ui.event({kind:'let', side:1, tick:state.tick}, state)
            paint()
        }""")
        assert flash.inner_text() == 'Let · Serve again' and flash.evaluate(opacity) == 1
        page.evaluate('fixture.state.phase="rally"; fixture.paint()')
        page.evaluate('document.getAnimations().forEach(animation => animation.finish())')
        assert page.locator('.tt-board').evaluate(opacity) == 1
        assert .84 <= page.locator('.tt-event').evaluate(opacity) < 1
        assert .84 <= page.locator('.tt-open').evaluate(opacity) < 1
        page.emulate_media(reduced_motion='reduce')
        assert page.locator('.tt-event').evaluate(opacity) == 1
        assert page.locator('.tt-open').evaluate(opacity) == 1
        page.emulate_media(reduced_motion='no-preference')
        page.keyboard.press('Escape')
        page.get_by_role('button', name='Display settings').click()
        for setting in ['High contrast', 'Large score']:
            page.get_by_role('switch', name=setting).click()
        page.get_by_role('button', name='Done').click()
        page.keyboard.press('Escape')
        page.evaluate('fixture.miss(); fixture.state.tick += 220; fixture.paint()')
        assert flash.evaluate(opacity) == 1
        for width, height in [(640,360), (375,320), (645,500), (320,568), (390,844)]:
            page.set_viewport_size(dict(width=width, height=height))
            page.wait_for_function('document.querySelector("canvas").width === innerWidth')
            assert page.get_by_role('heading', level=1).count() == 1
            gaps = flash.evaluate("""el => {
                const r = el.getBoundingClientRect()
                const [top,bottom] = JSON.parse(document.querySelector('canvas').dataset.table)
                const clearance = ['.tt-board', '.tt-open'].map(selector => {
                    const other = document.querySelector(selector).getBoundingClientRect()
                    return Math.max(r.top-other.bottom, other.top-r.bottom, r.left-other.right, other.left-r.right)
                })
                return [...clearance, Math.max(top-r.bottom,r.top-bottom)]
            }""")
            assert min(gaps) >= 8, (width, height, gaps)
            assert page.locator('.tt-shots').evaluate('el => el.scrollWidth <= el.clientWidth')
        page.keyboard.press('Escape')
        page.get_by_role('button', name='Display settings').click()
        page.get_by_role('switch', name='Point banners').click()
        page.get_by_role('button', name='Done').click()
        page.keyboard.press('Escape')
        page.evaluate('fixture.miss()')
        assert flash.is_hidden() and hint.is_hidden()
        assert 'S. Ventura 1' in page.locator('.tt-sr').text_content()
        page.evaluate('fixture.finishGame()')
        assert flash.is_visible() and page.locator('.tt-call').text_content() == 'Game · A. Kaya'
        assert page.locator('.tt-shots').is_hidden()
        page.evaluate('fixture.state.tick=0; fixture.state.phase="ready"; fixture.paint()')
        assert flash.is_hidden()
        print(expected, 'passed')
        page.close()
    assert not errors, errors
    browser.close()
