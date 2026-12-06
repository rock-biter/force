# 070 · A body as who uses the engine says it

*Accepted · December 6, 2026 · The user, on Claude's proposal, after the table of bodies was written and the crates' demos used it ([chapter 106](../logbook/106-a-table-of-bodies.md))*

**Decision:** we will describe a body by its type, its shape in whole sizes as three.js gives them, where it is and how it is turned, and its density or its mass; bodies are added to a table with a fixed room, each is given back to be commanded through, and a command acts before the next steps, not at once.

## Why

Who uses FORCE knows three.js: a box of `[1, 1, 1]` is a cube of 1 m there, and should be here. A buffer on the GPU has a fixed size, so the room is said when the table is made. The body given back by `add` is what three.js does with a mesh. And a command cannot act at once: the bodies are on the GPU, and what is written there is read by the next steps. The three commands, `moveTo`, `place` and `reshape`, are apart because to what is touched they differ: only the first comes with a speed ([decision 069](./069-three-kinds-of-bodies.md)).

## Not chosen

- **Half sizes, as Rapier and our shaders:** one more thing to halve by hand, and to get wrong, for who draws with three.js.
- **A mass always asked for:** a density lets bodies of one stuff and many sizes weigh right with no sum.
- **A builder for each body, as Rapier's `RigidBodyDesc`:** an object of options is what three.js and the rest of our API use.
- **One command that moves or teleports by how far it goes:** a guess the engine would get wrong.

## Consequences

- The table is arithmetic alone, tested with no GPU: 11 tests.
- It halves the sizes and works out the mass: the shaders are as they were.
- A body that is fixed or kinematic has a mass of 0, whatever is asked.
- A kinematic body that stops is written once more, with no speed.
- The scenes of the crates' demos are the same numbers as before, written through the table.

## Still open

Taking a body away. Reading where a dynamic body is. Materials in place of a density. Names for the fields of a turn and a spin, which three.js calls otherwise. How the table meets the particles.

## Revisit if

The world that runs the passes needs the table to know the GPU, or shapes come that sizes and a radius do not say.
