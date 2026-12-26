"""Verify that keyboard users can leave a circuit fixture and recover it later."""
import os
import sys
from playwright.sync_api import sync_playwright

with sync_playwright() as api:
    browser = api.chromium.launch(executable_path=os.getenv('CHROMIUM'))
    page = browser.new_page(viewport=dict(width=640, height=360))
    page.set_default_timeout(120000)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto(sys.argv[1])
    page.wait_for_selector('canvas[data-tick]')
    original = page.locator('.tt-name').all_text_contents()
    press = page.keyboard.press

    def snap(name):
        if os.getenv('CAPTURE'):
            page.screenshot(path=os.environ['CAPTURE'] + name + '.png')

    def choose(label):
        page.get_by_role('button', name=label, exact=True).wait_for()
        assert page.locator(':focus').text_content() == label
        press('Enter')

    def select_last(label):
        press('Escape')
        page.get_by_role('button', name='Resume', exact=True).wait_for()
        press('Shift+Tab')
        choose(label)

    select_last('Tournament')
    choose('Start circuit')
    page.wait_for_selector('canvas[data-paused=false]')
    entered = page.locator('.tt-name').all_text_contents()
    assert entered != original
    saved = page.evaluate("localStorage.getItem('rmt.tournament.v1')")
    select_last('Leave fixture')
    snap('leave')
    choose('Stay in fixture')
    choose('Leave fixture')
    press('ArrowDown')
    choose('Start exhibition')
    page.wait_for_selector('canvas[data-paused=false]')
    page.wait_for_function('Number(document.querySelector("canvas").dataset.tick)>0')
    assert page.locator('.tt-name').all_text_contents() == original
    assert not page.locator('.tt-circuit').count()
    assert page.locator('.tt-format').is_hidden()
    assert page.evaluate("localStorage.getItem('rmt.tournament.v1')") == saved
    snap('exhibition')
    select_last('Tournament')
    choose('Resume circuit')
    page.wait_for_selector('canvas[data-paused=false]')
    assert page.locator('.tt-name').all_text_contents() == entered
    assert not errors, errors
    print('Restored', original, 'then resumed', entered)
    browser.close()
