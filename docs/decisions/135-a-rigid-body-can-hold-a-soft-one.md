# 135 · A rigid body can hold a part of a soft one

*Accepted · December 30, 2026 · The user, on Claude's proposal, after [decision 134](./134-a-soft-body-is-held-by-a-region.md) ([chapter 202](../logbook/202-a-jelly-on-a-crate.md))*

**Decision:** we will hold a part of a soft body on a rigid one with `pin((x, y, z) => boolean, body)`; the two are then one stiff thing there, which feels what the rest of the soft body weighs and pulls.

## Why

A cheek on a head, an antenna on a car, a load that hangs from a jelly: the held part must go where a body goes. And a body that carries 45 kg of jelly must move as one that does.

The rigid bodies and the soft ones have solvers of their own, which run one after the other ([decision 132](./132-a-soft-body-is-a-material-on-a-lattice.md)). So the join is made in the small steps of the soft body: the held nodes are put on the body, the material pulls at them, and how far they were pulled, times the mass the solver took them for, is the push the body gets.

## Not chosen

- **Springs between the held nodes and the body:** one more stiffness to choose, and a join that gives.
- **Only one way, the soft body follows and the rigid one feels nothing:** half the work, and enough for a `kinematic` body. But a crate hung from a jelly would fall.
- **The mass of the body spread over the nodes it holds,** and the rest left to the material: the held part would bend, and would not turn as hard or as easily as the body does.
- **`attach`, a new word:** it is the same thing as `pin`, with something else that holds.

## Consequences

- The mass of what is held is added to the body's, at its center: a cube held whole at the end of a board does not tip it.
- What the soft body has in its holder, or within a cell of it, when the world starts does not meet it. The rest does.
- A body that holds cannot leave a world that runs, and what it holds cannot be let go.
- Six passes more, two of them in every small step, only in a world where a body holds something. On a Mac M1 a whole step took 5% more with 64 jellies on trays, 3.34 ms, and 15% with 16 of fine cells, 4.02. One thread for each body that holds, so one that held thousands of nodes would be slow.
- `firmness` is lowered, with no warning, where the two would send each other past the mark: to about 0.3 for a post of 40 kg on a crate of 60.
- The rule that stops what hardly moves is off for a body with a part held, by the world too.
- **For every soft body:** a rigid body that sleeps is now met as light as it is awake, and only not moved. And a push between a soft body and one that nothing had touched yet is no longer lost.

## Still open

- The weight of what is held, where it is held.
- Ropes and cloths held by a body.
- To let go while the world runs.

## Revisit if

Someone holds a soft body by a very large part of it, or wants a join that gives or breaks.
