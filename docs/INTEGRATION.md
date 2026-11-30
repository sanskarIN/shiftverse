# ShiftVerse — Beyond Reality: engineering extension package

**Target:** `sanskarIN/shiftverse`, `main` at observed commit
`defcfd1ee6230131920ef61570c55b228271a231`, version 0.6.0.

This is a **local source-code integration package**, not a published release or
an already-merged pull request. It adds independently testable engine QA and
browser playtesting capabilities to the existing ten-room ShiftVerse game. It
does not replace the game engine, existing levels, saves, procedural artwork,
controller handling, or the current `docs/` content.

## Installing without creating GitHub activity

Review the files in the ZIP, then in a terminal that you control:

```bash
# In your existing local checkout, before applying anything:
git status --short
npm install

# From a separate path, run the extension installer:
node /path/to/shiftverse-extension/scripts/install-session.cjs /path/to/shiftverse --dry-run
node /path/to/shiftverse-extension/scripts/install-session.cjs /path/to/shiftverse

# In your ShiftVerse checkout, verify the integrated game:
cd /path/to/shiftverse
npm run check
node scripts/release-audit.cjs --runs 8 --frames 1200 --json release-audit.json
python tests/browser-smoke.py
python tests/hosted-smoke.py
```

The installer reads and writes **local files only**. It creates no GitHub
branch, PR, commit, comments, labels, milestone, tag, deployment or visible
connector activity. It validates the repository shape, checks the browser
integration anchors, refuses divergent destination files, writes via atomic
renames, restores originals on write failure, and safely does nothing when
run again on an already integrated checkout. It never edits the original
`src/engine.ts`, `src/support.ts` or pre-existing game tests.

If the installer refuses because an anchor moved since the inspected commit,
review the existing `src/browser.ts` and adapt the hooks manually. **Do not
force an unsafe replacement**. The extension adds its new TypeScript modules
to `tsconfig.json`, before the original `src/browser.ts`, preserving the
namespace-based build. `npm run check` compiles the complete game and runs
all existing and new unit tests.

## What was implemented

The engineering additions span multiple cooperating subsystems:

| System | Modules | Capability |
| --- | --- | --- |
| Deterministic room replay | `replay.ts`, `replay-analysis.ts`, `replay-lab.ts` | Frame-accurate input traces, input checksums, state checkpoints, import/export, bounded verification |
| Playback / visual traces | `playback.ts`, `ghost.ts`, `replay-timeline.ts` | Detached replay inspector, visual-only ghost, scrubbing, event timeline, recorded route preview |
| Comparison | `replay-comparison.ts`, `heatmap-comparison.ts` | Validated changes in input, motion, route distributions and phase occupancy |
| Campaign recording | `campaign-replay.ts`, `campaign-analysis.ts` | Ten-room or partial-session recording, independent verification and per-room summary |
| Density and coverage | `heatmap.ts`, `coverage.ts` | Occupancy heatmaps, event markers, mechanic action counts, target observations and missing evidence |
| Multi-replay playtesting | `playtest-portfolio.ts`, `playtest-portfolio-ui.ts` | Aggregate up to 40 locally selected replays, identify untested phases/rooms/objectives, export JSON |
| Release QA | `validation.ts`, `connectivity.ts`, `quality.ts`, `qa-matrix.ts`, `replay-corpus.ts` | Static room validation, spatial connectivity diagnostics, per-frame engine invariants, deterministic stress matrix, manually approved golden corpus |
| Player tools | `guide.ts`, `blueprint.ts`, `coach.ts`, `keybind.ts` | Optional textual room description, reality blueprint, mechanics coach, alternate keyboard bindings |
| Trust and diagnostics | `save-diff.ts`, `issue-report.ts`, `performance.ts` | Import-impact warning, locally prepared bug drafts, frame-pacing metrics and export |

Every panel is opt-in. The core gameplay remains available without replay or
QA tools. Recordings never replace save data; imported replay simulations use
fresh Game instances instead of mutating the currently playing game.

