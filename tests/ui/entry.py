"""Integration check for the production host with UI, controls and WASM installed."""
import os
import sys
from playwright.sync_api import sync_playwright

with sync_playwright() as api:
    browser = api.chromium.launch(executable_path=os.getenv('CHROMIUM'))
    page = browser.new_page(viewport=dict(width=740, height=450), has_touch=True)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.set_default_timeout(90000)
    page.goto(sys.argv[1])
    page.wait_for_function('Number(document.querySelector("canvas[data-tick]")?.dataset.tick)>24')
    canvas = page.locator('canvas[data-tick]')
    def tick():
        return int(canvas.get_attribute('data-tick'))

    pad = page.get_by_role('img', name='Drag to move')
    board = page.locator('.tt-board')
    rect = board.bounding_box()
    gap = pad.bounding_box()['y'] - (rect['y'] + rect['height'])
    assert gap > 0, gap
    if os.getenv('CAPTURE'):
        page.screenshot(path=os.environ['CAPTURE'] + 'touch.png')

    page.keyboard.press('Escape')
    page.get_by_role('button', name='Resume').wait_for()
    start = tick()
    page.get_by_role('button', name='How to play').tap()
    for label in ('Hold Serve','Slide on Move','Tap Top','Top right button'):
        assert label in page.locator('.tt-guide').text_content()
        page.get_by_role('button', name='Done' if label == 'Top right button' else 'Next').tap()
    assert page.get_by_role('button', name='Resume').is_visible()
    page.evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))')
    assert tick() == start
    if os.getenv('CAPTURE'):
        page.screenshot(path=os.environ['CAPTURE'] + 'pause.png')
    page.keyboard.press('Escape')
    page.wait_for_function('n => Number(document.querySelector("canvas[data-tick]").dataset.tick)>n', arg=start)
    page.keyboard.press('Escape')
    restart = page.get_by_role('button', name='Restart match', exact=True)
    restart.click()
    assert tick() > start
    page.evaluate('''() => {
      window.resetTicks = []
      const canvas = document.querySelector("canvas[data-tick]")
      new MutationObserver(() => resetTicks.push(Number(canvas.dataset.tick)))
        .observe(canvas, {attributes:true,attributeFilter:['data-tick']})
    }''')
    restart.click()
    page.wait_for_function('resetTicks.includes(0)')
    assert page.locator('.tt-points').all_text_contents() == ['0','0']
    assert page.locator('.tt-cue').text_content() == 'Your serve'
    page.keyboard.down('Space')
    page.wait_for_function('document.querySelector(".tt-cue").textContent === "Release"')
    page.keyboard.up('Space')
    page.wait_for_function('document.querySelector(".tt-cue").textContent === ""')
    page.wait_for_function('Array.from(document.querySelectorAll(".tt-points")).some(el => Number(el.textContent) > 0)')
    print('score', page.locator('.tt-points').all_text_contents(), 'tick', tick())
    page.keyboard.press('Escape')
    page.get_by_role('button', name='Match stats').tap()
    stats = page.locator('.tt-breakdown tbody tr').first
    assert stats.locator('td').all_text_contents() == page.locator('.tt-points').all_text_contents()
    if os.getenv('CAPTURE'):
        page.screenshot(path=os.environ['CAPTURE'] + 'stats.png')
    page.keyboard.press('Escape')
    assert page.locator(':focus').text_content() == 'Match stats'
    restart.click()
    page.evaluate('resetTicks.length = 0')
    restart.click()
    page.wait_for_function('resetTicks.includes(0)')
    page.keyboard.press('Escape')
    assert page.locator('.tt-points').all_text_contents() == ['0','0']
    assert not page.get_by_role('button', name='Match stats').count()
    assert not errors, errors
    print('Move pad clearance', round(gap,1), 'paused tick', start, 'restart tick 0')
    browser.close()
