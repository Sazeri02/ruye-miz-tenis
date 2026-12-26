"""Check the career launcher and scoreboard over the live 3D host with touch controls."""
import os
import sys
from playwright.sync_api import sync_playwright

with sync_playwright() as api:
    browser = api.chromium.launch(executable_path=os.getenv('CHROMIUM'))
    page = browser.new_page(viewport=dict(width=640, height=360), has_touch=True)
    page.set_default_timeout(120000)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto(sys.argv[1])
    def snap(name):
        if os.getenv('CAPTURE'):
            page.screenshot(path=os.environ['CAPTURE'] + name + '.png')
    def tap(label):
        page.get_by_role('button', name=label, exact=True).tap()
        print('Tapped', label)
    def size(label):
        report = page.locator('.tt-menu').evaluate("""e => ({
            width: e.scrollWidth - e.clientWidth, height: e.scrollHeight - e.clientHeight,
            minButton: Math.min(...Array.from(e.querySelectorAll('button'), b => b.clientHeight))
        })""")
        print(label, report)
        snap(label)
        return report
    page.wait_for_selector('canvas[data-presented]')
    tap('Pause match')
    size('exhibition')
    assert page.locator('.tt-actions button').filter(has_text='Tournament').count() == 1
    tap('Career')
    tap('Open career')
    page.wait_for_selector('canvas[data-tick][data-paused=true]')
    snap('desk')
    shared = os.getenv('SAME_NAME') == '1'
    name = 'Ines Alessandra West' if shared else 'میرا کریمی Alexandra Wesson'
    page.get_by_placeholder('Alex').fill(name)
    tap('Start career')
    for i in range(2):
        page.locator('.tt-career button.drill').first.tap()
    tap('Play match')
    page.wait_for_selector('canvas[data-tick][data-paused=false]')
    page.wait_for_function('Number(document.querySelector("canvas").dataset.presented)>0')
    assert page.locator('.tt-name').first.get_attribute('title') == name
    assert name in page.locator('.tt-sr').inner_text()
    label = page.locator('.tt-name').first
    expected = 'Alessandra' if shared else 'میرا کریمی…'
    assert label.inner_text() == expected, label.inner_text()
    assert page.locator('.tt-name').last.inner_text() == 'Ines Valo'
    assert label.evaluate('n => n.scrollWidth <= n.clientWidth')
    assert not page.locator('.tt-board').evaluate("el => el.getBoundingClientRect().bottom > document.querySelector('[aria-label=\"Drag to move\"]').getBoundingClientRect().top")
    snap('touch')
    tap('Pause match')
    assert not page.locator('.tt-actions button').filter(has_text='Tournament').count()
    assert page.locator('.tt-menu .tt-summary tbody th').first.text_content() == name
    measurements = []
    for w,h in [(640,360), (568,320), (320,568), (390,844)]:
        page.set_viewport_size(dict(width=w, height=h))
        measurements.append(size('menu-' + str(w)))
    tap('Leave fixture')
    tap('Keep playing')
    assert page.locator(':focus').text_content() == 'Leave fixture'
    assert not errors, errors
    assert all(m['width'] == m['height'] == 0 and m['minButton'] >= 44 for m in measurements)
    browser.close()
