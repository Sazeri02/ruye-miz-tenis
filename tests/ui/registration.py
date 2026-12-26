"""Exercise a real tournament slot in a disposable Chromium profile."""
import os
import sys
from playwright.sync_api import sync_playwright

with sync_playwright() as api:
    browser = api.chromium.launch(executable_path=os.getenv('CHROMIUM'))
    page = browser.new_page(viewport=dict(width=640, height=360))
    page.set_default_timeout(120000)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))

    def snap(name):
        if os.getenv('CAPTURE'):
            page.screenshot(path=os.environ['CAPTURE'] + name + '.png')

    def click(label):
        page.get_by_role('button', name=label, exact=True).click()
        print('Selected', label)

    def draw():
        page.wait_for_selector('canvas[data-presented]')
        page.keyboard.press('Escape')
        click('Tournament')
        page.locator('.tt-fixture').wait_for()
        return page.locator('.tt-fixture bdi').all_text_contents()

    page.goto(sys.argv[1])
    initial = draw()
    assert initial[0] == 'You'
    snap('intro')
    click('Change name')
    field = page.locator('.tt-registration input')
    assert field.evaluate('el => el === document.activeElement')
    field.fill(initial[1])
    page.keyboard.press('Enter')
    assert field.get_attribute('aria-invalid') == 'true'
    assert 'in the draw' in page.locator('.tt-registration [role=alert]').text_content()
    snap('taken')
    field.fill('  Noor   Saleh  ')
    page.keyboard.press('ArrowLeft')
    assert field.evaluate('el => el === document.activeElement')
    page.keyboard.press('Enter')
    names = ['Noor Saleh', initial[1]]
    assert page.locator('.tt-fixture bdi').all_text_contents() == names
    assert page.locator(':focus').text_content() == 'Change name'
    snap('registered')
    assert page.evaluate("localStorage.getItem('rmt.tournament.v1')") is None
    click('Start circuit')
    page.wait_for_selector('canvas[data-paused=false]')
    assert page.locator('.tt-name').all_text_contents() == names
    snap('live')
    page.reload()
    assert draw() == names
    assert not page.get_by_role('button', name='Change name').count()
    snap('restored')
    click('Resume circuit')
    page.wait_for_selector('canvas[data-paused=false]')
    assert page.locator('.tt-name').all_text_contents() == names
    print('After reload', names)
    assert not errors, errors
    browser.close()
