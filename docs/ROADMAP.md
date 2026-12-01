# Roadmap to Game Off 2026 submission

**North star:** a small, memorable, reliable browser puzzle-platformer that players can understand without watching a walkthrough. The goal is not to maximize lines of code or the number of levels.

## Implemented in the v1.0.0 campaign

- Ten-room campaign with Prime, Inverse and Chrono reality switching.
- Jump/ground physics, lasers, moving platforms, masked walls, relays, gates and anchored phase echoes.
- Procedural facility graphics, synthesised audio, story transmissions and an ending.
- Keyboard, touch and standard controller inputs; sound/music, contrast, reduced-motion settings.
- Persistent room/campaign records, export/import save backup and automated browser tests.
- Self-contained single-file HTML5 distribution and GitHub Actions packaging/deployment.

## Release priorities

- Freeze the verified campaign mechanics and save schema for v1.0.0. Responsive UI, objective clarity, reset safety and campaign progress are already implemented.
- Verify compilation, deterministic routes, browser regression tests, and the release archive/manifest against the exact source commit.
- Playtest the public Pages and itch.io builds, including the narrow mobile viewport and a complete unguided campaign. Treat automated tests as complementary evidence, not a replacement for human review.
- Address only demonstrated release-blocking defects before submission; defer new features.

## Explicitly deferred until after the jam unless needed for a bug fix

Cloud accounts/save syncing, multiplayer, further Workshop and controller expansion, native mobile packaging, additional campaigns, external SDKs and gameplay telemetry. The existing local Workshop remains experimental. These features introduce more risk than value when the submission window is short.

Check the [release checklist](RELEASING.md) before making any claim that a final public entry is submitted.
