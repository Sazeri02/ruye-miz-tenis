"""Run on a host providing its own tournament via installMatchMenu."""
import os
import sys
from playwright.sync_api import sync_playwright

with sync_playwright() as api:
    browser = api.chromium.launch(executable_path=os.getenv('CHROMIUM'))
    page = browser.new_page(viewport=dict(width=640, height=360))
    page.set_default_timeout(120000)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto(sys.argv[1])
    page.wait_for_selector('canvas[data-tick]')
    page.keyboard.press('Escape')
    launch = page.get_by_role('button', name='Start tournament', exact=True)
    launch.wait_for()
    print(page.locator('.tt-actions').inner_text())
    if os.getenv('CAPTURE'):
        page.screenshot(path=os.environ['CAPTURE'] + 'legacy.png')
    assert not page.get_by_role('button', name='Tournament', exact=True).count()
    launch.click()
    page.wait_for_selector('canvas[data-paused=false]')
    page.wait_for_function('document.querySelector(".tt-format").textContent==="Best of 5"')
    assert page.locator('.tt-event bdi').text_content() == 'Quarterfinals'
    assert 'Opal Quay Open' in page.locator('.tt-event').get_attribute('title')
    print('Legacy launch', page.locator('.tt-name').all_text_contents())
    if os.getenv('CAPTURE'):
        page.screenshot(path=os.environ['CAPTURE'] + 'active.png')
    page.keyboard.press('Escape')
    page.get_by_role('button', name='Leave tournament', exact=True).wait_for()
    assert 'OPAL QUAY OPEN' in page.locator('.tt-kicker').inner_text().upper()
    assert page.locator('.tt-summary tbody th').all_text_contents() == page.locator('.tt-name').all_text_contents()
    if os.getenv('CAPTURE'):
        page.screenshot(path=os.environ['CAPTURE'] + 'pause.png')
    assert not errors, errors
    browser.close()
