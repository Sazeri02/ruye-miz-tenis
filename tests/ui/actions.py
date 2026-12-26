"""Check six native pause actions after scoring in the integrated game."""
import os
import sys
from playwright.sync_api import sync_playwright

with sync_playwright() as api:
    browser = api.chromium.launch(executable_path=os.getenv('CHROMIUM'))
    page = browser.new_page(viewport=dict(width=640, height=360))
    page.set_default_timeout(90000)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto(sys.argv[1])
    page.wait_for_selector('canvas[data-tick]')
    page.keyboard.down('Space')
    page.wait_for_function('document.querySelector(".tt-cue").textContent === "Release"')
    page.keyboard.up('Space')
    page.wait_for_function('Array.from(document.querySelectorAll(".tt-points")).some(el => Number(el.textContent) > 0)')
    page.keyboard.press('Escape')
    page.get_by_role('button',name='Resume',exact=True).wait_for()
    for width,height in [(640,360),(568,320),(740,450),(1024,540),(320,568)]:
        page.set_viewport_size(dict(width=width,height=height))
        metrics = page.locator('dialog').evaluate("""d => {
          const rect = d.getBoundingClientRect()
          const actions = [...d.querySelectorAll('button')].map(x => x.getBoundingClientRect())
          return [actions.length, d.scrollWidth - d.clientWidth, d.scrollHeight - d.clientHeight,
            Math.round(rect.bottom - actions.at(-1).bottom), Math.min(...actions.map(a => a.height))]
        }""")
        print(width, height, metrics)
        if os.getenv('CAPTURE') and width in (568, 640, 320):
            page.screenshot(path=os.environ['CAPTURE'] + str(width) + '.png')
        count, horizontal, vertical, inset, target = metrics
        assert count == 6 and horizontal == 0 and vertical == 0, metrics
        assert inset >= 6 and target >= 44, metrics
    page.keyboard.press('ArrowUp')
    assert page.locator(':focus').text_content() == 'Tournament'
    assert not errors, errors
    browser.close()
