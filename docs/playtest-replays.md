# Playtesting with verified recordings

These tools are optional and are never required to finish the game.

## Capture a bug in one room

1. Open **Playtest tools** and select **Start room recording**. This deliberately
   restarts the current room, so the recording has a known initial state.
2. Reproduce the behavior with keyboard, controller or touch input. The
   recorder captures the resulting fixed-step game input rather than video.
3. Select **Stop recording** to finish early, or continue until the game
   changes rooms. Export the room replay JSON for safe local inspection.
4. **Verify replay file** re-simulates the recording separately from your
   saved game. Verification only succeeds when initial state, checkpoints,
   output state and expected outcome match.
5. Use **Inspect replay frame by frame**, **Preview recorded route**, or
   **Show replay ghost** to understand what happened. A ghost is a visual
   overlay; it does not collide with doors or collect fragments.

A replay belongs to one version of the game. Physics changes can legitimately
invalidate previously recorded checksums. Preserve the old version when
investigating a regression instead of weakening verification.

## Identify untested interactions

**Inspect mechanics coverage** reports observed movement, phase switches,
Chrono freezing, plate activation, relays, fragment pickups, restarts and
related mechanics. Missing observations suggest what to test next, not that
anything is broken.

**View replay heatmap** shows how long a player occupied different positions
in each reality. **Compare replay heatmaps** contrasts two independently
verified recordings and normalizes them for different lengths. Overlap and
distribution differences measure behavioral change; they do not identify a
perfect route or score someone's skill.

For several recordings, use **Multi-replay playtest coverage**. Select up to
40 local *room replay* files, analyze the collection and export the JSON
summary. It shows which rooms and realities were exercised, observed event
counts and room objectives that were never seen across the selected traces.
It does not treat repeated runs by one person as independent testers.

## Report a defect without automated posting

Use the local bug-report draft to record the room, observed and expected
behavior, reproduction steps and optional verified replay evidence. Export
Markdown or JSON and review it before posting it yourself. The tool never
posts to GitHub, and it does not include your browser account or device ID.

## Quality-gate expectations

`npm run check` and the full repository's browser tests remain the baseline.
The optional release audit adds deterministic fuzzing, room geometry checks,
scenario matrix checks and reviewed golden replay verification. An available
`tests/fixtures/replay-corpus.json` can provide a regression baseline. Review
and approve every case manually; never regenerate baseline fixtures as a
side effect of a passing test.

For AI assistance, attribution and the current build's limitations, retain
and consult the project README and the jam's required disclosure fields.

### Before distribution

The local engineering package's synthetic test contract does not replace
validation against the canonical engine. After installing the extension in
your actual checkout, run `node scripts/ship-check.cjs . --browsers` and
complete a human playthrough of the ten-room campaign. Use
`node scripts/package-itch.cjs . --dry-run` to inspect the browser upload
artifact before packaging. Neither command creates GitHub or itch.io activity.
