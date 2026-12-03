# 049 · The user of the engine sets the scale

*Accepted · December 3, 2026 · The user, after measuring T-shirt models ([chapter 080](../logbook/080-from-a-model-to-a-cloth.md))*

**Decision:** we will let whoever uses FORCE choose how large its particles are, and so how fine a cloth's net is, with no size fixed by the engine. For a scene of the real world we will use small particles: our first T-shirt keeps its real size, about 70 cm tall, with particles as wide as its triangles, 2.5 cm.

## Why

Our demos use spheres of 20 cm, and a cloth made of them is a net with a spacing of 20 cm. A T-shirt model at real size has triangles of 1.5 to 2.5 cm. Either the particles shrink, or the T-shirt grows about ten times. Since [decision 009](./009-meters-seconds-y-up.md) the engine works in meters and seconds, so a T-shirt as large as a tent would fall, swing and fold like a tent. A radius is already set for each particle ([decision 031](./031-particles-of-different-sizes.md)): the engine does not need a size of its own.

## Not chosen

- **A giant T-shirt, with the particles of our demos:** it keeps today's numbers, but no game puts a 7 m T-shirt on a 1.8 m figure.
- **One size fixed by the engine:** a curtain, a flag and a sock would all need to be the same size, or be scaled before they come in.

## Consequences

- Converting a model means remeshing it to the chosen spacing, or taking the spacing from its even triangles: one sets the other.
- The speed limit follows the radius ([decision 045](./045-a-tighter-limit-from-three-substeps.md)). With spheres of 1.25 cm radius and 3 substeps it is 1.7 m/s, reached after a fall of 15 cm: a T-shirt dropped from higher falls slower than it should. Reaching the 13.5 m/s of today's pages would take 24 substeps.
- The cells of the neighbour search are as wide as the largest particles ([decision 023](./023-cells-as-wide-as-the-reach.md)), and sizes go up to 4 to 1 ([decision 035](./035-sizes-up-to-four-to-one.md)): a T-shirt of 2.5 cm particles cannot share a world with our 20 cm grains.
- Every default tuned on spheres of 20 cm must be checked again at 2.5 cm: the substeps, the speed limit, the softness of the springs, the hand that drags.

## Still open

- How a world with small particles keeps a real speed: more substeps, a limit set in m/s ([decision 018](./018-max-speed-in-meters-per-second.md)), or something else.
- Whether the size is set once for a world, or for each body.

## Revisit if

A whole scene, a character with its clothes and the things around it, needs sizes further apart than 4 to 1.
