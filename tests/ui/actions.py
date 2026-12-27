"""Check all pause actions after scoring in the integrated game."""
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
    # Repeat a genuine serve after a let. Never manufacture a point or a match state.
    for attempt in range(5):
        page.keyboard.down('Space')
        page.wait_for_function('document.querySelector(".tt-cue").textContent === "Release"')
        page.keyboard.up('Space')
        page.wait_for_function('document.querySelector(".tt-cue").textContent !== "Release"')
        page.wait_for_function("""document.querySelector(".tt-cue").textContent === "Serve · Space" ||
            Array.from(document.querySelectorAll(".tt-points")).some(el => Number(el.textContent) > 0)""")
        if page.locator('.tt-points').all_text_contents() != ['0', '0']:
            break
    assert page.locator('.tt-points').all_text_contents() != ['0', '0']
    page.keyboard.press('Escape')
    page.get_by_role('button',name='Resume',exact=True).wait_for()
    with_career = bool(page.get_by_role('button', name='Career', exact=True).count())
    for width,height in [(640,360),(568,320),(480,320),(740,450),(960,520),
                         (1024,540),(1280,720),(360,640),(320,501),(320,521),(320,568)]:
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
        assert count == (7 if with_career else 6) and horizontal == 0 and vertical == 0, metrics
        assert inset >= 6 and target >= 44, metrics
    page.keyboard.press('Shift+Tab')
    assert page.locator(':focus').text_content() == 'Tournament'
    page.set_viewport_size(dict(width=568,height=320))
    route = [('ArrowUp', 'Match stats'), ('ArrowRight', 'Career')] if with_career else []
    route.extend([
        ('ArrowUp', 'Restart match'), ('ArrowLeft', 'Display settings'),
        ('ArrowDown', 'Match stats'), ('ArrowRight', 'Career' if with_career else 'Tournament'),
    ])
    if with_career:
        # Tournament spans both columns. Reversing or wrapping should stay on the right.
        route.extend([('ArrowDown', 'Tournament'), ('ArrowUp', 'Career'),
                      ('ArrowDown', 'Tournament'), ('ArrowDown', 'How to play'),
                      ('ArrowUp', 'Tournament')])
    route.extend([('Tab', 'Resume'), ('Shift+Tab', 'Tournament')])
    for direction, target in route:
        page.keyboard.press(direction)
        assert page.locator(':focus').text_content() == target
    if os.getenv('CAPTURE'):
        page.screenshot(path=os.environ['CAPTURE'] + 'direction.png')
    assert not errors, errors
    browser.close()
