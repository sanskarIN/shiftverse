# Changelog

## 1.0.0 — Game Off 2026 Edition (2026-12-01)

- Establish the first stable campaign release: ten rooms, three reality states, relays, moving machinery, and phase echoes.
- Redesign the mission dashboard, settings, pause and victory presentation; improve compact desktop and mobile gameplay layouts and high-contrast controls.
- Show cleared, available and locked rooms, completion progress and quick keyboard guidance; keep advanced utilities grouped away from the main campaign.
- Preserve existing keyboard, touch and standard gamepad controls, local progress and portable save backups. No save-schema or campaign-physics changes are required for this release.
- Include optional scene descriptions, replay tools, diagnostics and an experimental local puzzle Workshop; isolate gameplay shortcuts from text editing and synchronize Workshop initialization.
- Strengthen release checks with deterministic packaging, independent byte-for-byte HTML archive verification, commit-bound SHA-256 manifests and cross-browser regression coverage.
- Keep accurate creator and AI-assistance credits. Public release, human playtesting and jam submission require separate verification.

## 0.6.0 — Player clarity, fresh-start safety and documentation (2026-11-29)

- Add phase-aware remaining-objectives summary so players can identify missing fragments, relays and phase-echo plate work without opening a full spoiler hint.
- Add a confirmed, transactional **Start fresh** reset for playtesting or intentional new campaigns; a storage write failure preserves existing progress.
- Add an expanded playfield mode (button/F key) designed for browser and embedded environments without requiring fullscreen permission.
- Expand accessibility text presentation and focused regression coverage for phase objectives, save reset and responsive playfield toggles.
- Add a maintained `docs/` directory with player, architecture, puzzle design, testing, accessibility, contributor and release guidance.


## 0.5.0 — Controller support, portable progress and facility art (2026-11-29)

- Add standard-mapping gamepad controls with analog deadzone, D-pad movement and edge-triggered jumping, reality switching, phase echo, pause and clue actions.
- Add portable versioned JSON save export/import for transferring progress between itch.io, GitHub Pages and other origins without accounts or servers.
- Validate backup size, schema, unlocked rooms, preferences, personal bests and campaign records before import; never replace existing progress without confirmation.
- Expand procedural artwork: cached facility ribs and bays, reactor geometry, themed structural surfaces, glow pickups, laser feedback, animated exit portal and reality transition lines.
- Respect reduced-motion and high-contrast preferences while retaining deterministic gameplay and the ten-room campaign.
- Extend automation to 43 unit/regression tests, physical-controller simulation in Chromium, browser backup download/import/rejection flows and optional frame profiling.
- Keep human project direction and AI-assisted implementation credits accurate, without introducing AI-specific GitHub labels.

## 0.4.0

- Added room-specific narrative transmissions, a campaign completion record and an ending breakdown.
- Fixed menu control states, restart notices and stale visual effects.
- Clarified creator and AI-assistance credits without claiming unverified human work.
- Added campaign validation and browser regression coverage.

## 0.3.0 — Phase echoes

- Two new campaign rooms with cross-reality stationary echoes and pressure gates.
- Grounded-only echo anchors, safe recall, reset handling, keyboard and touch support.
- Optional solution clues, cross-browser CI, real-origin persistence checks and itch.io artifact packaging.
- Animated technician sprite, improved small-screen menu layout, reduced redundant HUD updates, manual restart fault accounting.
- Thirty automated tests, including a continuous zero-death campaign, 40,000 randomized simulation steps and browser echo interaction.
- Hosted-origin storage and real-device playtesting remain pending. AI assistance remains documented.

## 0.2.0 — Campaign expansion

- Eight campaign rooms, including three new puzzles with reality-matched relays, linked gates and a horizontal shuttle.
- Persistent personal records, active room timer, objective meter, direct reality controls and individual sound/music controls.
- Original procedural ambient soundtrack, cached facility backgrounds, particle feedback, high contrast and reduced-motion settings.
- Validated save schema, invalid simulation input guard, all-room solution tests, seeded stress test and browser integration checks.
- Browser build is still standalone and dependency-free at runtime. Public hosting, real-origin storage, cross-browser and human playtesting remain release gates.
- AI assistance disclosure retained in README and the game interface.

## 0.1.0 — First playable preview

- Five rooms, three realities, core physics, touch controls, menus and progress saving.
