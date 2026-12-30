# 134 · A soft body is held by a region

*Accepted · December 30, 2026 · The user asked for a way to hold soft bodies inside the engine, in place of the tricks of a showcase; the form was proposed by Claude ([chapter 201](../logbook/201-a-foot-in-the-ground.md))*

**Decision:** we will hold a soft body given as a `shape` with `pin((x, y, z) => boolean)`, asked once for each node of its lattice, in the coordinates of the shape; and what is held will say where the whole body is, for its `firmness`.

## Why

A showcase wanted mushrooms, buns and rice cakes planted on a track of marbles. With no `pin` ([decision 132](./132-a-soft-body-is-a-material-on-a-lattice.md)) they stood between pegs: ugly, and hit at 6 to 11 m/s nearly every bun came out.

Ropes and cloths are held by the numbers of their particles, which the user laid out. The nodes of a lattice are the engine's: nobody knows their numbers. What the user knows is the shape they gave, so they say where.

## Not chosen

- **A box or a plane,** `pin({ below: 0.05 })`: shorter for a foot, but a branch, a handle or a ring would each want a form of its own. A function is all of them.
- **Asking for each point of the surface,** or cutting the lattice at the region: exact to the millimeter, but a node moves as a whole. The answer would look finer than it is.
- **Counting the held nodes out of `firmness`,** as the shader did: the pull went toward wherever the free part had gone, and a post hit at 5 m/s with a firmness of 0.2 bent 37 cm in place of 9.
- **A tie to a rigid body.** Useful, a jelly on a moving plate, and another thing: it stays open.

## Consequences

- Held means a 1 / mass of 0, as everywhere else. No new pass, no new buffer.
- What is held is as fine as the lattice: a region thinner than a `cell` may have no node, and `pin` throws.
- It cannot be let go or moved once the world runs, as for ropes and cloths.

## Revisit if

Someone needs to move what is held, or to let it go.
