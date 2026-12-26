"""Run against the Vite server via python tests/ui/browser.py http://localhost:5173."""
import os
import sys
from playwright.sync_api import sync_playwright

with sync_playwright() as api:
    browser = api.chromium.launch(executable_path=os.getenv('CHROMIUM'))
    page = browser.new_page()
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto(sys.argv[1].rstrip('/') + '/tests/ui/fixture.html')
    page.wait_for_function('!!window.fixture', timeout=5000)
    for width, height in [(1920, 1080), (1280, 720), (320, 568), (568, 320), (667, 375), (844, 390), (360, 640)]:
        page.set_viewport_size(dict(width=width, height=height))
        board = page.locator('.tt-board')
        rect = board.bounding_box()
        assert 0 <= rect['x'] <= width - rect['width']
        assert 0 <= rect['y'] <= height - rect['height']
        assert page.locator('.tt-stakes').text_content() == 'Match point'
        assert page.locator('.tt-serving .tt-name').text_content() == 'A. Kaya'
        page.wait_for_function('document.querySelector("canvas").width === innerWidth')
        top, bottom = page.locator('canvas').evaluate('el => JSON.parse(el.dataset.table)')
        gap = max(top - rect['y'] - rect['height'], rect['y'] - bottom)
        assert gap >= 8, (width, height, gap)
        print(width, height, 'table gap', round(gap, 1))
    count = page.evaluate('''() => {
        const observer = new MutationObserver(() => {})
        observer.observe(document.querySelector('.tt-board'), {
            subtree:true, characterData:true, childList:true, attributes:true
        })
        const {paint} = fixture
        for (let i=0; i<10000; ++i) paint()
        return observer.takeRecords().length
    }''')
    assert count == 0
    page.evaluate('fixture.state.score[1]++; fixture.paint()')
    assert 'Deuce' in page.get_by_role('status').text_content()
    page.evaluate("fixture.ui.event({kind:'game',side:1},fixture.state)")
    assert page.locator(".tt-flash").text_content() == "Game · S. Ventura"
    page.evaluate("fixture.state.phase='rally'; fixture.paint()")
    assert page.locator(".tt-flash").is_hidden()
    page.evaluate("fixture.ui.dispose()")
    assert page.locator(".tt-hud").count() == 0
    assert not errors, errors
    browser.close()
