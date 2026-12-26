"""Inspect help and action cues against the real controls module."""
import os
import sys
from playwright.sync_api import sync_playwright

with sync_playwright() as api:
    browser = api.chromium.launch(executable_path=os.getenv('CHROMIUM'))
    touch = os.getenv('TOUCH') == '1'
    tap = os.getenv('TAP', '1') == '1'
    left = os.getenv('LEFT') == '1'
    width, height = map(int, os.getenv('SIZE', '640x360').split('x'))
    page = browser.new_page(viewport=dict(width=width,height=height), has_touch=touch, device_scale_factor=float(os.getenv('DPR', '.75')))
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.set_default_timeout(120000)

    def snap(label):
        if os.getenv('CAPTURE'):
            page.screenshot(path=os.environ['CAPTURE']+label+'.png')

    def click(label):
        page.get_by_role('button', name=label,exact=True).click()

    query = '?controlMode=' + ('tap' if tap else 'release') + '&controlHand=' + ('left' if left else 'right')
    page.goto(sys.argv[1].rstrip('/') + '/' + query)
    page.wait_for_function("Number(document.querySelector('canvas')?.dataset.presented)>0")
    cue = page.locator('.tt-cue')
    print('Cue', cue.inner_text())
    snap('entry')
    if touch:
        assert bool(page.locator('.tt-touch-left').count()) == left
        assert bool(page.locator('.tt-touch-place').count()) == tap
        page.get_by_role('button', name='Pause match').tap()
    else:
        page.keyboard.press('Escape')
    click('How to play')
    dialog = page.locator('.tt-menu')
    for index in range(2):
        if index:
            click('Next')
        snap('step'+str(index))
        print('Guide', index, dialog.inner_text(), dialog.evaluate('el=>[el.scrollWidth-el.clientWidth,el.scrollHeight-el.clientHeight]'))
        if tap and touch:
            text = dialog.locator('.tt-guide').inner_text()
            assert 'Place' in text and 'Hold' not in text
            assert ('Tap Serve' if index == 0 else 'Tap once') in text
        if tap and not touch:
            text = dialog.locator('.tt-guide').inner_text()
            assert 'release' not in text and 'Hold' not in text
            assert ('within one second' if index == 0 else 'press Drive or Loop') in text
    page.keyboard.press('Escape')
    click('Resume')
    if touch:
        if tap:
            assert cue.text_content() == 'Tap Serve'
            place = page.get_by_role('button', name='Tap to set placement')
            place.tap(position=dict(x=30,y=22))
            page.locator('.tt-touch-place.tt-touch-target').wait_for()
            snap('target')
        page.locator('.tt-touch-shots button').filter(has_text='Serve').tap()
    else:
        page.keyboard.down('Space')
        if not tap:
            page.wait_for_function("document.querySelector('.tt-cue').textContent === 'Release'")
            page.keyboard.up('Space')
    page.wait_for_function("!document.querySelector('.tt-cue').textContent",timeout=60000)
    if tap and not touch:
        page.keyboard.up('Space')
    snap('play')
    assert not errors, errors
    browser.close()
