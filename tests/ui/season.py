"""Generate a complete circuit via the native Vite worker and verify the replacement prompt."""
import os
import sys
from playwright.sync_api import sync_playwright

with sync_playwright() as api:
    browser = api.chromium.launch(executable_path=os.getenv('CHROMIUM'))
    page = browser.new_page(viewport=dict(width=640, height=360))
    page.set_default_timeout(120000)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto(sys.argv[1])

    def pause():
        page.wait_for_selector('canvas[data-tick]')
        page.keyboard.press('Escape')
        page.get_by_role('button', name='Resume', exact=True).wait_for()

    def click(text):
        page.get_by_role('button', name=text, exact=True).click()

    def snap(name):
        if os.getenv('CAPTURE'):
            page.screenshot(path=os.environ['CAPTURE'] + name + '.png')

    pause()
    complete = page.evaluate("""async () => {
      const api = await import('/src/tournament/index.ts')
      const tour = api.invitation('Noor Saleh', 1800000000000)
      const slot = api.tourSlot(localStorage)
      if (slot.read().status !== 'empty') throw Error('Expected an empty slot')
      const worker = api.createWorkerTable()
      try {
        while (!tour.complete) {
          const draw = tour.current
          if (draw.champion) {
            tour.nextEvent()
            continue
          }
          const match = draw.next[0]
          const games = await worker.run(match, draw.event)
          draw.record({matchId:match.id, games})
        }
        if (slot.write(tour) !== 'saved') throw Error('Unable to save the circuit')
        return {leader:tour.leader.name, champion:tour.current.champion.name,
                counts:tour.events.map(e => e.results.length), data:tour.save()}
      } finally { worker.dispose() }
    }""")
    print('Completed fixtures', complete['counts'], 'leader', complete['leader'])
    assert complete['counts'] == [7, 7, 7]
    page.reload()
    pause()
    click('Tournament')
    page.get_by_role('button', name='New circuit').wait_for()
    snap('complete')
    view = page.locator('dialog').inner_text()
    assert complete['leader'] in view and complete['champion'] in view
    click('New circuit')
    snap('replace')
    assert page.locator('.tt-menu .tt-body bdi').inner_text() == 'Noor Saleh'
    assert page.locator(':focus').text_content() == 'Keep results'
    page.keyboard.press('Escape')
    assert page.evaluate("localStorage.getItem('rmt.tournament.v1')") == complete['data']
    click('New circuit')
    click('Replace circuit')
    page.wait_for_selector('canvas[data-paused=false]')
    assert page.evaluate("JSON.parse(localStorage.getItem('rmt.tournament.v1')).events") == [[]]
    assert page.locator('.tt-name').first.get_attribute('title') == 'Noor Saleh'
    snap('replacement')
    page.reload()
    pause()
    click('Tournament')
    page.get_by_role('button', name='Resume circuit').wait_for()
    assert page.locator('.tt-fixture bdi').first.text_content() == 'Noor Saleh'
    snap('reloaded')
    assert not errors, errors
    print('Cancel kept 21 results. Confirm opened one fresh draw.')
    browser.close()
