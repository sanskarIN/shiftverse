# ShiftVerse — Beyond Reality

A free, single-player 2D puzzle-platformer for GitHub Game Off 2026 (theme: SHIFT). Escape a fractured research facility by shifting between three parallel realities. Ten rooms progressively combine gravity inversion, frozen machinery, reality-exclusive walls, fragments, and reality-locked relays linked to security gates, and phase echoes that hold pressure plates across realities.

## Play

**v1.0.0 — Game Off Edition.** The stable campaign contains ten rooms, three realities, local progress and optional advanced tools. [Play on GitHub Pages](https://sanskarin.github.io/shiftverse/). The public site may serve the previous version until the release deployment completes.

Open `dist/index.html` from a build, or host it on a static web server. No backend, account, network assets, or runtime dependencies are required. The browser build is self-contained. On touch devices, use the on-screen controls. The **Expand playfield** button or **F** key widens the canvas layout without requiring fullscreen permission. The objective summary lists remaining fragments by reality and outstanding relay/echo work.

| Action | Keyboard |
| --- | --- |
| Move | A/D or left/right arrows |
| Jump | W, up arrow, or Space |
| Cycle reality | Shift |
| Select reality | 1 Prime, 2 Inverse, 3 Chrono |
| Anchor/recall phase echo (rooms 9–10) | E |
| Restart room | R |
| Expand playfield | F or Expand button |
| Pause | Esc or P |

Prime has normal gravity; Inverse reverses gravity and allows ceiling movement; Chrono has normal gravity and freezes machinery. Recover all reality-matched fragments to unlock the exit. Shift is blocked if the destination reality would overlap a solid wall. Local storage saves unlocked rooms, personal records (fewest faults, then shortest time), and settings where available. Optional solution clues (Show clue), direct reality selection buttons, separate music and sound toggles, high contrast, and reduced motion are available.

## Controller and save portability (v0.5.0+)

A standard-mapping gamepad works alongside keyboard and on-screen touch controls. Use the left stick or D-pad to move, A / D-pad up to jump, LB and RB to switch realities backward and forward, B or X to anchor/recall a phase echo, Y/Back to toggle the clue, and Start to pause/resume (or continue from the menu). Controller input uses analog deadzones and edge-triggered actions; unsupported mappings and disconnected devices are safely ignored. Browser/embed permissions can prevent gamepad access; keyboard and touch remain available.

The **Transfer your progress** section exports a small, versioned JSON save to the user's device. A backup can be imported on a different origin or browser, including between GitHub Pages and itch.io, because those sites cannot share local storage. Import verifies the schema, sizes, settings and personal records, then **asks before replacing** current progress. Invalid or rejected imports do not overwrite the saved game. There is no account, cloud synchronization, or gameplay telemetry. A separately confirmed **Start fresh** action resets progress and settings for new runs or jam playtesting; its storage write is transactional, and an exported backup is the only way to restore the old progress.

## Build and test

Requires Node.js 22 and npm. `npm install`, then `npm run check` (strict TypeScript compilation followed by deterministic tests). `npm run build` produces a single-file `dist/index.html`. Serve the `dist` directory or upload its index as an HTML5 game. Optional desktop/mobile Chromium smoke test: install Python Playwright and run `python tests/browser-smoke.py` with a Chromium executable available (`CHROMIUM` environment variable, or Playwright-managed Chromium). `python tests/hosted-smoke.py` checks UI progression, preferences, and records using simulated storage by default. Set `SHIFTVERSE_TEST_URL` to a real served build to verify actual origin storage. CI runs both Chromium scripts, real-origin persistence, Firefox and WebKit desktop smoke tests, and creates an independently verified itch.io ZIP plus a commit-bound checksum manifest. Confirm the final main-branch deployment and playtest the public game before submission.

The launch screen distinguishes cleared, available and locked rooms and shows campaign progress. Optional replay analysis, diagnostics, performance tools and the experimental local Workshop are grouped under **Advanced tools & Workshop**. The stable release designation applies to the campaign; the Workshop remains experimental. Existing save backups and local progress retain their schema.

## Documentation

See the [docs directory](docs/README.md) for the player guide, architecture and room design, accessibility, contributing, testing, roadmap and release checklist.

## Architecture

- `src/engine.ts`: deterministic 120 Hz simulation, collision, moving machinery, level data, progression and save parsing.
- `src/browser.ts`: Canvas 2D rendering, input, menu state, audio, local storage, controller integration and backup UI.
- `src/support.ts`: independent gamepad edge detection, save backup serialization and validation.
- `index.html`: responsive UI and controls.
- `tests/`: mechanics, ten zero-death solution routes, browser smoke coverage.

This build uses TypeScript and native Canvas 2D/Web Audio, rather than Phaser/Vite, because the development environment could not fetch npm dependencies. There is no third-party runtime code. Node's built-in test runner replaces Vitest for this version.

## Campaign (v1.0.0)

| Room | Focus |
| --- | --- |
| 01 Awakening | First reality shift |
| 02 Clockwork | Freeze moving laser scanners |
| 03 Fracture | Traverse a broken floor |
| 04 Paradox | Reality-exclusive walls |
| 05 Threshold | Combine mechanics |
| 06 Signal Relay | Reality-matched relays and linked seals |
| 07 Temporal Bridge | Islands, horizontal shuttle and relay |
| 08 Last Seal | Combined relay and scanner puzzle |
| 09 Echo Chamber | Anchor a stationary echo to open a gate |
| 10 Beyond Reality | Combine ceiling echo, relay, scanner and jump |

Phase echoes are stationary snapshots of the player position and reality. In rooms 9–10, press E while grounded on a matching pressure plate to hold the linked gate open. E recalls the echo; recall is blocked while overlapping a gate that would close. Death or restart clears the echo. Manual restarts count as faults. Relays remain active until a room restart or death. All fragments and relays must be collected/activated to unlock the exit. The best result per room prioritizes fewer deaths before time. The timer measures active simulation time, including failed attempts, but not paused time. Background ambience is synthesized at runtime and may be muted independently. Reduced motion disables bursts and flashes; high contrast reduces background clutter. The fixed internal canvas resolution stays 960×540 and static environmental background layers are cached to limit per-frame drawing work. v0.5.0 enriches the original procedural facility art with background reactor geometry, additional depth and lighting, themed structural surfaces, brighter fragment pickup cues and a more distinctive active portal. Reduced-motion and high-contrast preferences are respected by these additions.

Full campaign records are saved only when all ten rooms are completed in order in one run; individual room replays do not replace a full-campaign record. Room-specific story transmissions and a final room-by-room breakdown give context and feedback.

## Publishing

Enable GitHub Pages with GitHub Actions as the source; the supplied workflow builds, tests and deploys `dist`. On itch.io, create a free HTML game, upload a ZIP containing `index.html` at its root, mark it as playable in the browser, add the public source repository URL and submit to Game Off 2026. Use the ZIP and checksum manifest from the same successful main-branch workflow. The 1.0.0 source version does not by itself confirm publication or jam submission; complete human playtesting and hosted checks first.

## Credits, human contributions and AI assistance

Sanskar (sanskarIN) is the project creator and maintainer, responsible for the original project direction, game selection, development priorities and release decisions. The project is a human-directed, AI-assisted collaboration. No unverified manual coding or asset creation is claimed.

ChatGPT assisted with game design, TypeScript implementation, level data, original procedural graphics and synthesized sound code, documentation, and automated tests. No external image or audio assets, model-generated raster artwork, or third-party music were used in this build. The procedural visuals and sound are generated by AI-assisted code. Human review, feedback and final submission remain necessary. Project direction, selection, prioritization, decisions and other genuine human work are credited without claiming that all implementation is manual. Disclose AI use in the jam submission form.

MIT license (see LICENSE).
