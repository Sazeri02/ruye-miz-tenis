"""Storage incidents on a clean browser context. Use an integrated game with department 20."""
import os
import sys
from playwright.sync_api import sync_playwright

with sync_playwright() as api:
    browser = api.chromium.launch(executable_path=os.getenv('CHROMIUM'))
    page = browser.new_page(viewport=dict(width=360, height=640), has_touch=True)
    page.set_default_timeout(90000)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto(sys.argv[1])

    def tap(name):
        page.get_by_role('button', name=name, exact=True).tap()

    def open_draw():
        page.wait_for_selector('canvas[data-tick]')
        tap('Pause match')
        tap('Tournament')
        page.locator('.tt-guide').wait_for()

    def snapshot(name):
        if os.getenv('CAPTURE'):
            page.screenshot(path=os.environ['CAPTURE'] + name + '.png')
        assert page.locator('dialog').evaluate('el => el.scrollWidth <= el.clientWidth')

    key = 'rmt.tournament.v1'
    open_draw()
    snapshot('fresh')
    page.evaluate("""() => {
        const write = Storage.prototype.setItem
        Storage.prototype.setItem = function (name, data) {
          if (name === 'rmt.tournament.v1') throw new DOMException('Full', 'QuotaExceededError')
          return write.call(this, name, data)
        }
        window.restoreWrites = () => { Storage.prototype.setItem = write }
    }""")
    tap('Start circuit')
    page.get_by_role('button', name='Retry save').wait_for()
    assert not page.evaluate('key => localStorage.getItem(key)', key)
    assert page.locator('canvas[data-paused=true]').count()
    snapshot('quota')
    page.evaluate('restoreWrites()')
    tap('Retry save')
    page.get_by_role('button', name='Resume circuit').wait_for()
    saved = page.evaluate('key => localStorage.getItem(key)', key)
    assert saved
    snapshot('recovered')
    page.evaluate('key => localStorage.setItem(key, "unreadable")', key)
    tap('Resume circuit')
    page.get_by_text('another tab', exact=False).wait_for()
    snapshot('conflict')
    assert page.locator('canvas[data-paused=true]').count()
    page.reload()
    open_draw()
    assert 'kept' in page.locator('dialog').inner_text()
    snapshot('invalid')
    assert page.evaluate('key => localStorage.getItem(key)', key) == 'unreadable'
    tap('Back')
    tap('Resume')
    page.wait_for_selector('canvas[data-paused=false]')
    assert not errors, errors
    print('Recovered from quota, preserved a changed slot and refused a damaged save')
    browser.close()
