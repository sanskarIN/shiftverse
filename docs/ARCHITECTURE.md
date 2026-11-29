# Architecture and invariants

ShiftVerse is a single-page browser game with an intentionally small dependency surface: TypeScript is compiled into one JavaScript file; the build script embeds it into `dist/index.html`. Canvas 2D draws the scene; Web Audio synthesizes sounds and music. There is no backend or account system.

```text
index.html (menus, HUD, touch and settings)
  └── src/browser.ts (input, render loop, UI, audio, persistence)
        ├── src/engine.ts (deterministic game state, collision, rooms, records)
        └── src/support.ts (standard gamepad edges, portable backups)
                  ↓
          scripts/build.cjs → dist/game.js → dist/index.html
                  ↓
         GitHub Pages / itch.io HTML5 upload
```

## Deterministic simulation

`SV.Game.step(input, dt)` updates gameplay state; it never queries the DOM, browser clock, or random number generator. The game normally runs at `STEP = 1 / 120` seconds. The browser accumulates frame time and calls `step` in fixed increments, capped to handle long interruptions. Game event values are transient (`shift`, `collect`, `death`, `next`, `win`, etc.) and the browser converts them into sounds, particles, notices, progress writes and screen transitions.

The canvas draws at the browser's animation frame rate, independent of the physics rate. Its internal logical dimensions are 960×540. Gameplay is not based on pixel-perfect display scaling; device size changes CSS presentation only. Static backdrop layers are cached by room, reality and contrast preference.

### Core invariants

1. A player is a finite axis-aligned rectangle and stays horizontally within the 960-wide level.
2. Player gravity is negative only in Inverse; the Chrono reality freezes machine time, not player time.
3. A reality shift fails when the destination has an overlapping solid. Shifts are cooldown-limited.
4. A gate is solid unless its relay is active or the correct anchored echo is holding a matching plate.
5. The player cannot recall an echo if doing so would close a gate around their body.
6. Fragments and relays require matching realities. An exit opens only after all mandatory objectives are satisfied.
7. Death and manual restart clear room-local objects but preserve cumulative room time/fault counts.
8. Personal bests compare faults first, then time; a full-run record requires all ten rooms completed sequentially.
9. Parsing or restoring untrusted saves never blindly replaces the trusted save object.
10. Gameplay input cannot be processed while the menu, pause screen or ending is active.

## Room model

`SV.rooms` contains the authored level definitions. Each room may include static solids with optional reality masks, fragments, moving lasers/platforms, hazards, relays, gates and plates. The coordinates are authored in 960×540 logical pixels. `machineRect(machine, t)` supplies deterministic periodic movement. Chrono leaves `clock` unchanged, freezing these objects.

A relay connects to a gate by a room-local string `id`. A pressure plate uses the same gate dependency mechanism, but its gate remains open only while an echo is anchored on the matching plate. Level design must ensure IDs are unique within a room and that all gates reference valid dependencies.

## Browser state boundaries

`src/browser.ts` owns menu state, controller polling, keyboard/touch latches, audio, settings, particles and DOM updates. `src/support.ts` owns browser-independent input edge processing and backup validation. The game engine owns all mechanically relevant progression state.

A `Game` instance is not a durable save: only the unlocked-room count, personal records, campaign best and player preferences persist. Room-local positions and moving machinery phases intentionally reset when a room starts. Browser layout state, such as expanded playfield mode, is session-only.

## Persistence and trust boundary

The regular save uses `localStorage` key `shiftverse-v1`. `parseSave()` normalizes untrusted browser values to a constrained in-memory `Save` shape. Portable backups carry `format: "shiftverse-save"` and `schema: 1`; `decodeSave()` rejects invalid structure, out-of-range progress, invalid records and files over 64 KiB. Import requires confirmation and is transactional: if the underlying storage write fails, the previous in-memory save is restored. There is no telemetry or remote synchronization.

Security-relevant changes should add negative tests for malformed data rather than silently weakening the importer. A new backup schema should be introduced only with an intentional migration plan.

## Build and deployment

`npm run check` runs the compiler and Node test runner. Python Playwright scripts exercise menu controls, actual browser input, save import/export, hosted persistence and browser compatibility. The workflow generates a ZIP with `index.html` at the archive root for itch.io and uploads `dist` to Pages on successful `main` builds. A passing local build alone does not imply the public URL or submission is live.
