"""Use the real career desk on a disposable browser context."""
import json
import os
import sys
from playwright.sync_api import sync_playwright

with sync_playwright() as api:
    browser = api.chromium.launch(executable_path=os.getenv('CHROMIUM'))
    page = browser.new_page(viewport=dict(width=740, height=450))
    page.set_default_timeout(120000)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto(sys.argv[1].rstrip('/') + '/?view=match#court')
    def snap(name):
        if os.getenv('CAPTURE'):
            page.screenshot(path=os.environ['CAPTURE'] + name + '.png')
    def click(label):
        page.get_by_role('button', name=label, exact=True).click()
    page.wait_for_selector('canvas[data-tick]')
    page.keyboard.press('Escape')
    click('Career')
    assert page.locator(':focus').text_content() == 'Keep playing'
    snap('prompt')
    page.keyboard.press('Escape')
    assert page.locator(':focus').text_content() == 'Career'
    assert 'career=' not in page.url
    page.keyboard.press('Enter')
    click('Open career')
    page.wait_for_url('**/?view=match&career=1#court')
    page.wait_for_selector('canvas[data-tick][data-paused=true]')
    canvas = page.locator('canvas[data-tick]')
    assert page.locator('.tt-hud').is_hidden()
    assert int(canvas.get_attribute('data-tick')) == 0
    page.get_by_placeholder('Alex').fill('Morgan')
    click('Start career')
    for i in range(2):
        page.locator('.tt-career button.drill').first.click()
    snap('training')
    assert int(canvas.get_attribute('data-tick')) == 0
    names = page.locator('.tt-career .rivals h2').all_text_contents()
    print('Expected competitors', names)
    click('Play match')
    page.wait_for_selector('canvas[data-tick][data-paused=false]')
    page.wait_for_function('Number(document.querySelector("canvas").dataset.tick)>0')
    page.wait_for_selector('.tt-board')
    print('HUD', page.locator('.tt-name').all_text_contents(), page.locator('.tt-event').text_content())
    assert names == page.locator('.tt-name').all_text_contents()
    assert page.locator('.tt-format').text_content() == 'Best of 5'
    assert page.locator('.tt-event bdi').text_content() == 'Quarterfinal'
    snap('playing')
    page.keyboard.down('Space')
    page.wait_for_function('document.querySelector(".tt-cue").textContent === "Release"')
    page.keyboard.up('Space')
    page.wait_for_function('document.querySelector(".tt-cue").textContent === ""')
    page.keyboard.press('Escape')
    page.get_by_role('heading', name='Match paused').wait_for()
    snap('pause')
    print('Menu', page.locator('.tt-menu').inner_text())
    assert 'RIVER OPEN' in page.locator('.tt-kicker').inner_text().upper()
    assert names == page.locator('.tt-menu .tt-summary tbody th').all_text_contents()
    click('Leave fixture')
    assert page.locator(':focus').text_content() == 'Keep playing'
    snap('return')
    click('Keep playing')
    assert page.locator(':focus').text_content() == 'Leave fixture'
    click('Leave fixture')
    page.set_viewport_size(dict(width=360, height=640))
    tick = canvas.get_attribute('data-tick')
    page.evaluate('''() => {
      const read = Storage.prototype.getItem
      Storage.prototype.getItem = () => { throw new DOMException('Blocked','SecurityError') }
      window.restoreReads = () => { Storage.prototype.getItem = read }
    }''')
    click('Return to career')
    assert 'allow site storage' in page.locator('.tt-menu [role=alert]').text_content()
    assert page.locator(':focus').text_content() == 'Retry save'
    assert canvas.get_attribute('data-tick') == tick
    assert canvas.get_attribute('data-paused') == 'true'
    snap('blocked')
    with page.expect_download() as event:
        click('Download backup')
    download = event.value
    assert download.suggested_filename == 'ruye-miz-tenis-career.json'
    payload = json.loads(json.loads(download.path().read_text())['data'])
    assert payload['player']['name'] == names[0]
    assert len(payload['actions']) == 2
    assert page.locator('.tt-menu').evaluate('e => e.clientHeight >= e.scrollHeight && e.clientWidth >= e.scrollWidth')
    assert canvas.get_attribute('data-tick') == tick
    print('Recovered player and drills', payload['player']['name'], payload['actions'])
    page.evaluate('restoreReads()')
    # A separate writer changed both slots. Never replace those entries during recovery.
    page.evaluate('''() => {
      const initial = Object.entries(localStorage).filter(([k]) => k.includes('.career.'))
      if (!initial.length) throw Error('No career storage')
      initial.forEach(([k]) => localStorage.setItem(k, 'different'))
      window.restoreSlots = () => {
        if (!initial.every(([k]) => localStorage.getItem(k) === 'different')) throw Error('Conflicting save replaced')
        initial.forEach(([k,v]) => localStorage.setItem(k,v))
      }
    }''')
    click('Retry save')
    assert 'No results were replaced' in page.locator('.tt-menu [role=alert]').text_content()
    assert page.locator('.tt-menu button').count() == 3
    snap('conflict')
    page.evaluate('restoreSlots()')
    page.keyboard.press('Enter')
    page.get_by_role('button', name='Play match', exact=True).wait_for()
    assert page.locator('.tt-career .rivals h2').all_text_contents() == names
    assert int(canvas.get_attribute('data-tick')) == 0
    snap('restored')
    if os.getenv('RUN_MATCH') == '1':
        click('Play match')
        page.wait_for_selector('canvas[data-paused=false]')
        # Capture the native game's score at each set boundary without changing simulation time.
        page.on('console', lambda msg: print(msg.text) if msg.text.startswith('Games ') else None)
        page.evaluate("""() => {
          const scores = () => Array.from(document.querySelectorAll('.tt-games'), node => Number(node.textContent))
          const observer = new MutationObserver(() => {
            const games = scores()
            console.log('Games ' + games.join('–') + ' at tick ' + document.querySelector('canvas').dataset.tick)
          })
          document.querySelectorAll('.tt-games').forEach(node => observer.observe(node, {childList:true}))
          let frame = 0
          function serve() {
            if (document.querySelector('.tt-menu[open]')) return
            const edge = ++frame % 5
            if (edge < 2) {
              const type = edge ? 'keyup' : 'keydown'
              window.dispatchEvent(new KeyboardEvent(type, {code:'Space', key:' ', bubbles:true}))
            }
            requestAnimationFrame(serve)
          }
          requestAnimationFrame(serve)
        }""")
        menu = page.locator('dialog.tt-menu[open]')
        menu.wait_for(timeout=1200000)
        snap('result')
        print('Recorded result', menu.inner_text())
        assert '3' in page.locator('.tt-games').all_text_contents()
        assert not menu.get_by_role('button', name='Play again').count()
        summary = page.locator('.tt-career-summary')
        assert names[1] in summary.text_content()
        assert summary.is_hidden()
        print('Career summary', summary.text_content())
        menu.get_by_role('button', name='Continue career', exact=True).click()
        assert page.locator(':focus').text_content() == 'Return to career'
        rewards = menu.locator('.tt-rewards')
        assert rewards.locator('span').inner_text() in summary.text_content()
        assert rewards.locator('strong').inner_text() in summary.text_content() or 'Advanced' in summary.text_content()
        print('Player progress', rewards.inner_text())
        snap('continue')
        click('Return to career')
        desk = page.locator('dialog.tt-career[open]')
        desk.wait_for()
        snap('progressed')
        print('Next fixture', desk.locator('h1').inner_text())
        assert int(canvas.get_attribute('data-tick')) == 0
        assert desk.locator('h1').inner_text() != 'River Open' or 'Semifinal' in desk.text_content()
    assert not errors, errors
    browser.close()
