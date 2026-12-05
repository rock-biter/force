# 102 · Gravity Toward a Point

*December 5, 2026 · 3 min read*

**In short:** The demos caught up with the engine: balls among the crates, on particles and on a net. And a new one, the first of the list, where gravity pulls toward a point and not down: crates, balls and particles gather into a lump one can push from any side.

## The story

**A ball among particles.** A rigid ball met a particle as the box around it ([chapter 101](./101-a-ball-that-rolls.md)): fine for a first slice, wrong in a heap. Now a particle leaves a ball straight away from its center, and a particle of a cloth along the cloth's normal ([chapter 097](./097-a-cloth-that-holds-a-crate.md)), as far as it takes to be out of the ball. The yellow ball under the pointer meets a rigid ball the same way.

**Six demos.** The user asked for them by name: a pile and a drop of crates and balls of different sizes; crates, balls and particles together; and three nets held by their corners, with crates, with crates and particles, with all three. The two net pages left the lab, with their tethers at a slack of 1.15, the user's number. On the net with all three the user saw something break: noted, not looked at yet.

**Toward a point.** Then a demo of another kind: gravity that pulls toward a point 6 m up, with the choice of which of crates, balls and particles are there and how many of each, and the yellow ball moved on the plane that faces the camera through that point. "Down" was written in more places than expected:

- the particles add gravity to their speed with one vector for all: now each takes its own, toward the point, as strong as before;
- the crates did the same, and guessed their first move from how fast they fell *along y* one substep ago: now along the way things fall where the crate is;
- the floor was a plane at height 0 for the particles and a rule of its own for the crates: both are off;
- the ball of the pointer lived on a level plane: here on one that faces the camera.

Two things followed the change by themselves. The rest rule ([decision 064](../decisions/064-a-particle-that-hardly-moved-stays.md)) measures against how far gravity moves a particle in a substep, whatever its direction. And sleep, friction and rolling never asked which way is down.

**What does not follow.** The *levels*, which make the lower particle of a pair look heavier ([chapter 029](./029-heavy-on-light.md)), start from the floor and count upward along y: with no floor no particle has a level, and the lump of particles is softer than a heap. And with no particles asked for, the page still keeps a thousand, still and far below: the step of the particles cannot run with none.

## What we take away

- "Down" is an assumption, and it was in four places: the pull, the first guess, the floor, the pointer.
- A threshold tied to what gravity does, and not to an axis, survived the change untouched.
- A demo that bends an assumption is a cheap way to find where it lives.

## Open questions

- How the engine should let a scene say what its gravity is: one vector, toward a point, or something else. Here it is a switch of one page.
- Levels with a gravity that is not along y.
- The pull is as strong at any distance; a real one fades with it.
- What breaks on the net with crates, balls and particles.

## Sources

- None new.

## Next step

How gravity should be given to the engine; then the capsule.
