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
    assert not errors, errors
    browser.close()
