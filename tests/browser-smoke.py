"""Optional local smoke test: Python Playwright and Chromium required."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import os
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
    page.wait_for_timeout(100)
    assert 'Controller connected' in page.locator('#controllerStatus').inner_text()
    page.evaluate('window.__fakePad.buttons[5].pressed=true');page.wait_for_timeout(100)
    assert page.locator('#reality').inner_text()=='CHRONO'
    page.evaluate('window.__fakePad.buttons[5].pressed=false');page.wait_for_timeout(50)
    page.evaluate('window.__fakePad.buttons[9].pressed=true');page.wait_for_timeout(100)
    assert page.locator('#pause').is_visible()
    page.evaluate('window.__fakePad.buttons[9].pressed=false');page.wait_for_timeout(50)
    page.locator('#resumeBtn').click()
    page.keyboard.press('r');page.wait_for_timeout(100)
    assert page.locator('#fragments').inner_text().startswith('0 / 2')
    assert page.locator('#reality').inner_text()=='PRIME'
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
    mobile.set_content((root/'dist/index.html').read_text());mobile.locator('#startBtn').tap()
    assert mobile.locator('[data-control="ShiftLeft"]').is_visible()
    mobile.locator('[data-control="ShiftLeft"]').tap(); mobile.wait_for_timeout(100)
    assert mobile.locator('#reality').inner_text()=='INVERSE'
    assert not errors,errors
    assert mobile.evaluate('document.documentElement.scrollWidth <= innerWidth')
    print('Chromium desktop + mobile viewport smoke checks passed; no uncaught page errors.')
    browser.close()