## Replay formats and security limits

A replay is a versioned JSON document that records fixed-step control input,
run-length-compresses repeated inputs, validates its schema and size, and
stores initial, periodic and final game-state checksums. A recording is
**deterministic evidence for that version of the physics**, not executable
user-provided code. Only validated inputs are replayed in a newly created
simulation. Checksum matching is **not a cryptographic signature**, ownership
proof, or defense against a determined forger. Do not upload private browser
files to an issue or repository without reviewing them first.

The single-room replay cap is 40 minutes of simulated inputs, with a 1 MB JSON
limit. The browser multi-replay portfolio restricts file count and input
bytes, and yields cooperatively while verifying traces to keep the page
responsive. Campaign replays have a separate format and should not be selected
in the room-replay portfolio. The portfolio distinguishes an objective that
was never observed from an objective that is impossible to reach.

## Golden regression corpus

A maintainer may **manually** curate replay cases and place a reviewed corpus
at `tests/fixtures/replay-corpus.json`. The quality gate will then verify its
expected results. Intentional physics changes may require manually reviewing
and replacing old golden recordings; a test or script must not overwrite
baselines automatically.

When a curated corpus is present, run:

```bash
node scripts/release-audit.cjs --runs 8 --frames 1200 --portfolio --json release-audit.json
```

The optional `--portfolio` flag also computes mechanics coverage for those
reviewed traces. Without a corpus, the flag fails explicitly rather than
inventing evidence. Running the audit without `--portfolio` still verifies the
corpus if present, but avoids the additional portfolio simulation pass.

## Release verification still required

The standalone extension build uses a small TypeScript engine contract, Node
unit tests, a synthetic browser fixture and Chromium UI smoke testing. These
checks are valuable but **not equivalent to a full repository build**. A
maintainer needs to run the integrated `npm run check`, CI on the actual repo,
Chrome/Firefox/WebKit smoke tests, mobile and keyboard/controller sessions,
contrast and reduced-motion checks, and all ten rooms on the hosted build.

Pay particular attention to touch controls at narrow widths, 200% zoom,
progress export and import, scene descriptions in a screen reader, long replay
memory use, browser focus and pausing. Test the actual itch.io iframe and
GitHub Pages versions before declaring a jam-ready release. Keep the existing
credits and the jam submission's AI assistance disclosure accurate.

## Manual GitHub action (not performed here)

Repository: https://github.com/sanskarIN/shiftverse

1. Inspect the local diff and confirm it does not include secrets, unintended
   generated files, or destructive changes.
2. Create a local branch, e.g. `feature/playtest-replays-qa`.
3. Run tests and manually commit/push your reviewed work with your own Git
   identity and truthful authorship metadata.
4. Open **https://github.com/sanskarIN/shiftverse/compare** and create a PR
   from that branch. No PR number exists for these unpublished changes.
5. Review CI results and the game's hosted behavior before merging or
   publishing any jam submission.

Suggested PR title:

> Add deterministic playtest replays, coverage diagnostics and release QA

Suggested summary:

> Implement opt-in replay capture and verification, session and campaign
> analysis, per-reality occupancy maps, replay comparisons, mechanics
> coverage, local bug-report drafts and multi-replay playtest portfolio tools.
> Add stronger geometry, invariants and deterministic QA checks, and retain
> existing save behavior. Includes unit and browser smoke tests. Requires
> full-checkout validation and manual playtesting before release.

## Second-session custom puzzle workshop and QA additions (November 30, 2026)

The extended package also adds a **local puzzle authoring workshop**, entirely
separate from the official ten-room game. It provides a draft-room editor with
atomic undo/redo, object inspection, per-reality canvas blueprints, grid
painting, linked relay/gate validation and independent sandbox playtesting.
Selecting a custom room does not replace `SV.rooms`, overwrite an official
save, or silently publish user-authored content.

