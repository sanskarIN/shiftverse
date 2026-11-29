# Contributing to ShiftVerse

Contributions to code, puzzle design, testing, accessibility, documentation and original assets are welcome. The project is MIT licensed. Its creative direction is human-led and it uses disclosed AI assistance; contributors should describe their **actual** work without claiming authorship of work they did not perform.

## Local development

Use Node.js 22 and npm. Clone the repository and run:

```sh
npm install --no-audit --no-fund
npm run check
```

`npm run build` creates the self-contained `dist/index.html`. Open this file for simple gameplay checks. Serve `dist/` on a local HTTP origin if you are verifying persistence; browsers may restrict storage on `file://` URLs.

## Choose one coherent change

- **Engine change:** modify `src/engine.ts`, add deterministic Node tests and verify all ten existing routes.
- **Controls, interface or graphics:** modify `src/browser.ts` / `index.html`, run desktop and mobile browser smoke tests and check keyboard-only focus.
- **Save or controller changes:** modify `src/support.ts`; include malformed-input and reconnection test cases.
- **Level modification:** follow [level design](LEVEL-DESIGN.md), verify intended puzzle solvability and explain new player-facing rules.
- **Documentation:** update the nearest relevant page and its links rather than copying stale instructions between pages.

Make a focused branch, keep changes reviewable, and run `npm run check` before asking for review. The game intentionally has no third-party runtime dependencies; justify new dependencies carefully, including licenses, bundle size, offline behavior and browser compatibility.

## Testing expectations

See [testing](TESTING.md) for local browser commands and manual scenarios. For a change affecting saving, test import/export, rejection paths, and a real HTTP origin. For rendering changes, test high contrast, reduced motion, narrow mobile viewports and the 960×540 canvas scale. Any gameplay change should retain a zero-death completion route for every existing room. Do not silently remove failing tests.

## Credits and disclosures

Sanskar (sanskarIN) created and maintains the project, setting the direction, priorities and release decisions. The implementation has used ChatGPT assistance for design, code, tests, docs and procedural rendering/sound. Human work—including design, bug reports, playtests and independent contributions—should be attributed to the people who actually performed it. Contributor credits and jam disclosures should be accurate; avoiding unnecessary GitHub labels is not a reason to conceal required disclosure.

Please avoid issue comments or automated marketing posts on behalf of others without permission. Keep pull requests descriptive, with reproduction steps, screenshots if the UI changes, tests run, and any remaining known limitations.
