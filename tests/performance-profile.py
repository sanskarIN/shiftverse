"""Optional local renderer performance profile. Not a flaky CI pass/fail benchmark.

Measures browser frame intervals during actual gameplay (desktop and touch layout)
and reports the distribution. Use a physical device to assess user experience.
"""
from pathlib import Path
from playwright.sync_api import sync_playwright
import os, statistics

root=Path(__file__).resolve().parents[1]
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM') or ('/usr/bin/chromium' if Path('/usr/bin/chromium').exists() else None), args=['--no-sandbox'])
    for width,height in [(1280,850),(390,844)]:
        page=browser.new_page(viewport={'width':width,'height':height},is_mobile=width<500,has_touch=width<500)
        page.set_content((root/'dist/index.html').read_text())
        page.locator('#startBtn').click()
        page.wait_for_timeout(400)
        timings=page.evaluate('''() => new Promise(resolve => {
          const intervals=[];let old=0;
          function measure(now){
            if(old)intervals.push(now-old);
            old=now;
            if(intervals.length<150)requestAnimationFrame(measure);else resolve(intervals);
          }
          requestAnimationFrame(measure);
        })''')
        ms=sorted(timings)
        assert all(x>0 for x in ms)
        print(f'{width}x{height}: median frame interval {statistics.median(ms):.1f} ms, p95 {ms[int(.95*(len(ms)-1))]:.1f} ms, maximum {max(ms):.1f} ms')
        page.close()
    browser.close()
