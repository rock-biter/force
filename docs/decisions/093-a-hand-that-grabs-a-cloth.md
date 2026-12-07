# 093 · A hand that grabs a cloth

*Accepted · December 7, 2026 · The user, for the demo of a cloth over a pile ([chapter 133](../logbook/133-a-cloth-over-a-pile.md)), choosing to add it to the `World`*

**Decision:** we will let a page take hold of a cloth, a rope or a soft body with the ray of its pointer: `await world.grab(origin, direction, { reach, pull })` gives a grip, or nothing if the ray meets no particle of them; `grip.moveTo(point)` says where the hand goes, and `grip.release()` lets go. The engine drags with the pass the old pages of curtains used, `grab.wgsl`.

## Why

Dragging a cloth is the first thing one wants to do with it. The pass exists, but every page that used it did by itself what any page would need: read the positions back from the GPU, pick the particle under the pointer, find its neighbours along the cloth, write where the hand is at every substep. A ray is what three.js's `Raycaster` gives, so the page passes it as it is.

## Not chosen

- **Only "read the positions" and "hold particle i":** more open, but every page would write the picking and the weights again, some 60 lines.
- **The plane the hand moves on, in the engine:** which plane, facing the camera or level, is a choice of the page; the engine takes a point.

## Consequences

- `grab` is async: it reads the positions back, a few milliseconds.
- The hand holds the particles of the same thing within `reach` of the one picked, measured along a cloth or a rope, firmly in the middle and less toward the rim, so a fold under the hand is not taken along. In a soft body the distance is straight, through the air.
- The hand follows its point a share of the way at each step, `pull`, and never faster than a particle may go: the cloth can resist it. The share is for a step, whatever the substeps.
- One grip at a time; `clear` and `init` let go.

## Still open

Several hands at once, for two pointers on a phone. A hand on a rigid body.