### Authored room workflow

1. Open **Puzzle Workshop** from the main menu. Author a room from a blank
   document or one of twelve starter templates. Review its geometry and
   hazards before trying the level.
2. Adjust geometry, gates, plates, machine motion and reality-specific walls.
   Save named snapshots locally; use preview-before-apply for changes from
   repair suggestions, stencils or a separate revision.
3. Run the room in the **detached sandbox**, then stop to review observations.
   A replay that does not demonstrate a win remains an **incomplete** test;
   bounded search exhaustion does not establish that a puzzle is impossible.
4. Capture witnessed inputs into a room regression case; replay them with
   `WorkshopRegressionRunner` to detect differences after changing the room.
   A geometry fingerprint ties cases to the correct revision.
5. Inspect the independent hazard-exposure, machine-timing, reachability,
   gate-dependency and room-variety tools. Each reports bounded geometric or
   sampling evidence, **not** global solvability or guaranteed accessibility.
6. Run the **Observed puzzle pacing review** on a stopped playtest. It reports
   exact objective-event frames, input-idle stretches, blocked-shift clusters
   and gaps between milestones, without asserting that quiet input proves
   confusion. Export the report locally if it is useful for design review.
7. Run the **Observed input and control-usage review**. It detects opposite
   directions, simultaneous cycle/select commands, long one-shot holds and
   controls not witnessed in this attempt. This trace contains semantic
   controls, **not** keyboard scancodes, controller identities, input latency,
   or evidence that a missing mechanic is broken.
8. Optionally compare same-room pacing or input reports by uploading another
   reviewed JSON export. The panels reject mismatched room names and malformed
   files without modifying the active draft or official progress.
9. Prepare a private review board, puzzle pack, written narrative or local QA
   evidence archive. Explicitly review authorship, licensing, release
   conditions, and AI assistance before uploading any file or opening a PR.

### Workshop authoring and diagnostic modules

| Area | Files | Safety / integration behavior |
| --- | --- | --- |
| Draft editor | `workshop-model.ts`, `workshop-edit.ts`, `workshop-canvas.ts`, `workshop-painter.ts`, `workshop-composition.ts` | Validated geometry, undo/redo, atomic preview and controls |
| Room creation | `workshop-templates.ts`, `workshop-generator.ts`, `workshop-pack.ts`, `workshop-revisions.ts` | Starter rooms, deterministic variants, portable schema checks and local revision history |
| Sandbox testing | `workshop-sandbox.ts`, `workshop-campaign.ts`, `workshop-scenarios.ts`, `workshop-regression.ts`, `workshop-time-travel.ts` | Detached Game instances, bounded scripts, independent replay evidence and checkpoints |
| Design diagnostics | `workshop-diagnostics.ts`, `workshop-dependencies.ts`, `workshop-reachability.ts`, `workshop-risk.ts`, `workshop-machine-timing.ts` | Inspectable geometry and route-risk observations; no automatic solvability verdict |
| Playtest measurements | `workshop-observation.ts`, `workshop-analytics.ts`, `workshop-pacing.ts`, `workshop-input-audit.ts`, `workshop-benchmark.ts` | Event-preserving traces, descriptive pacing/control statistics, fixed-step CPU benchmark |
| Review tools | `workshop-feedback.ts`, `workshop-annotations.ts`, `workshop-review-queue.ts`, `workshop-evidence.ts`, `workshop-release.ts` | Local approvals and exportable evidence without remote administration |
| Optional accessibility | `workshop-accessibility.ts`, `workshop-controls.ts`, `workshop-guidance.ts`, `workshop-localization.ts`, `workshop-story.ts` | Human-reviewed text, control alternatives, bilingual catalog structure and narration drafts |
| Visual and level comparisons | `workshop-diff.ts`, `workshop-motifs.ts`, `workshop-tuning.ts`, `workshop-divergence.ts`, `workshop-route-finder.ts` | Change previews and bounded searches on isolated copies of drafts |
| Host integration | `workshop-ui.ts` | Opt-in HTML/Canvas panel; use only while the official game is in the menu |

