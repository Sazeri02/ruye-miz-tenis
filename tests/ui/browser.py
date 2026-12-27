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
    for width, height in [(1920, 1080), (1280, 720), (320, 568), (568, 320), (640, 360), (667, 375), (844, 390), (360, 640)]:
        page.set_viewport_size(dict(width=width, height=height))
        board = page.locator('.tt-board')
        rect = board.bounding_box()
        assert 0 <= rect['x'] <= width - rect['width']
        assert 0 <= rect['y'] <= height - rect['height']
        assert page.locator('.tt-stakes').text_content() == 'Match point'
        cue = page.locator('.tt-cue')
        assert cue.text_content() == 'Serve · Space'
        left = cue.bounding_box()
        right = page.locator('.tt-stakes').bounding_box()
        assert left['x'] + left['width'] <= right['x'] - 4, (width, left, right)
        assert left['y'] == right['y']
        assert page.locator('.tt-heading').evaluate('el => el.scrollWidth <= el.clientWidth')
        assert page.locator('.tt-serving .tt-name').text_content() == 'A. Kaya'
        page.wait_for_function('document.querySelector("canvas").width === innerWidth')
        top, bottom = page.locator('canvas').evaluate('el => JSON.parse(el.dataset.table)')
        gap = max(top - rect['y'] - rect['height'], rect['y'] - bottom)
        assert gap >= 8, (width, height, gap)
        if width == 640:
            bug = page.locator('.tt-event').bounding_box()
            assert bug and bug['x'] == rect['x'] and bug['y'] + bug['height'] < height * .15
            assert rect['y'] > height * .77 and rect['x'] + rect['width'] < width * .32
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
    score, retry = board.get_by_role('status').all_text_contents()
    assert 'Deuce' in score and 'A. Kaya 10, S. Ventura 10' in score
    assert retry == ''
    assert page.locator('.tt-cue').text_content() == 'Serve · Space'
    page.evaluate("fixture.ui.input({power:.5,serve:false}, fixture.state); fixture.paint()")
    assert page.locator('.tt-cue').text_content() == 'Release'
    page.evaluate("fixture.ui.input({power:0,serve:false}, fixture.state); fixture.state.server=1; fixture.paint()")
    assert page.locator('.tt-cue').text_content() == ''
    assert page.locator('.tt-game').is_visible()
    page.evaluate('fixture.state.server=0; fixture.paint()')
    page.evaluate("fixture.ui.event({kind:'game',side:1},fixture.state)")
    assert page.locator(".tt-flash").text_content() == "Game · S. Ventura"
    page.evaluate("fixture.state.phase='rally'; fixture.paint()")
    assert page.locator(".tt-flash").is_hidden()
    page.set_viewport_size(dict(width=568,height=320))
    press = page.keyboard.press
    press('Escape')
    dialog = page.get_by_role('dialog')
    assert dialog.is_visible()
    assert dialog.evaluate('el => el.scrollHeight === el.clientHeight')
    assert page.locator(':focus').text_content() == 'Resume'
    press('ArrowDown')
    press('Enter')
    assert page.locator('h2').text_content() == 'First serve'
    press('Escape')
    assert page.locator(':focus').text_content() == 'How to play'
    press('ArrowDown')
    press('ArrowDown')
    press('Enter')
    assert page.locator(':focus').text_content() == 'Keep playing'
    press('Escape')
    press('Tab')
    assert page.locator(':focus').text_content() == 'Resume'
    press('Enter')
    assert page.evaluate("fixture.calls") == [True,False]
    page.get_by_label('Pause match').click()
    page.get_by_role('button',name='Restart match').click()
    page.get_by_role('button',name='Restart match').click()
    assert page.evaluate("fixture.calls") == [True,False,True,'restart',False]
    page.evaluate('''() => {
        const buttons = Array.from({length:16}, () => ({pressed:false}))
        navigator.getGamepads = () => [{id:'Test',index:0,connected:true,mapping:'standard',axes:[],buttons}]
        fixture.paint()
        fixture.hit = i => {
            buttons[i].pressed = true
            fixture.paint()
            fixture.paint()
            buttons[i].pressed = false
            fixture.paint()
        }
    }''')
    page.evaluate('fixture.hit(9);fixture.hit(13);fixture.hit(0)')
    for title in ['First serve','Play a return','Vary the spin','Read the score']:
        assert page.locator('h2').text_content() == title
        assert dialog.evaluate('el => el.scrollHeight === el.clientHeight && el.scrollTop === 0')
        page.evaluate('fixture.hit(0)')
    assert page.locator(':focus').text_content() == 'How to play'
    page.evaluate('fixture.hit(1)')
    assert not dialog.is_visible()
    page.set_viewport_size(dict(width=390,height=844))
    press('Escape')
    page.get_by_text('Display settings').click()
    for switch in page.get_by_role('switch').all():
        switch.click()
    page.get_by_text('Done').click()
    press('Escape')
    assert page.locator('.tt-board').evaluate("el => getComputedStyle(el).fontSize") == '17px'
    page.evaluate("fixture.ui.event({kind:'point',side:1},fixture.state)")
    assert page.locator('.tt-flash').is_hidden()
    stored = page.evaluate("JSON.parse(localStorage.getItem('ruye.ui.v1'))")
    assert stored == dict(large=True, contrast=True, announcements=False)
    page.evaluate('''() => {
        Object.assign(fixture.state,{phase:'game',score:[11,9]})
        fixture.paint()
    }''')
    assert page.locator('.tt-game').text_content() == 'Game 01'
    assert page.locator('.tt-serving').count() == 0
    page.evaluate('''() => {
        Object.assign(fixture.state,{phase:'match',games:[2,0]})
        fixture.ui.event({kind:'match', side:0}, fixture.state)
        fixture.paint()
    }''')
    assert page.locator('h2').text_content() == 'A. Kaya wins'
    assert page.locator('.tt-game').text_content() == 'Game 02'
    page.get_by_text('View court').click()
    page.evaluate('fixture.paint()')
    assert not dialog.is_visible()
    page.get_by_label('Match result').click()
    page.get_by_text('Play again').click()
    assert page.evaluate("fixture.calls.at(-1)") == 'restart'
    page.evaluate('''() => {
        Object.assign(fixture.state,{phase:'ready',games:[0,0],score:[0,0]})
        fixture.paint()
    }''')
    assert page.locator('.tt-serving').count() == 1
    assert page.locator('.tt-flash').is_hidden()
    assert page.locator('.tt-cue').text_content() == 'Serve · RB'
    page.evaluate('navigator.getGamepads = () => []; fixture.paint()')
    assert page.locator('.tt-cue').text_content() == 'Serve · Space'
    page.evaluate('fixture.state.phase="rally"; fixture.paint()')
    assert page.locator('.tt-cue').text_content() == ''
    press('Escape')
    page.evaluate("fixture.ui.dispose()")
    assert page.evaluate("fixture.calls.slice(-2)") == [True,False]
    assert page.locator(".tt-hud").count() == 0
    page.goto(sys.argv[1].rstrip('/') + '/tests/ui/fixture.html?long')
    page.wait_for_function('!!window.fixture')
    assert page.locator('.tt-name').first.text_content() == 'Nakashimura'
    page.set_viewport_size(dict(width=640, height=360))
    assert page.locator('.tt-name').first.evaluate('el => el.scrollWidth <= el.clientWidth')
    assert 'Alexandria Nakashimura' in page.locator('.tt-sr').text_content()
    page.set_viewport_size(dict(width=320, height=568))
    press('Escape')
    table = page.get_by_role('table', name='Match score')
    assert table.get_by_role('columnheader').all_text_contents() == ['Player','Games','Points']
    players = table.get_by_role('rowheader')
    assert players.all_text_contents() == ['Alexandria Nakashimura','سمیرا رضایی']
    assert all(cell.evaluate('el => el.scrollWidth <= el.clientWidth') for cell in players.all())
    press('Escape')
    page.evaluate('fixture.rally(0,1,[7,10,11,14]);fixture.game([10,12]);fixture.game([11,7])')
    press('Escape')
    page.get_by_role('button', name='Match stats').click()
    assert page.locator('.tt-result-row strong').all_text_contents() == ['12–10','11–7']
    assert page.locator('.tt-result-row bdi').all_text_contents() == ['سمیرا رضایی','Alexandria Nakashimura']
    assert page.locator('.tt-longest').text_content().endswith('4 shots')
    assert page.locator('.tt-kicker').text_content() == '1 point recorded'
    assert page.locator('.tt-breakdown tbody td').all_text_contents() == [
        '0','1','0/1','—','40 km/h','50 km/h']
    assert page.locator('.tt-breakdown tbody th').all_text_contents() == [
        'Points won','Won on serve','Fastest shot']
    press('Escape')
    press('Escape')
    page.evaluate('for(let i=0; i<5; i++) fixture.game([11,i])')
    press('Escape')
    page.get_by_role('button', name='Match stats').click()
    for title in ['Games 1–3 of 7','Games 4–6 of 7','Game 7 of 7']:
        assert page.locator('.tt-games-report h3').text_content() == title
        assert dialog.evaluate('el=>el.scrollWidth===el.clientWidth && el.scrollHeight===el.clientHeight')
        page.locator('.tt-actions button').last.click()
    assert page.locator('.tt-games-report h3').text_content() == 'Games 1–3 of 7'
    press('Escape')
    press('Escape')
    # The final drive can share a render frame with match completion.
    page.evaluate('''() => {
        const buttons = Array.from({length:16}, () => ({pressed:false}))
        navigator.getGamepads = () => [{id:'Final',index:0,connected:true,mapping:'standard',axes:[],buttons}]
        fixture.paint()
        buttons[0].pressed = true
        Object.assign(fixture.state,{phase:'match',games:[4,3]})
        fixture.paint()
        fixture.paint()
    }''')
    assert page.locator(':focus').text_content() == 'Match stats'
    assert 'restart' not in page.evaluate('fixture.calls')
    page.evaluate('''() => {
        const button = navigator.getGamepads()[0].buttons[0]
        button.pressed = false
        fixture.paint()
        button.pressed = true
        fixture.paint()
    }''')
    assert page.locator('h2').text_content() == 'Match stats'
    page.goto(sys.argv[1].rstrip('/') + '/tests/ui/fixture.html?pair')
    page.set_viewport_size(dict(width=640, height=360))
    page.wait_for_function('!!window.fixture')
    page.wait_for_function("document.querySelector('.tt-name').textContent === 'Wentworth'")
    labels = page.locator('.tt-name')
    assert labels.all_text_contents() == ['Wentworth', 'Franklin']
    assert labels.first.get_attribute('title') == 'Maximiliana Wentworth'
    assert 'Maximiliana Franklin' in page.locator('.tt-sr').text_content()
    assert not errors, errors
    browser.close()
