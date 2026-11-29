# Roadmap to Game Off 2026 submission

**North star:** a small, memorable, reliable browser puzzle-platformer that players can understand without watching a walkthrough. The goal is not to maximize lines of code or the number of levels.

## Already implemented in the v0.5.x baseline

- Ten-room campaign with Prime, Inverse and Chrono reality switching.
- Jump/ground physics, lasers, moving platforms, masked walls, relays, gates and anchored phase echoes.
- Procedural facility graphics, synthesised audio, story transmissions and an ending.
- Keyboard, touch and standard controller inputs; sound/music, contrast, reduced-motion settings.
- Persistent room/campaign records, export/import save backup and automated browser tests.
- Self-contained single-file HTML5 distribution and GitHub Actions packaging/deployment.

## Highest-priority improvements

1. **Player clarity and accessibility:** show outstanding objectives by reality, sharpen echo/relay cues, offer a safe progress reset for jam testers, and refine small-screen layout.
2. **Reproducibility:** focused regression tests for save/reset transactions, browser focus and input state, as well as ten-room no-death paths.
3. **Visual polish:** focus on environmental storytelling, clear hazards and character readability at small scale rather than adding unverified external assets.
4. **Release confidence:** test the actual Pages and itch.io origins, cross-browser workflows, and final bundle integrity.
5. **Human evaluation:** playtest confusing rooms with no walkthrough, repair genuine softlocks or ambiguous cues, and tune difficulty before submission.

## Explicitly deferred until after the jam unless needed for a bug fix

Cloud accounts/save syncing, a level editor, multiplayer, extensive controller rebinding, full mobile native packaging, additional ten-room campaigns, external SDKs and gameplay telemetry. These features introduce more risk than value when the submission window is short.

Check the [release checklist](RELEASING.md) before making any claim that a final public entry is submitted.
