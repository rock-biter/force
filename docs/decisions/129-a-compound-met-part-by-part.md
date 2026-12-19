# 129 · A particle meets each part of a compound, and a compound on hills chooses its points by the ground

*Accepted · December 19, 2026 · Proposed by Claude after the measures of [chapter 188](../logbook/188-two-shortcuts-weighed.md); the user chose to build these two and to leave the ridges for later, and accepted it as built ([chapter 189](../logbook/189-two-cures-built.md))*

**Decision:** a particle will be pushed out of every part of a compound it touches, one after the other in the same substep; and on a ground with hills a compound will choose its 8 points by how far each is over the ground under it, not by how high it is. This changes two of the choices made on the way in [decision 119](./119-a-body-of-several-parts.md).

## Why

Both choices kept a form that was there, one push a body and points by height, and neither was saving time ([chapter 188](../logbook/188-two-shortcuts-weighed.md)).

- **Part by part.** Pushed out of the part it was deepest in only, a particle in the corner of a cup waited a substep for the other part: 3.2 mm in a part with a cup that does not move, 9.5 with one free to move. Met part by part (`outOfOnePart` in `meeting.wgsl`), 0 and 3.1, and what is left is there with a plain box too. A cup whose sides go through its bottom and through each other: 3.1 to 0, and 10.6 to 2.4.
- **By the ground.** The lowest point of a beam with 15 legs on bumps is a leg in a hollow; the legs on the bumps are higher and were not among the 8, and sank 83 mm. Judged by its height over the plane of the triangle under it (`groundGap` in `bodies-ground.wgsl`), a few reads of a texture, the 8 are those nearest the ground: 0.5 mm, and the beam comes to rest.

Neither timed dearer, in Chrome 160 and Safari 26.3.1 on an M1: 64 cups with 96 000 particles 19 to 21 ms a step where they took 27 to 28, 200 beams of 16 parts 2.6 where they took 7. Why they are faster is not understood.

## Not chosen

- **The ridges of the ground under each box part:** it holds a table astride a ridge, where the ridge goes 18 cm through its top, and costs 8 to 13 ms a step with 3200 parts on a fine ground. Left for a step of its own, to look for a cheaper form.
- **Points by the ground on a mesh:** a mesh chooses the 8 points of a compound by height too, and the same beam sinks 105 mm on it. Not built: what is under a point of a mesh is a walk of its tree, not a read of a texture.
- **More than 8 points:** what the pass that solves the ground reads is 8 wide.

## Consequences

- A particle that touches two parts of a body that moves pushes it twice in a substep, once for each part.
- With a compound of many parts, a particle near it tries each part: as many tests as before, where one loop found the deepest.
- A point over no ground, off the grid of heights, is judged by its height, as before.

## Revisit if

A compound of overlapping round parts lets particles in or throws them out, a phone times it otherwise, or the ridges or a mesh under a compound are taken up.
