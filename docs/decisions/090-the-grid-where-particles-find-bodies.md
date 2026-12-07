# 090 · The grid where particles find bodies

*Accepted · December 7, 2026 · The user, after the balls in the net of ropes lost some contacts ([chapter 129](../logbook/129-a-sack-of-ropes.md))*

**Decision:** we will let a cell of the grid where particles find the rigid bodies hold 16 bodies, not 8. Then the engine will choose the side of a cell itself when the world starts, from the bodies it holds, unless the user says one. Later, a cell will hold a list with no fixed length, as the particles already have.

## Why

A particle finds the bodies it may touch in a second grid of cells, 60 cm a side ([chapter 093](../logbook/093-grains-and-crates.md)). Each body writes itself in every cell its box reaches into, one particle wider, and a particle reads only the cell it is in. A cell had places for 8 bodies: a ninth body was not written, and the particles of that cell went through it. In the net of ropes, twelve balls 1 m wide are packed into a sack. Over 300 steps, 7 particles of the net ended inside a ball, and 65 with twenty balls. With 16 places: none.

A smaller cell holds fewer bodies, but each body then writes itself in many more cells. A side chosen by the engine fits the bodies of each scene: the world knows them all before it starts ([decision 081](./081-a-world-is-filled-then-started.md)).

## Not chosen

- **A smaller cell for every scene:** at 30 cm, a ball 1 m wide writes itself in about 90 cells, not 21. And a body wider than 4.8 m would need more than the 16 cells a side a body may take.
- **More places alone, for good:** some scene would still fill them, and lose contacts with no warning.

## Consequences

- The grid takes 68 bytes a cell, not 36: 1.1 MB for up to 256 bodies, 4.5 MB for 1000.
- A particle reads only the bodies its cell holds: no more work where a cell has 8 or fewer.
- Scenes where more than 8 bodies shared a cell behave differently, as they should have.
- A seventeenth body in a cell is still lost, with no warning, until cells hold lists.

## Still open

How the engine picks the side, and the name of the option that overrides it. Whether lists with no fixed length, built as the particles' book ([decision 033](./033-particles-in-order-by-default.md)), cost too much: two or three passes more in a step, to measure. Both after the next version on npm, the user said.