These additions are source files, not auto-inserted campaign levels. The
installer adds them in TypeScript namespace order and hooks only the optional
workshop UI into the existing menu. The **shipping game must still be tested**
against a real repository checkout after integration.

### Before and after local installation

Use these read-only checks on the unpacked package and your checkout:

```bash
# In the extracted engineering package:
node scripts/verify-package.cjs . --strict

# Review the proposed changes before any local file writes:
node scripts/install-session.cjs /path/to/shiftverse --dry-run
node scripts/install-session.cjs /path/to/shiftverse

# Inspect the integration from the unpacked package directory:
node scripts/diagnose-installation.cjs /path/to/shiftverse

# From your actual ShiftVerse checkout, compile and run the engine tests:
cd /path/to/shiftverse
npm run check
node scripts/release-audit.cjs
node scripts/workshop-release.cjs --help
```

The package verifier checks every file listed in `MANIFEST.json` using
SHA-256 and rejects unexpected symlinks and unsafe paths in strict mode.
It is an **unsigned checksum manifest**, not proof of provenance. The
installation diagnostic checks source presence and expected compiler order,
but a structural PASS does not replace `npm run check`, browser testing, or
human review. Never run these scripts as an administrative user or against a
checkout containing secrets or unreviewed local changes.

### Browser and Node regression checks for this extension

Before installing, the unpacked package can run a self-contained synthetic
TypeScript engine fixture and a headless browser to verify the extension UI:

```bash
node --test --test-concurrency=4 tests/*.test.cjs
python verification/smoke.py
python verification/workshop-regression.py
python verification/workshop-new-regression.py
python verification/workshop-pacing-input-browser.py
```

The browser fixtures do not claim to render or complete the actual official
campaign. They exercise optional panels, JSON import/export, focus and zoom,
malformed input handling, and canonical state isolation. The real game needs
independent desktop/mobile browser tests and real-device playtesting.

### Scope of the contribution count

The second session compares this package's `.ts`, `.cjs` and `.py` source and
test files against the immediately preceding engineering package, not the
GitHub repository's lifetime history. The previous package remains the
baseline. Existing copies of previously created extensions are not counted
again. Documentation, report files and checksum manifests are excluded from
code-line measurement. The QA report states exact additions, deletions and
net differences from this local baseline.

No remote branch, pull request, issue, comment, label, milestone, release,
or GitHub deployment is created by this package. The user retains all
GitHub administrative operations and must preserve truthful code authorship
and the game jam's AI-assistance disclosure.

## Release engineering follow-up — local checkout verification and itch.io archive

The November 30 continuation prioritizes **real integration and release
reproducibility**, not a new line-count target. The previous extension-only
unit and Chromium fixtures do not prove a complete game build. After installing
this reviewed package, run the following in the **actual ShiftVerse checkout**:

```bash
npm run check
node scripts/release-audit.cjs --runs 8 --frames 1200
node scripts/ship-check.cjs . --browsers --json
```

`ship-check.cjs` runs `npm run check`, the deterministic release audit,
Chromium gameplay smoke, navigation/storage checks and a real-build offline
Chromium journey (`tests/offline-build-smoke.py`). It verifies the
self-contained `dist/index.html`, including an inline runtime script, required
Canvas markup, a size bound, offline inline-resource references (images, fonts,
styles, media and script imports) and the absence of external script tags.
The Chromium journey blocks non-HTML requests and exercises the live built
game's start, reality switch, pause, resume and restart controls.

This environment's Chromium policy can block even `localhost` navigation.
`--in-memory` is available on the offline smoke script for independent fixture
regression only: it reports `localOriginVerified: false` and must **not** be
substituted for the release preflight's required local-origin run. Configure
`CHROMIUM` to point to your actual browser when Playwright-managed Chromium
is unavailable. A PASS is
**only a local preflight**; the JSON always records
`shippingApproved: false` because the hosted iframe and manual playthrough
cannot be established by a local command. If browser dependencies are not
available, leave out `--browsers` to run only the core local gates; the result
explicitly marks browser checks `NOT_RUN`.

