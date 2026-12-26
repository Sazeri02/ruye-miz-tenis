"""Run against the calibration host with tournament installed and native AI absent."""
import os
import sys
from playwright.sync_api import sync_playwright

with sync_playwright() as api:
    browser = api.chromium.launch(executable_path=os.getenv('CHROMIUM'))
    page = browser.new_page(viewport=dict(width=640, height=360))
    page.set_default_timeout(90000)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto(sys.argv[1])
    page.wait_for_selector('canvas[data-tick]')
    page.keyboard.press('Escape')
    page.get_by_role('button', name='Tournament').click()
    unavailable = page.get_by_role('heading', name='Tournament unavailable')
    unavailable.wait_for()
    if os.getenv('CAPTURE'):
        page.screenshot(path=os.environ['CAPTURE'] + 'partial.png')
    assert not page.get_by_role('button', name='Start circuit').count()
    page.get_by_role('button', name='Retry').click()
    unavailable.wait_for()
    assert not page.evaluate("localStorage.getItem('rmt.tournament.v1')")
    page.keyboard.press('Escape')
    assert page.locator(':focus').text_content() == 'Tournament'
    page.keyboard.press('Escape')
    page.wait_for_selector('canvas[data-paused=false]')
    assert not errors, errors
    print('Incomplete worker rejected twice, no save, exhibition resumed')
    browser.close()
