# Testing and verification

## Local test commands

```sh
npm install --no-audit --no-fund
npm run check
python -m pip install playwright
python -m playwright install chromium
python tests/browser-smoke.py
python tests/hosted-smoke.py
```

`npm run check` compiles TypeScript with strict checks and executes `node --test tests/*.test.cjs`. The browser scripts default to local HTML/simulated storage. For actual browser-origin persistence, serve `dist/` on `http://127.0.0.1:8765/` and run:

```sh
python -m http.server 8765 --bind 127.0.0.1 --directory dist
# In another terminal:
SHIFTVERSE_TEST_URL=http://127.0.0.1:8765/ python tests/hosted-smoke.py
```

In PowerShell, assign `$env:SHIFTVERSE_TEST_URL = 'http://127.0.0.1:8765/'` before invoking the script. Playwright executables may need the `CHROMIUM` environment variable. For Firefox/WebKit smoke tests, install the corresponding Playwright browser and set `BROWSER=firefox` or `BROWSER=webkit`.

## What tests cover

| Layer | Script | Main contracts |
| --- | --- | --- |
| Physics and puzzles | `tests/game.test.cjs` | Gravity, collisions, lasers, 10 deterministic room routes, campaign continuity, phase gates and echo safety |
| Input and backups | `tests/support.test.cjs` | Gamepad deadzones/edge handling/disconnects, save portability and malformed backup rejection |
| Browser UI | `tests/browser-smoke.py` | Desktop/mobile controls, page errors, gamepad mapping and responsive dimensions |
| Browser integration | `tests/hosted-smoke.py` | Room unlock, preferences, storage, import/export, relays, echoes, and reset flows |
| Performance sampling | `tests/performance-profile.py` | Representative headless Chromium frame profile; not a physical-device performance guarantee |

## Manual release gate

| Scenario | Expected result |
| --- | --- |
| New player starts game | Room 1 loads in Prime, no accidental controller/keyboard actions |
| Ten-room full playthrough | No softlock, room transition works, ending and full record appear |
| Reality shift into wall | Refused with a readable cue; player never embeds in a solid |
| Chrono scanner/platform | Clock freezes and resumes consistently |
| Phase echo gate | Echo opens its matching gate; recall cannot trap the player |
| Death/manual restart | Room resets correctly, counters remain accurate, no stale collectibles/echo |
| Pause/browser tab loss | Physics and timer do not advance while paused |
| Keyboard/touch/gamepad | Equivalent actions accessible; controls release on cancellation/disconnect |
| Backup export and restore | No network request; invalid file and canceled confirmation preserve existing save |
| Fresh-start reset | Confirmation required, cancel keeps progress, successful reset is persistent |
| Visual preferences | Reduced motion and contrast work across every reality |
| Expanded playfield | Layout toggles, no clipped controls or horizontal scroll |
| Offline browser package | Archive contains root `index.html`; gameplay needs no CDN |
| GitHub Pages + itch.io | Verify both real URLs after upload, not only CI artifact generation |

## GitHub Actions policy

The `build` job compiles, tests, runs browser checks and packages the HTML5 ZIP. Firefox and WebKit are separate matrix jobs. Deployment occurs from `main` after the build and compatibility jobs succeed; pull request checks do **not** deploy. Always inspect the actual workflow conclusions and public deployed URL before reporting the site as live.

All automated tests passing means a known set of behaviors was verified. It does not establish that every puzzle is enjoyable, balanced, understandable or free of unknown bugs. The final release requires playtesting, browser/device review and the contest submission itself.
