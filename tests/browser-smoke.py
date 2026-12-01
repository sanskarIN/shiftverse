"""Optional local smoke test: Python Playwright and Chromium required."""
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
import os
import json
root = Path(__file__).resolve().parents[1]
with sync_playwright() as p:
    engine=os.environ.get('BROWSER','chromium')
    options={'executable_path':os.environ.get('CHROMIUM') or ('/usr/bin/chromium' if Path('/usr/bin/chromium').exists() else None),'args':['--no-sandbox']} if engine=='chromium' else {}
    browser=getattr(p,engine).launch(**options)
    page = browser.new_page(viewport={'width':1280,'height':850})
    errors=[]
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.set_content((root/'dist/index.html').read_text())
    assert page.locator('#menu').is_visible()
    version=json.loads((root/'package.json').read_text())['version']
    expect(page.locator('footer .version')).to_have_text(f'v{version} · MIT · AI-assisted development')
    # The launch screen is a mission dashboard, not an active gameplay HUD.
    assert page.locator('.menu-hero').is_visible()
    assert page.locator('.menu-rooms').is_visible()
    assert page.locator('#levels button').count()==10
    assert page.locator('#levels button:disabled').count()==9
    expect(page.locator('#campaignProgressText')).to_have_text('0 / 10 cleared')
    assert page.locator('#levels button[data-status=next]').count()==1
    assert page.locator('#levels button[data-status=locked]').count()==9
    assert page.locator('#advancedTools .sv-workshop').count()==1
    assert page.locator('#advancedTools .replay-lab').count()==1
    assert page.locator('#advancedTools .sv-workshop').is_hidden()
    page.locator('#advancedTools>summary').click()
    page.locator('.sv-workshop>summary').click()
    expect(page.locator('#svw-name')).to_be_visible()
    # Synchronize with the deferred initialization before typing.
    expect(page.locator('.sv-workshop')).to_have_attribute('data-ready','true')
    name=page.locator('#svw-name')
    name.fill('Keyboard check ')
    name.press('End')
    name.press('f')
    name.press('p')
    expect(name).to_have_value('Keyboard check fp')
    assert page.locator('#expandBtn').get_attribute('aria-pressed')=='false'
    page.locator('#advancedTools>summary').click()
    expect(page.locator('.sv-workshop')).to_have_js_property('open',False)
    assert page.locator('.bar').is_hidden()
    assert page.locator('#objectiveSummary').is_hidden()
    for width,height in [(1280,720),(1024,600)]:
        page.set_viewport_size({'width':width,'height':height})
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        assert page.locator('.stage').evaluate('(e)=>e.getBoundingClientRect().bottom <= innerHeight + 1')
        assert page.locator('#overlay').evaluate('(e)=>e.scrollHeight <= e.clientHeight + 1')
        assert page.locator('#startBtn').evaluate('(e)=>e.getBoundingClientRect().height >= 44')
        assert page.locator('#levels button').last.evaluate(
            '(e)=>e.getBoundingClientRect().bottom <= document.querySelector(".stage").getBoundingClientRect().bottom')
    page.set_viewport_size({'width':1280,'height':850})
    standard_width=page.locator('.stage').bounding_box()['width']
    page.locator('#expandBtn').click()
    assert page.locator('.stage').bounding_box()['width'] > standard_width
    page.locator('#expandBtn').click()
    assert page.locator('#expandBtn').get_attribute('aria-pressed')=='false'
    page.locator('#expandBtn').click()
    assert page.locator('body').evaluate('(node)=>node.classList.contains("expanded")')
    assert page.locator('#expandBtn').get_attribute('aria-pressed')=='true'
    # Browser shortcuts (Find, Print) must not toggle game-only controls.
    page.evaluate('''() => {
      window.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyF',ctrlKey:true,bubbles:true}));
      window.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyP',ctrlKey:true,bubbles:true}));
    }''')
    assert page.locator('#expandBtn').get_attribute('aria-pressed')=='true'
    assert not page.locator('#pause').is_visible()
    page.locator('#startBtn').click()
    assert page.locator('#resetSaveBtn').is_disabled()
    assert page.locator('#importBtn').is_disabled()
    assert page.locator('#exportBtn').is_enabled()
    assert not page.locator('#overlay').is_visible()
    assert page.locator('.bar').is_visible()
    assert page.locator('#objectiveSummary').is_visible()
    # A text editor must not restart, pause, expand or shift the running game.
    page.evaluate("""() => {
      const input=document.createElement('textarea');
      input.id='shortcut-focus-fixture';document.body.append(input);input.focus();
    }""")
    field=page.locator('#shortcut-focus-fixture')
    for key in ['r','p','f','2']: field.press(key)
    expect(field).to_have_value('rpf2')
    assert page.locator('#overlay').is_hidden()
    expect(page.locator('#reality')).to_have_text('PRIME')
    assert page.locator('#expandBtn').get_attribute('aria-pressed')=='true'
    field.evaluate('(el)=>el.remove()')
    page.locator('#game').focus()
    page.set_viewport_size({'width':1024,'height':600})
    assert page.locator('#game').evaluate('(e)=>e.getBoundingClientRect().bottom <= innerHeight + 1')
    page.set_viewport_size({'width':1280,'height':850})
    assert 'PRIME 1 fragment' in page.locator('#objectiveSummary').inner_text()
    page.keyboard.press('f')
    assert page.locator('#expandBtn').get_attribute('aria-pressed')=='false'
    assert not page.locator('body').evaluate('(node)=>node.classList.contains("expanded")')
    assert page.locator('#hintBtn').get_attribute('aria-expanded')=='false'
    page.locator('#hintBtn').click()
    assert page.locator('#hintBtn').get_attribute('aria-expanded')=='true'
    assert 'cyan fragment' in page.locator('#hint').inner_text()
    page.locator('#hintBtn').click()
    page.keyboard.down('d'); page.wait_for_timeout(560); page.keyboard.up('d'); page.wait_for_timeout(200)
    assert page.locator('#fragments').inner_text().startswith('1 / 2'),page.locator('#fragments').inner_text()
    assert 'INVERSE 1 fragment' in page.locator('#objectiveSummary').inner_text()
    assert 'PRIME' not in page.locator('#objectiveSummary').inner_text()
    page.keyboard.press('2',delay=80);page.wait_for_timeout(800)
    assert page.locator('#reality').inner_text()=='INVERSE'
    page.keyboard.press('Escape');assert page.locator('#pause').is_visible()
    page.locator('#resumeBtn').click();assert not page.locator('#overlay').is_visible()
    # An injected standard gamepad exercises real browser integration without hardware.
    page.evaluate('''() => {
      window.__fakePad = {connected:true,mapping:'standard',index:0,axes:[0,0],
        buttons:Array.from({length:17},()=>({pressed:false}))};
      Object.defineProperty(navigator,'getGamepads',{configurable:true,
        value:()=>[window.__fakePad]});
    }''')
    expect(page.locator('#controllerStatus')).to_contain_text('Controller connected', timeout=5000)
    page.evaluate('window.__fakePad.buttons[5].pressed=true')
    expect(page.locator('#reality')).to_have_text('CHRONO', timeout=5000)
    page.evaluate('''() => { window.__fakePad.buttons[5].pressed=false;
      return new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))); }''')
    page.evaluate('window.__fakePad.buttons[9].pressed=true')
    expect(page.locator('#pause')).to_be_visible(timeout=5000)
    page.evaluate('''() => { window.__fakePad.buttons[9].pressed=false;
      return new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))); }''')
    page.locator('#resumeBtn').click()
    page.keyboard.press('r')
    expect(page.locator('#fragments')).to_contain_text('0 / 2', timeout=5000)
    expect(page.locator('#reality')).to_have_text('PRIME', timeout=5000)
    page.locator('#muteBtn').click();assert page.locator('#muteBtn').inner_text()=='Sound off'
    page.wait_for_timeout(100)
    if os.environ.get('SCREENSHOT'):page.screenshot(path=os.environ['SCREENSHOT'])
    if engine!='chromium':
        assert not errors,errors
        print(f'{engine} desktop smoke checks passed; no uncaught page errors.')
        browser.close()
        raise SystemExit(0)
    mobile=browser.new_page(viewport={'width':390,'height':844},is_mobile=True,has_touch=True,device_scale_factor=2)
    mobile.on('pageerror', lambda error: errors.append(str(error)))
    mobile.set_content((root/'dist/index.html').read_text())
    for width,height in [(390,844),(320,568)]:
        mobile.set_viewport_size({'width':width,'height':height})
        assert mobile.evaluate('document.documentElement.scrollWidth <= innerWidth')
        assert mobile.locator('#startBtn').evaluate('(e)=>e.getBoundingClientRect().bottom <= innerHeight')
        assert mobile.locator('#overlay').evaluate('(e)=>e.scrollHeight <= e.clientHeight + 1')
    mobile.set_viewport_size({'width':390,'height':844})
    mobile.locator('#startBtn').tap()
    assert mobile.locator('[data-control="ShiftLeft"]').is_visible()
    mobile.locator('[data-control="ShiftLeft"]').tap()
    expect(mobile.locator('#reality')).to_have_text('INVERSE', timeout=5000)
    assert not errors,errors
    assert mobile.evaluate('document.documentElement.scrollWidth <= innerWidth')
    print('Chromium desktop + mobile viewport smoke checks passed; no uncaught page errors.')
    browser.close()
