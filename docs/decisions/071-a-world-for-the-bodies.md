# 071 · A world for the bodies

*Accepted · December 6, 2026 · The user, on Claude's proposal, after trying the page made with the package alone ([chapter 107](../logbook/107-a-world-of-bodies.md))*

**Decision:** we will give the rigid bodies a world of their own in the package, `BodyWorld`, that holds the table of the bodies, owns their buffers on the GPU and runs their passes in fixed steps; the old `World` of the particles stays next to it until the particles of the demos come into the package, and then the two become one.

## Why

The engine goes into the package one piece at a time, each with a demo that runs on it and is compared ([chapter 105](../logbook/105-a-hand-that-is-a-body.md)). The rigid bodies were ready first. Changing `World` now would break what is on npm for a shape we would change again when the particles come. The world writes the rows that changed before the steps, since a command acts before the next steps and not at once ([decision 070](./070-a-body-as-who-uses-the-engine-says-it.md)), and it gives its buffer to who draws ([decision 012](./012-rendering-reads-the-buffers.md)).

## Not chosen

- **Rigid bodies inside `World` now:** two kinds of things with no pass in common yet, and an API on npm broken twice.
- **Only the passes in the package, with no class over them:** who installs the package would write the clock and the writing of the rows by hand, as the demos do.
- **A new shader, written clean:** a move and a rewrite at once cannot be compared number by number.

## Consequences

- A scene of rigid bodies is a few lines with the package alone: the page `examples/world/`.
- The crates' demos keep their scenes and call the passes of the package: the same numbers as before on the wall and the tower.
- The package has two worlds, and a name, `BodyWorld`, that will go.
- The passes, `makeBodyPasses`, are exported too, for the pages that run passes of their own between them: a piece of the inside that is public for now.
- The shader came with the names and the switches of the trials.

## Still open

Whether the passes stay public. Gravity as a vector, and a floor that is not at y = 0. The order of `add`, which today decides who holds a contact: a large body under many must be added last. Taking a body away, and reading where a dynamic one is.

## Revisit if

The particles come into the package, or a page needs something of the passes that the world does not give.
