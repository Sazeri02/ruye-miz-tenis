"""Inspect entry, large score and rotation on the integrated touch court."""
import os
import sys
from playwright.sync_api import sync_playwright

with sync_playwright() as api:
    browser = api.chromium.launch(executable_path=os.getenv('CHROMIUM'))
    page = browser.new_page(viewport=dict(width=390,height=844),has_touch=True,device_scale_factor=.75)
    errors = []
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.set_default_timeout(100000)
    page.goto(sys.argv[1].rstrip('/')+'/?controlMode=tap&controlHand=left')
    page.wait_for_function("Number(document.querySelector('canvas')?.dataset.presented)>0")
    menu = page.get_by_role('button',name='Pause match')

    def snap(label, expanded):
        if os.getenv('CAPTURE'):
            page.screenshot(path=os.environ['CAPTURE'] + label + '.png')
        rect = menu.bounding_box()
        board = page.locator('.tt-board').bounding_box()
        gap = rect['x'] - board['x'] - board['width']
        print(label,menu.inner_text(),round(gap,1),rect['width'],rect['height'])
        if not os.getenv('BEFORE'):
            assert menu.inner_text() == ('Menu' if expanded else '')
        assert gap >= 8 and min(rect['width'],rect['height']) >= 44
        assert 'Tap Serve' in page.locator('.tt-heading').text_content()

    def resize(width,height):
        page.set_viewport_size(dict(width=width,height=height))
        page.wait_for_function("Math.abs(document.querySelector('canvas').width/document.querySelector('canvas').height-innerWidth/innerHeight)<.01")

    def change_size():
        menu.tap()
        for label in ['How to play','Tournament','Career']:
            assert page.get_by_role('button', name=label,exact=True).count() == 1
        page.get_by_role('button',name='Display settings').tap()
        page.get_by_role('switch',name='Large score').tap()
        page.get_by_role('button', name='Done').tap()
        page.get_by_role('button', name='Resume',exact=True).tap()

    snap('portrait',True)
    if os.getenv('BEFORE'):
        browser.close()
        sys.exit()
    change_size()
    snap('large',False)
    resize(320,568)
    snap('small',False)
    change_size()
    resize(640,360)
    snap('wide',True)
    assert not errors,errors
    browser.close()
