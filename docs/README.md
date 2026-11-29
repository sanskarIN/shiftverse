# ShiftVerse documentation

This directory is the maintained documentation for **ShiftVerse — Beyond Reality**, an MIT-licensed browser puzzle-platformer created for GitHub Game Off 2026. It complements the [project overview](../README.md); the TypeScript source and automated tests are authoritative where behavior differs from prose.

| Document | Audience | Purpose |
| --- | --- | --- |
| [Playing the game](PLAYING.md) | Players and judges | Controls, reality rules, puzzles, saves, and practical troubleshooting |
| [Architecture](ARCHITECTURE.md) | Developers | Engine boundaries, deterministic loop, rendering, data flow, invariants |
| [Level design](LEVEL-DESIGN.md) | Designers and testers | Room progression, level specification, balancing, puzzle quality checks |
| [Testing](TESTING.md) | Developers and QA | Local commands, regression strategy, manual test matrix, release gates |
| [Accessibility](ACCESSIBILITY.md) | Players and contributors | Available accommodations, known limitations, test procedure |
| [Contributing](CONTRIBUTING.md) | Contributors | Local setup, change scope, review quality, credit and disclosure |
| [Releasing](RELEASING.md) | Maintainers | CI, Pages, itch.io and Game Off submission checklist |
| [Roadmap](ROADMAP.md) | Maintainers and players | Prioritized remaining work without speculative completion claims |

## Documentation principles

- Use relative repository links so docs remain readable on GitHub and in source archives.
- Describe **implemented** features separately from planned features. Do not imply that passing CI is equivalent to human playtesting.
- Test keyboard, touch and controller paths for changed controls; all platforms should have a way to achieve the same gameplay outcome.
- Keep spoilers in level-specific hints rather than the introductory play guide.
- Attribute human creative direction and verified human contributions accurately alongside AI-assisted work. No invented contribution history or unnecessary AI-specific labels.

## Quick start

```sh
npm install --no-audit --no-fund
npm run check
```

Then open `dist/index.html`, or serve `dist/` using a local web server for origin-dependent save tests. All runtime assets are generated locally, so the shipped HTML does not require third-party scripts, network data, or an account.
