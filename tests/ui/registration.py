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

    def career_slots():
        return page.evaluate("Object.fromEntries(Object.entries(localStorage).filter(([k]) => k.includes('.career.')))")
    importing = os.getenv('CAREER_ENTRY') == '1'
    if importing:
        page.goto(sys.argv[1].rstrip('/') + '/?career=1')
        page.get_by_label('Player name').fill('Noor Saleh')
        click('Start career')
        stored = career_slots()
        assert stored
        snap('profile')
        page.get_by_role('link', name='Exhibition').click()
        page.wait_for_url(lambda url: 'career' not in url)
    else:
        page.goto(sys.argv[1])
    initial = draw()
    assert initial[0] == 'You'
    snap('intro')
    click('Change name')
    field = page.locator('.tt-registration input')
    assert field.evaluate('el => el === document.activeElement')
    if os.getenv('CHECK_FIELD'):
        page.set_viewport_size(dict(width=320, height=292))
        dialog = page.locator('.tt-menu')
        def measure(label):
            metrics = dialog.evaluate('''el => ({
              overflow: [el.scrollWidth-el.clientWidth, el.scrollHeight-el.clientHeight],
              actionHeight: Math.min(...Array.from(el.querySelectorAll('button'), b=>b.clientHeight))
            })''')
            print(label, metrics)
            snap(label)
            return metrics
        labelled = page.get_by_role('textbox', name='Player name', exact=True).count()
        print('Exact accessible label', labelled)
        initialSize = measure('compact')
        field.fill(initial[1])
        page.keyboard.press('Enter')
        invalidSize = measure('compact-error')
        field.fill('Morgan')
        alert = dialog.locator('[role=alert]').count()
        print('Stale alerts', alert)
        if os.getenv('CHECK_FIELD') == 'before':
            browser.close()
            sys.exit()
        assert labelled == 1 and alert == 0
        for metrics in (initialSize, invalidSize):
            assert metrics['overflow'] == [0,0] and metrics['actionHeight'] >= 44
        assert field.get_attribute('aria-invalid') is None
        page.keyboard.press('Escape')
        assert page.locator(':focus').inner_text() == 'Change name'
        assert page.locator('.tt-fixture bdi').all_text_contents() == initial
        page.set_viewport_size(dict(width=640,height=360))
        click('Change name')
    field.fill(initial[1])
    page.keyboard.press('Enter')
    assert field.get_attribute('aria-invalid') == 'true'
    assert 'in the draw' in page.locator('.tt-registration [role=alert]').text_content()
    snap('taken')
    for index, (value, issue) in enumerate([
            ('\u200b', 'Enter a player name'),
            (initial[1].replace(' ', '\u00a0'), 'in the draw'),
            (initial[1] + '\u2060', 'in the draw')]):
        field.fill(value)
        page.keyboard.press('Enter')
        assert field.get_attribute('aria-invalid') == 'true'
        assert issue in page.locator('.tt-registration [role=alert]').text_content()
        snap('invalid' + str(index))
    print('Rejected an invisible name and two visually identical opponents')
    if importing:
        copy = page.get_by_role('button', name='Use career name', exact=True)
        assert copy.get_attribute('title') == 'Noor Saleh'
        click('Use career name')
    else:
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
    if importing:
        assert career_slots() == stored
        print('Career slots unchanged', len(stored))
    print('After reload', names)
    assert not errors, errors
    browser.close()
