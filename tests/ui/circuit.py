"""Run with a real tournament, AI, engine, controls and WebAssembly on a clean test origin."""
import os
import sys
from playwright.sync_api import sync_playwright

with sync_playwright() as api:
    browser = api.chromium.launch(executable_path=os.getenv('CHROMIUM'))
    page = browser.new_page(viewport=dict(width=640, height=360))
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.set_default_timeout(90000)
    page.goto(sys.argv[1])

    def snap(name):
        if os.getenv('CAPTURE'):
            page.screenshot(path=os.environ['CAPTURE'] + name + '.png')

    def click(text):
        page.get_by_role('button', name=text, exact=True).click()

    def open_draw():
        page.wait_for_selector('canvas[data-tick]')
        page.keyboard.press('Escape')
        click('Tournament')
        page.locator('.tt-fixture').wait_for()

    open_draw()
    snap('intro')
    preview = page.locator('.tt-fixture bdi').all_text_contents()
    assert len(preview) == 2
    assert not page.evaluate("localStorage.getItem('rmt.tournament.v1')")
    click('Start circuit')
    page.wait_for_selector('canvas[data-paused=false]')
    assert page.locator('.tt-name').first.text_content() == 'You'
    names = page.locator('.tt-name').all_text_contents()
    print('Active', names)
    assert names == preview
    page.wait_for_function('Number(document.querySelector("canvas").dataset.presented) > 0')
    snap('playing')
    assert page.locator('.tt-event bdi').evaluate('el => el.scrollWidth <= el.clientWidth')
    page.reload()
    open_draw()
    snap('preview')
    assert 'first serve' in page.locator('dialog').inner_text()
    assert names[1] in page.locator('dialog').inner_text()
    click('Resume circuit')
    page.wait_for_selector('canvas[data-paused=false]')
    assert page.locator('.tt-name').all_text_contents() == names
    if os.getenv('RUN_MATCH') == '1':
        # Drive the integrated controls. The opponent, scoring and table worker use real WASM.
        page.evaluate("""() => {
          let frame = 0
          function serve() {
            if (document.querySelector('dialog[open]')) return
            const edge = ++frame % 5
            if (edge < 2) {
              const type = edge ? 'keyup' : 'keydown'
              window.dispatchEvent(new KeyboardEvent(type, {code:'Space', key:' ', bubbles:true}))
            }
            requestAnimationFrame(serve)
          }
          requestAnimationFrame(serve)
        }""")
        page.wait_for_selector('dialog[open]', timeout=1200000)
        snap('result')
        print('Result', page.locator('dialog').inner_text())
        scores = page.locator('.tt-games').all_text_contents()
        assert '3' in scores, scores

        def stored():
            return page.evaluate("JSON.parse(localStorage.getItem('rmt.tournament.v1')).events")

        results = stored()
        assert len(results) == 1 and len(results[0]) == 1, results
        print('First fixture', results[0][0])
        click('Tournament')
        page.locator('.tt-fixture').wait_for()
        snap('recorded')
        assert page.locator('.tt-fixture b').all_text_contents() == scores
        page.evaluate("""() => {
          window.recorded = []
          document.querySelector('#app').addEventListener('tournamentchange', () => {
            queueMicrotask(() => {
              const meter = document.querySelector('.tt-progress')
              if (meter) window.recorded.push(meter.value)
            })
          })
        }""")
        click('Continue draw')
        page.get_by_role('button', name='Next event').wait_for()
        snap('champion')
        counts = page.evaluate('window.recorded')
        assert set(range(1, 8)).issubset(counts), counts
        print('Table progress', counts)
        print('Final', page.locator('dialog').inner_text())
        assert len(stored()[0]) == 7
        click('Next event')
        page.wait_for_selector('canvas[data-paused=false]')
        page.wait_for_selector('dialog[open]', state='hidden')
        next_names = page.locator('.tt-name').all_text_contents()
        assert stored()[1] == []
        page.wait_for_function('Array.from(document.querySelectorAll(".tt-games")).every(cell => cell.textContent === "0")')
        snap('next')
        page.reload()
        open_draw()
        snap('restored')
        assert 'STOP 2 OF 3' in page.locator('dialog').inner_text().upper()
        assert next_names[1] in page.locator('dialog').inner_text()
        click('Resume circuit')
        page.wait_for_selector('canvas[data-paused=false]')
        assert page.locator('.tt-name').all_text_contents() == next_names
        print('Reload', next_names)
    assert not errors, errors
    browser.close()
