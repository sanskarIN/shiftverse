# Accessibility and inclusive play

ShiftVerse is a visual puzzle-platformer. These are the accommodations currently implemented and the gaps we still need to address. The game is **not** yet a complete screen-reader-accessible experience; the Canvas rendering contains spatial information that is not represented in a navigable textual scene.

## Available options

- **Keyboard:** all gameplay mechanics have keyboard controls; menus, settings and room buttons are native HTML buttons with visible focus indicators.
- **Touch:** on-screen movement, jump, shift and echo controls appear on touch devices.
- **Standard gamepad:** movement, jump, switching, echo, pause and hints work through recognized standard controllers; keyboard/touch remain fallback inputs.
- **High contrast:** simplified high-contrast backgrounds and clearer controls through the Contrast toggle.
- **Reduced motion:** suppresses decorative flashes, bursts and several animated elements. The initial setting follows the OS preference when no save is present.
- **Audio controls:** independent sound/music settings, with audio optional to solve puzzles.
- **Textual HUD:** room, reality, fragments, relay count, timer and objective status are presented outside the Canvas.
- **Optional clues:** the Show clue button exposes guidance without requiring a manual or external walkthrough.
- **Expanded playfield:** an optional layout expands the stage within the browser page without relying on fullscreen permission.

## Test checklist

1. Use Tab and Shift+Tab to reach each menu control; ensure focus is visible and screen overlays do not leave inaccessible buttons active.
2. Complete the first room with keyboard only, and use controls while the canvas is focused.
3. On a 390px wide mobile viewport, check that movement and shift touch buttons are reachable and the page does not overflow horizontally.
4. Run with `prefers-reduced-motion: reduce`, then toggle reduced motion in settings; check that flashing transitions and particles are suppressed.
5. Enable high contrast and inspect gate, fragment, echo and hazard recognition **without relying on color alone**.
6. Play without sound; all essential puzzle state must be visible.
7. Connect/disconnect a controller while paused and while playing. Held buttons during reconnection must not fire unexpected one-shot actions.
8. Use a browser where the Gamepad API is unavailable or blocked; keyboard and touch should continue working.
9. Check page zoom at 200% for clipped overlays, focus loss and unreachable controls.

## Known gaps and priorities

- No screen-reader navigable spatial map or alternate text-based puzzle mode.
- Gamepad support requires standard mapping; custom remapping is not available yet.
- Some gameplay cues are still predominantly visual; an ongoing effort is to expose phase/objective status in text as well.
- Independent real-device playtesting is required, especially for touch target placement, contrast and input latency.

When reporting accessibility issues, include browser, OS, input method, device size and the exact menu/room. Avoid assumptions based solely on automated accessibility scans.
