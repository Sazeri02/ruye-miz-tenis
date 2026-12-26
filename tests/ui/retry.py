"""Send one intentionally stale keyboard command through Chromium, then a fresh serve."""
import os
import sys
import time
from playwright.sync_api import sync_playwright

with sync_playwright() as api:
    browser = api.chromium.launch(executable_path=os.getenv('CHROMIUM'))
    page = browser.new_page(viewport=dict(width=640,height=360), device_scale_factor=.75)
    errors = []
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.set_default_timeout(100000)

    def snap(label):
        if os.getenv('CAPTURE'):
            page.screenshot(path=os.environ['CAPTURE'] + label + '.png')

    page.goto(sys.argv[1].rstrip('/') + '/?controlMode=tap')
    page.wait_for_function("Number(document.querySelector('canvas')?.dataset.presented)>0")
    cue = page.locator('.tt-cue')
    snap('entry')
    print('Initial', cue.text_content())
    assert cue.text_content() == 'Serve · Space'
    board = page.get_by_role('region',name='Scoreboard')
    initial = board.aria_snapshot()
    print('Before',initial)
    before = page.locator('.tt-points').all_text_contents()
    cdp = page.context.new_cdp_session(page)
    page.evaluate("""() => {
        window.samples = []
        window.addEventListener('keydown', e=>{
            samples.push([e.code, performance.now()-e.timeStamp])
        },{capture:true})
    }""")
    stamp = time.time()-2
    for event in ['keyDown','keyUp']:
        cdp.send('Input.dispatchKeyEvent',dict(type=event,code='Space',key=' ',timestamp=stamp,windowsVirtualKeyCode=32))
    page.evaluate('new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done())))')
    snap('late')
    print('Late',cue.text_content(), page.evaluate('window.samples'))
    assert page.locator('.tt-points').all_text_contents() == before
    print('After',board.aria_snapshot())
    if os.getenv('BEFORE'):
        browser.close()
        sys.exit()
    else:
        assert cue.text_content() == 'Serve again'
        assert 'Serve again' in board.aria_snapshot()
        assert initial in board.aria_snapshot()
        assert board.get_by_role('status').count() == 2
    page.keyboard.press('Space')
    page.wait_for_function("document.querySelector('.tt-cue').textContent === ''", timeout=30000)
    snap('served')
    print('After fresh key',cue.text_content(), page.evaluate('window.samples'))
    assert 'Serve again' not in board.aria_snapshot()
    assert not errors, errors
    browser.close()