After all checks and your own game review:

```bash
# Inspect the intended itch.io artifact before writing anything.
node scripts/package-itch.cjs . --dry-run
# Produce exactly one root index.html file in a deterministic ZIP.
node scripts/package-itch.cjs .
```

The output is `dist/shiftverse-itchio.zip`. It has one root entry named
`index.html`, requires no ZIP dependency, and is verified by decompression,
CRC-32, uncompressed-size checking and SHA-256 comparison against the built
HTML. Re-running with unchanged output is idempotent. If a different archive
already exists, packaging refuses to overwrite it unless you explicitly use
`--replace` after inspecting the difference. This command never uploads or
submits anything on itch.io.

The local installer now validates the source package's strict SHA-256 manifest
before any target writes and uses an exclusive `.shiftverse-install.lock` while
applying changes. An unexpected file in the unpacked package or a modified
packaged module causes a fail-closed refusal. Remove unrelated log files from
that extraction rather than regenerating the manifest without inspecting its
contents. If a previous process terminated abruptly and left a lock, verify
that no installer is still running before manually removing that local lock.
The manifest is **unsigned**, so it does not establish author identity or
trusted provenance on its own.

The release artifact remains distinct from the official public repository and
is **not** automatically a Game Off submission. Test all ten levels, input
methods, sound settings, save portability, accessibility and the actual
hosted itch.io embed; then manually review PR, license, credits, AI disclosure
and submission details. The generated ZIP should be reviewed, uploaded and
submitted by the maintainer rather than by a connector or unattended process.

## Additional release safety checkpoint — offline dependencies and archive consistency

The latest package now verifies that the final HTML5 artifact has no external
resource references through ordinary HTML element attributes, CSS `url()` and
`@import`, or literal ES module imports. It also validates ZIP central-directory
metadata against the local archive entry, including sizes, names, checksums,
method, offsets and entry counts. These are structural checks, not proof that
arbitrary JavaScript cannot construct an external URL dynamically.

For release candidates, keep `--browsers` enabled in the local preflight so
the actual generated HTML is opened under an isolated local origin and browser
network requests are inspected. That check deliberately fails if Chromium
refuses navigation; do not replace it with fixture-based success evidence.
Final hosted itch.io and GitHub Pages testing, gamepad/touch evaluation and
a manual full ten-room playthrough are still required.

## Freshness and exact-build checks (continuation E)

Before producing the itch.io archive, run `npm run check` **after your last source
change**. `scripts/ship-check.cjs` and `scripts/package-itch.cjs` now both reject:

- A `dist/index.html` older than `index.html`, `package.json`, `tsconfig.json`,
  `scripts/build.cjs`, or any TypeScript file declared in `tsconfig.files`.
- Missing, symlinked, or unsafe declared TypeScript build inputs.
- A missing or symlinked `dist/game.js`.
- A built HTML page that does not exactly match the source `index.html` with the
  current `dist/game.js` embedded using the repository's build script recipe.
- External loading dependencies through SVG `feImage`, a base URL, or an iframe
  `srcdoc` payload in addition to the other blocked HTML/CSS resource forms.

On a mismatch, rebuild locally instead of bypassing the check:

```bash
npm run check
node scripts/ship-check.cjs . --browsers
node scripts/package-itch.cjs . --dry-run
node scripts/package-itch.cjs .
```

Timestamp freshness and byte-for-byte embedding verify release *consistency*;
they cannot prove that the TypeScript compiler generated the correct game code.
Keep compilation, engine regression tests, real-browser testing, and the hosted
itch.io playthrough as independent required checks. No command publishes the
archive or performs a GitHub action.
