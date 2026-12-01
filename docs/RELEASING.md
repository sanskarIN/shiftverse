# Releasing ShiftVerse

This is a checklist for maintainers; it is not evidence that any individual release or competition submission is complete.

## v1.0.0 release scope

The first stable release covers the ten-room campaign. Advanced Workshop tooling remains experimental. Keep the existing save schema and runtime mechanics compatible with v0.6.0. Use tag `v1.0.0` only after verifying the exact main commit, browser checks and package manifest; release creation and jam submission are distinct manual publishing steps.

## Release prerequisites

- [ ] Confirm the planned commit is on `main` and the correct version is displayed in the build.
- [ ] `npm run check` passes (compiler, physics and regression tests).
- [ ] Browser UI checks pass in Chromium, Firefox and WebKit; inspect GitHub Actions, not only local results.
- [ ] Real-origin save and backup round trip pass; cancel/reject paths preserve existing progress.
- [ ] Human tester has completed the campaign without a guided walkthrough; review softlocks and unclear mechanics.
- [ ] Keyboard, touch and controller paths remain usable; test contrast/reduced motion and a narrow mobile viewport.
- [ ] Review the in-game credits and AI-assistance disclosure for factual accuracy.
- [ ] Source licensing and third-party asset rights are documented. Original procedural audio/graphics need no third-party asset credits; newly added external material does.
- [ ] Download the `shiftverse-itch-html5` artifact, extract its inner `shiftverse-itch.zip`, and compare the archive checksum with the separate `shiftverse-release-manifest` artifact from the same successful main run.
- [ ] Confirm the manifest's `source_commit` is the intended main commit and that `index.html` is the only root entry.

## Reproducible release artifacts

The workflow runs the repository's deterministic ZIP builder after the full browser suite. A separate Python verifier compares the ZIP entry byte-for-byte with `dist/index.html`, checks the standard ZIP checksum and writes the release manifest (version, checked-out Git commit, archive size and SHA-256, and HTML size and SHA-256). The manifest is a checksum record, not a signed attestation. Identical input and compression implementation produce identical ZIP bytes; different zlib versions are not assumed to produce identical compressed bytes. The ZIP and manifest are uploaded separately, and the ZIP is moved out of `dist` before Pages deployment.

For a local packaging check after `npm run check`, run `node scripts/package-itch.cjs --json` and `python tests/test_verify_release.py -v`. For a release, use the CI artifact and manifest from the same successful `main` run; do not upload the outer GitHub Actions artifact ZIP to itch.io.

## GitHub Pages

1. In repository Settings → Pages, select **GitHub Actions** as the source.
2. Push/merge the verified commit to `main`.
3. Confirm the `Build, test and deploy` workflow succeeded, including its `deploy` job.
4. Open the public project URL and manually test the start menu, room 1, pause, settings, and progress after reload.
5. Check the actual served version; a green pull request workflow alone is not deployment confirmation.

## itch.io and Game Off

1. Prepare a free, public HTML5 browser game page on the creator's itch.io account.
2. Upload the CI-generated browser ZIP; enable **played in the browser**, and check that the game starts within the embed.
3. Set an appropriate 16:9 viewport, screenshots, controls, short description, accessibility options, source link and MIT license.
4. Use original game screenshots; do not present an illustration or mockup as actual gameplay.
5. Disclose AI assistance **accurately** according to the event's requirements, while separately crediting the human creator's real direction, testing, design and release work.
6. Submit the itch.io project to the **GitHub Game Off 2026** jam and verify the project appears as a submission. Publishing an itch.io page alone is not the same as joining/submitting to the jam.
7. Test the public jam link in a signed-out browser and keep the final package/commit reference for reproducibility.

## Time plan (India Standard Time)

As discussed for this project, the displayed contest submission deadline was **December 2, 2026 at 03:07 IST** and the project's internal target is **December 1 at 21:00 IST**. Verify the live jam page's deadline and rules again before submission; never rely on this static document as the official time source. Reserve time for itch.io processing, testing the public embed, and correcting metadata or browser-permission problems.

## Releasing without misrepresentation

Use a GitHub commit or PR message describing changes and tests. Do not add unnecessary AI-specific labels, but do not remove or obscure accurate AI-assisted development disclosures. Do not announce a version as live until the source commit, public URL and actual browser package have been confirmed.
