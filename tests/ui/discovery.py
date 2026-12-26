"""Exercise the first-serve navigation affordance in an integrated host."""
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

    def snap(name):
        if os.getenv('CAPTURE'):
            page.screenshot(path=os.environ['CAPTURE'] + name + '.png')

    pause = page.get_by_role('button', name='Pause match')
    page.wait_for_function('Number(document.querySelector("canvas")?.dataset.presented)>0')
    assert pause.get_attribute('aria-keyshortcuts') == 'Escape'
    assert pause.inner_text() == 'Menu · Esc'
    assert page.locator('.tt-event bdi').text_content() == 'Exhibition'
    snap('entry')
    pause.click()
    menu = page.locator('.tt-menu')
    assert 'EXHIBITION' in menu.inner_text().upper()
    assert menu.get_by_role('button', name='Tournament', exact=True).count() == 1
    assert menu.get_by_role('button', name='Career', exact=True).count() == 1
    snap('launchers')
    page.keyboard.press('Escape')
    page.evaluate('''() => {
      window.samples = []
      window.addEventListener('keyup', event => {
        if (event.code === 'Space') window.releaseTime = performance.now()
      }, {capture:true})
      const canvas = document.querySelector('canvas')
      new MutationObserver(() => {
        const cue = document.querySelector('.tt-cue').textContent
        window.samples.push([performance.now(), canvas.dataset.tick, cue])
      }).observe(canvas, {attributes:true, attributeFilter:['data-tick']})
    }''')
    page.keyboard.down('Space')
    page.wait_for_function('document.querySelector(".tt-cue").textContent === "Release"')
    assert pause.bounding_box()['width'] == 44
    page.keyboard.up('Space')
    page.wait_for_function('window.samples.some(([t]) => t > window.releaseTime)')
    gap = page.evaluate('samples.find(([t]) => t > window.releaseTime)[0] - window.releaseTime')
    print('First frame after keyup in ms', round(gap), 'last five samples', page.evaluate('samples.slice(-5)'))
    page.wait_for_function('!document.querySelector(".tt-cue").textContent', timeout=30000)
    assert page.locator('.tt-launch-label').is_hidden()
    snap('released')
    print('Entry cue hidden after first serve, normal button width', pause.bounding_box()['width'])
    assert not errors, errors
    browser.close()
