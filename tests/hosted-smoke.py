"""Browser integration with a simulated storage adapter (default), or a real HTTP origin.
Requires Playwright and Chromium, like browser-smoke.py.
"""
from pathlib import Path
from playwright.sync_api import sync_playwright
import os
import json

root = Path(__file__).resolve().parents[1]
url = os.environ.get('SHIFTVERSE_TEST_URL')
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.environ.get('CHROMIUM') or ('/usr/bin/chromium' if Path('/usr/bin/chromium').exists() else None), args=['--no-sandbox'])
    errors=[]
    def new_page():
        page=browser.new_page(viewport={'width':1280,'height':900}, accept_downloads=True)
        page.on('pageerror',lambda error:errors.append(str(error)))
        page.clock.install()
        return page
    page=new_page()
    html=(root/'dist/index.html').read_text()
    def load(saved=None):
        if url:
            page.goto(url)
        else:
            data=json.dumps(saved)
            adapter=f"<script>Object.defineProperty(window,'localStorage',{{configurable:true,value:{{value:{data},getItem(){{return this.value}},setItem(k,v){{this.value=v}}}}}})</script>"
            page.set_content(html.replace('<head>','<head>'+adapter,1))
    def await_backup_status(fragment):
        page.wait_for_function('(expected) => document.querySelector("#backupStatus").textContent.includes(expected)',arg=fragment,timeout=8000)
    def reload():
        global page
        if url: page.reload()
        else:
            saved=page.evaluate("localStorage.getItem('shiftverse-v1')")
            page.close();page=new_page();load(saved)
    load()
    assert page.locator('#pauseBtn').is_disabled()
    assert page.locator('#hintBtn').is_disabled()
    assert page.locator('#campaignBest').inner_text().startswith('Complete all ten rooms')
    assert page.locator('#levels button').count()==10
    assert page.locator('#levels button:disabled').count()==9
    page.locator('#startBtn').click()
    # Use virtual browser time for reproducible actual keyboard input.
    def advance(ms): page.clock.run_for(ms)
    def move(ms):
        page.keyboard.down('d');advance(ms);page.keyboard.up('d');advance(180)
    advance(100)
    move(560)
    assert page.locator('#fragments').inner_text().startswith('1 / 2'),page.locator('#fragments').inner_text()
    page.locator('[data-reality="1"]').click();advance(1200)
    assert page.locator('#reality').inner_text()=='INVERSE'
    move(1020)
    assert page.locator('#fragments').inner_text().startswith('2 / 2'),page.locator('#fragments').inner_text()
    page.locator('[data-reality="0"]').click();advance(1200)
    move(1300)
    assert page.locator('#room').inner_text().startswith('02'),page.locator('#room').inner_text()
    assert 'Engineering' in page.locator('#transmission').inner_text()
    page.keyboard.press('Escape');advance(50)
    assert page.locator('#hintBtn').is_disabled()
    assert page.locator('[data-reality="1"]').is_disabled()
    page.locator('#resumeBtn').click();advance(50)
    assert page.locator('#hintBtn').is_enabled()
    saved=page.evaluate("JSON.parse(localStorage.getItem('shiftverse-v1'))")
    assert saved['unlocked']==1 and saved['records']['0']['deaths']==0,saved
    page.locator('#musicBtn').click();page.locator('#contrastBtn').click();page.locator('#motionBtn').click()
    reload();advance(100)
    assert page.locator('#musicBtn').inner_text()=='Music off'
    assert page.locator('#contrastBtn').inner_text()=='Contrast high'
    assert page.locator('#motionBtn').inner_text()=='Motion reduced'
    assert page.locator('#levels button:disabled').count()==8
    assert page.locator('#levels button').first.locator('.record').count()==1
    assert page.locator('#campaignProgressText').inner_text()=='1 / 10 cleared'
    assert page.locator('#campaignProgress').evaluate('(e)=>e.value')==1
    assert page.locator('#levels button').first.get_attribute('data-status')=='cleared'
    assert page.locator('#levels button').nth(1).get_attribute('data-status')=='next'
    assert 'completed' in page.locator('#levels button').first.get_attribute('aria-label')
    # Back up the user's progress, then verify rejecting an invalid restore is non-destructive.
    page.locator('.backup summary').click()
    with page.expect_download() as info:
        page.locator('#exportBtn').click()
    download=info.value
    assert download.suggested_filename=='shiftverse-progress.json'
    raw=Path(download.path()).read_text()
    exported=json.loads(raw)
    assert exported['format']=='shiftverse-save' and exported['schema']==1
    assert exported['data']['unlocked']==1 and exported['data']['music'] is False
    before=page.evaluate("localStorage.getItem('shiftverse-v1')")
    page.locator('#importFile').set_input_files({'name':'broken.json','mimeType':'application/json','buffer':b'{broken'})
    await_backup_status('not valid JSON')
    assert page.evaluate("localStorage.getItem('shiftverse-v1')")==before
    # Valid backup requires explicit confirmation. A cancellation is not a mutation.
    modified=json.loads(raw)
    modified['data']['unlocked']=3
    payload=json.dumps(modified).encode()
    page.once('dialog',lambda dialog: dialog.dismiss())
    page.locator('#importFile').set_input_files({'name':'progress.json','mimeType':'application/json','buffer':payload})
    await_backup_status('Import cancelled')
    assert page.evaluate("localStorage.getItem('shiftverse-v1')")==before
    # Import must also be transactional when browser storage denies writes.
    page.evaluate('''() => {
      window.__originalStorage=window.localStorage;
      Object.defineProperty(window,'localStorage',{configurable:true,value:{
        getItem:(key)=>window.__originalStorage.getItem(key),
        setItem:()=>{throw new Error('Storage denied')}
      }});
    }''')
    page.once('dialog',lambda dialog: dialog.accept())
    page.locator('#importFile').set_input_files({'name':'progress.json','mimeType':'application/json','buffer':payload})
    await_backup_status('storage is unavailable')
    page.evaluate("Object.defineProperty(window,'localStorage',{configurable:true,value:window.__originalStorage})")
    assert page.evaluate("localStorage.getItem('shiftverse-v1')")==before
    page.once('dialog',lambda dialog: dialog.accept())
    page.locator('#importFile').set_input_files({'name':'progress.json','mimeType':'application/json','buffer':payload})
    await_backup_status('imported successfully')
    assert json.loads(page.evaluate("localStorage.getItem('shiftverse-v1')"))['unlocked']==3
    reload();advance(100)
    assert page.locator('#levels button:disabled').count()==6
    # Preview unlocked relay room to verify the complete UI plumbing.
    page.evaluate("localStorage.setItem('shiftverse-v1',JSON.stringify({...JSON.parse(localStorage.getItem('shiftverse-v1')),unlocked:7}))")
    reload();advance(100)
    page.locator('#levels button').nth(5).click();advance(100)
    assert page.locator('#relays').inner_text()=='0 / 2 relays'
    move(500)
    assert page.locator('#fragments').inner_text().startswith('1 / 3')
    page.locator('[data-reality="2"]').click();advance(200)
    assert page.locator('#relays').inner_text()=='1 / 2 relays'
    assert page.locator('[role=progressbar]').get_attribute('aria-valuenow')=='40'
    page.keyboard.press('r');advance(100)
    assert page.locator('#relays').inner_text()=='0 / 2 relays'
    # Phase echo: open a pressure gate using actual keyboard input, then recall.
    page.evaluate("localStorage.setItem('shiftverse-v1',JSON.stringify({...JSON.parse(localStorage.getItem('shiftverse-v1')),unlocked:9}))")
    reload();advance(100)
    page.locator('#levels button').nth(8).click();advance(100)
    assert page.locator('#echoState').inner_text()=='Echo ready'
    move(620)
    page.keyboard.press('e');advance(100)
    assert page.locator('#echoState').inner_text()=='Echo anchored'
    page.locator('[data-reality="1"]').click();advance(1200)
    move(720)
    assert page.locator('#fragments').inner_text().startswith('2 / 3'),page.locator('#fragments').inner_text()
    page.keyboard.press('e');advance(100)
    assert page.locator('#echoState').inner_text()=='Echo ready'
    # Reset is only accessible from the menu; all three paths are transactional.
    page.keyboard.press('Escape');advance(50)
    page.locator('#menuBtn').click();advance(50)
    if not page.locator('.backup').evaluate('(el)=>el.open'):
        page.locator('.backup summary').click()
    assert page.locator('#resetSaveBtn').is_visible()
    assert page.locator('#resetSaveBtn').is_enabled()
    assert page.locator('#importBtn').is_enabled()
    before_reset=page.evaluate("localStorage.getItem('shiftverse-v1')")
    page.once('dialog',lambda dialog: dialog.dismiss())
    page.locator('#resetSaveBtn').click()
    await_backup_status('Reset cancelled')
    assert page.evaluate("localStorage.getItem('shiftverse-v1')")==before_reset
    # A refused browser storage write must preserve both saved and in-memory progress.
    page.evaluate('''() => {
      window.__originalStorage=window.localStorage;
      Object.defineProperty(window,'localStorage',{configurable:true,value:{
        getItem:(key)=>window.__originalStorage.getItem(key),
        setItem:()=>{throw new Error('Storage denied')}
      }});
    }''')
    page.once('dialog',lambda dialog: dialog.accept())
    page.locator('#resetSaveBtn').click()
    await_backup_status('storage is unavailable')
    page.evaluate("Object.defineProperty(window,'localStorage',{configurable:true,value:window.__originalStorage})")
    assert page.evaluate("localStorage.getItem('shiftverse-v1')")==before_reset
    assert page.locator('#levels button:disabled').count()==0
    page.once('dialog',lambda dialog: dialog.accept())
    page.locator('#resetSaveBtn').click()
    await_backup_status('Progress reset')
    assert page.locator('#levels button:disabled').count()==9
    assert page.locator('#campaignBest').inner_text().startswith('Complete all ten rooms')
    reset_save=json.loads(page.evaluate("localStorage.getItem('shiftverse-v1')"))
    assert reset_save['unlocked']==0 and reset_save['records']=={}
    assert page.locator('#campaignProgressText').inner_text()=='0 / 10 cleared'
    assert page.locator('#campaignProgress').evaluate('(e)=>e.value')==0
    assert page.locator('#levels button[data-status=locked]').count()==9
    reload();advance(100)
    assert page.locator('#levels button:disabled').count()==9
    assert not errors,errors
    print('Browser integration passed ('+('real origin' if url else 'simulated storage')+'): room completion, records, settings, direct selection, relay, progress, reset and phase echo.')
    browser.close()
