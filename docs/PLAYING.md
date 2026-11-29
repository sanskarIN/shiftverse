# Playing ShiftVerse

**Objective:** escape the fractured research facility by recovering all fragments, activating any required relays and passing through each room's exit portal. Ten rooms build on one another; expect to solve puzzles by switching between three parallel realities.

## Controls

| Action | Keyboard | Standard gamepad | Touch |
| --- | --- | --- | --- |
| Move | A / D or Left / Right | Left stick or D-pad | On-screen left/right buttons |
| Jump | W / Up / Space | A or D-pad Up | Jump button |
| Cycle realities | Shift | RB (next), LB (previous) | Shift button |
| Select reality | 1 / 2 / 3 | Use shoulder buttons | Reality buttons above the game |
| Anchor / recall echo | E (rooms 9–10) | B or X | Echo button when available |
| Pause / resume | Esc or P | Start | Pause / Resume button |
| Restart room | R | On-screen Restart | Restart button |
| Puzzle clue | Show clue | Y or Back | Show clue |
| Expand playfield | F or Expand button | Expand button | Expand button |

Browser or embedding policies can block Gamepad API access; keyboard and touch are always available as alternatives. A connected controller must use the standard mapping. Some controls become available only during active play.

## Three realities

- **Prime (cyan):** normal gravity. The usual floor is traversable; collect cyan fragments here.
- **Inverse (violet):** gravity pulls you upward; you can walk along the ceiling. Collect violet fragments here. Jump pushes away from the ceiling.
- **Chrono (amber):** gravity behaves normally, but laser scanners and moving platforms stop moving. Collect amber fragments here.

A shift is refused if your player would materialize inside a wall in the destination world. Certain walls exist in only one reality: their colored outlines identify the relevant phase. Reality-specific fragments cannot be collected from a different phase.

## Relays, gates and echoes

Rooms 6–8 introduce relays. Touch a relay in its matching reality to permanently open its corresponding gate for the current room attempt; restarting or dying resets the relay. The exit remains sealed until all fragments and relays are collected.

Rooms 9–10 add **phase echoes**. Stand on a pressure plate while grounded and press **E** to leave a stationary copy in the current reality. The copy holds that plate while you shift or move elsewhere. Press E again to recall it, but the game refuses a recall if the gate would close on the player. Echoes are cleared on death or restart.

The objective text beneath the reality controls lists the outstanding phases and plate work. The *Show clue* control is optional and can be hidden again to preserve puzzle discovery.

## Records, progress and replaying

The game stores unlocked rooms, per-room personal bests (fewer faults first, then fastest time), a complete-campaign record, and settings in the browser's local storage. There is **no cloud sync**. The ten-room campaign record requires a full ordered run; replaying a single room does not overwrite the full-run record. Deaths and manual restarts count as faults. The timer counts active simulation time, not paused time.

Use **Transfer your progress** on the main menu to download a versioned `shiftverse-progress.json` file and import it on a different browser or host. Import validates the structure, asks before replacing progress, and preserves the old save if storage fails. The browser on `sanskarin.github.io` cannot automatically access your itch.io storage.

**Start fresh** is for QA or a deliberate personal reset: it asks for confirmation before replacing saved progress and settings. Export a backup first if you want to keep a copy. A reset cannot be undone without importing a backup. It does not send data anywhere.

## Troubleshooting

- **Controls are unresponsive:** click the game playfield, check that it is not paused, and try keyboard controls. On mobile, use the touch buttons.
- **Shift is blocked:** move clear of the wall; changing realities does not bypass collision checks.
- **A gate will not open:** check that the relay is active, or leave an echo on the matching pressure plate.
- **Progress did not transfer:** each origin has independent local storage. Export/import a backup manually.
- **The game is too small in a desktop window:** use Expand playfield or F; this layout option does not require browser fullscreen permission.
- **No sound:** start the game through a button or input action and check the Sound and Music preferences. Browsers may require user interaction to enable audio.
- **Reduced motion:** enable Motion reduced, or set the system's reduced-motion preference before opening the game for the first time.

Do not treat a partial or broken game session as a final release verification. If a puzzle appears impossible, record the room, reality, actions, device/browser and steps to reproduce in an issue.
