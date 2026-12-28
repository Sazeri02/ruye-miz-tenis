"""Check real menu navigation against the release entry with simulated standard pads.

Run CHROMIUM=/usr/bin/chromium python tests/ui/menu.py http://127.0.0.1:4173
after npm run release and npm run preview. CAPTURE can point outside the checkout.
"""
import os
import sys
from playwright.sync_api import sync_playwright


with sync_playwright() as api:
    browser = api.chromium.launch(executable_path=os.getenv('CHROMIUM'), args=['--enable-unsafe-swiftshader'])
    page = browser.new_page(viewport=dict(width=640, height=360))
    page.set_default_timeout(90000)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.add_init_script("""
        const makePad = index => ({
            id: 'Standard ' + index, index, mapping: 'standard', connected: true,
            axes: [0, 0, 0, 0], buttons: Array.from({length: 17}, () => ({pressed: false, value: 0}))
        })
        const pads = [makePad(0), makePad(1)]
        navigator.getGamepads = () => pads
        const next = () => new Promise(requestAnimationFrame)
        window.hit = async (index, slot = 1) => {
            const button = pads[slot].buttons[index]
            button.value = 1
            await next()
            await next()
            button.value = 0
            await next()
        }
    """)
    page.goto(sys.argv[1])
    page.wait_for_function('Number(document.querySelector("canvas")?.dataset.presented) > 0')
    dialog = page.locator('dialog.tt-menu')
    press = page.keyboard.press

    def capture(name):
        if os.getenv('CAPTURE'):
            page.screenshot(path=os.environ['CAPTURE'] + name + '.png')

    def focused(name):
        assert page.locator(':focus').text_content() == name, page.locator(':focus').inner_text()
        assert page.locator(':focus').evaluate("b => getComputedStyle(b).outlineStyle != 'none'")

    def check_bounds(width, height):
        page.set_viewport_size(dict(width=width, height=height))
        metrics = dialog.evaluate("""dialog => {
            const rect = dialog.getBoundingClientRect()
            const controls = [...dialog.querySelectorAll('button')].map(b => b.getBoundingClientRect())
            return [dialog.scrollWidth - dialog.clientWidth, dialog.scrollHeight - dialog.clientHeight,
                Math.min(...controls.map(b => b.height)), Math.round(rect.right)]
        }""")
        print(width, height, metrics)
        assert metrics[:2] == [0, 0] and metrics[2] >= 44, metrics
        if width >= 960:
            assert metrics[3] < width * .3
        capture(str(width))

    # A connected, idle first controller must not monopolize the menu.
    page.evaluate('hit(9)')
    assert dialog.is_visible()
    focused('Resume')
    assert 'D-pad' in dialog.locator('.tt-hints').inner_text()
    tick = page.locator('canvas').get_attribute('data-tick')
    page.evaluate('hit(15)')
    focused('How to play')
    capture('pad')
    page.keyboard.down('Enter')
    page.keyboard.down('Enter')
    page.keyboard.up('Enter')
    assert dialog.locator('h2').inner_text() == 'First serve'
    press('Escape')
    focused('How to play')
    assert 'Enter' in dialog.locator('.tt-hints').inner_text()
    press('End')
    focused('Tournament')
    # An attached pad must not take focus away from a keyboard user editing a name.
    press('Enter')
    dialog.locator('.tt-fixture').wait_for()
    press('ArrowDown')
    focused('Change name')
    press('Enter')
    field = dialog.get_by_role('textbox', name='Player name')
    assert field.evaluate('input => input === document.activeElement')
    press('Home')
    assert field.evaluate('input => input.selectionEnd === 0')
    press('End')
    assert field.evaluate('input => input.selectionStart === input.value.length')
    press('Escape')
    focused('Change name')
    press('Escape')
    focused('Tournament')
    press('Tab')
    focused('Resume')
    press('Shift+Tab')
    focused('Tournament')
    # A shortened visual viewport can no longer fit all of the actions.
    page.set_viewport_size(dict(width=320, height=292))
    page.wait_for_function("""() => {
        const d = document.querySelector('dialog.tt-menu').getBoundingClientRect()
        const f = document.activeElement.getBoundingClientRect()
        return f.top >= d.top + 4 && f.bottom <= d.bottom - 4
    }""", timeout=5000)
    focused('Tournament')
    press('Home')
    focused('Resume')
    assert dialog.evaluate('d => d.scrollTop === 0')
    page.set_viewport_size(dict(width=640, height=360))
    page.evaluate('hit(13, 0)')
    focused('Display settings')
    page.evaluate('hit(0, 0)')
    assert page.get_by_role('switch', name='Large score').evaluate('b => b === document.activeElement')
    page.evaluate('hit(1)')
    focused('Display settings')
    for width, height in [(480, 320), (568, 320), (320, 568), (390, 844), (960, 520), (1280, 720)]:
        check_bounds(width, height)
        focused('Display settings')
    # The same arrow must now follow the vertical list, not a stale compact grid.
    press('ArrowDown')
    focused('Restart match')
    press('Enter')
    focused('Keep playing')
    press('Escape')
    focused('Restart match')
    assert page.locator('canvas').get_attribute('data-tick') == tick
    page.evaluate('hit(1)')
    assert not dialog.is_visible()
    page.wait_for_function('tick => Number(document.querySelector("canvas").dataset.tick) > tick', arg=int(tick))
    assert not errors, errors
    print('Paused tick', tick, 'resumed')
    browser.close()
