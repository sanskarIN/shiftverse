# Level design and puzzle progression

The design goal is **a readable puzzle before a hard platforming challenge**. Every room should teach or combine a mechanic through recognizable objects, safe recovery and one understandable objective. The difficulty curve should come from reasoning about realities, not from impossible timing or invisible hazards.

## Campaign matrix

| Room | Name | New or combined mechanic | Mandatory objects |
| --- | --- | --- | --- |
| 01 | The Awakening | Prime/Inverse switch | Two phase-matched fragments |
| 02 | The Clockwork | Chrono freezes a laser | Three fragments, one scanner |
| 03 | The Fracture | Broken floor, ceiling traversal | Three fragments, moving platform |
| 04 | The Paradox | Reality-masked walls | Three fragments, one scanner |
| 05 | The Threshold | Mixed wall and timing puzzle | Four fragments, scanner and lift |
| 06 | Signal Relay | Chrono/Inverse relay locks | Three fragments, two relays and gates |
| 07 | Temporal Bridge | Frozen shuttle and relay | Three fragments, a shuttle and gate |
| 08 | Last Seal | Consecutive gates, scanner and hazard | Four fragments, two relays |
| 09 | Echo Chamber | Prime echo holds a pressure plate | Three fragments and an echo gate |
| 10 | Beyond Reality | Inverse echo, Chrono relay, scanner | Four fragments and both gate types |

## Authoring a level

The world is 960×540. All coordinates refer to logical canvas pixels, not scaled CSS coordinates. Typical player size is 26×34. Ground is at `y = 500`; the ceiling ends at `y = 40`. The player begins in Prime. Gravity and collision are calculated at 120 updates/second; a jump only occurs when grounded or within the coyote grace window.

When modifying `SV.rooms`, validate the following:

- The spawn is finite, clear of solids in Prime, and supported or intentionally airborne.
- The exit is reachable in an intended reality after all objectives; do not require a frame-perfect move to finish.
- Every fragment's color and location match a reachable reality. Draw faint outlines for inactive fragments to communicate phase switching.
- Moving laser hazards have a safe reading window; Chrono should give a consistent alternative to reflex timing.
- All gates reference an existing relay or plate, and the relevant control can be activated without overlapping an unopenable barrier.
- A pressure plate is understandable in the default view; anchoring an echo should create visible feedback, and recalling it must not trap the player.
- A dying/restarting player cannot leave a stale echo, relay or machine state that makes progress impossible.
- The text shown before clicking **Show clue** explains the immediate goal without revealing the route; the optional hint can be more explicit.

## Regression approach

There is a deterministic zero-death test route per room in `tests/game.test.cjs`, plus a continuous campaign test. These routes are **proofs of at least one mechanical path**, not proof that a human will understand or enjoy the puzzle. Update the paths when changing geometry, but do not rewrite the expected outcome simply to accommodate a broken level.

Recommended human test: ask a tester unfamiliar with the game to play Rooms 1, 2, 6, 9 and 10. Measure whether they discover the shift key, interpret scanner freezing, recognize relays and understand echo anchoring *without needing a walkthrough*. Note confusing cues and improve them before increasing room count.

## Balancing principles

Give new mechanics a safe introduction; mix only mechanics already taught; reserve the final room for a synthesis. Prefer reducing unclear movement sequences or adding visual cues over giving a larger spoiler. Optimize for fair puzzle readability, fast restarts and stable input across keyboard, controller and touch. More levels are not inherently better than ten well-tested rooms.
