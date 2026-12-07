# 088 · Ropes and cloths choose the shaders for sizes

*Accepted · December 7, 2026 · The user, when we built `Rope` and `Cloth` ([chapter 127](../logbook/127-ropes-and-a-cloth-on-the-world.md))*

**Decision:** we will let a world with a rope or a cloth in it run on the shaders written for particles of several sizes, even when all its particles have one size: the engine sees the ropes and cloths when `init` runs and chooses those shaders by itself. Whoever uses the engine says nothing about it. This changes [decision 075](./075-one-radius-unless-sizes-are-asked-for.md) for those worlds; for the others, the user still says which.

## Why

A world has two sets of shaders for the pushes between particles. The ones for one size are lighter: they read no table of what each particle is. The ones for sizes read, for each particle, a row of four numbers, its *properties*: its radius, its name, and the rope or cloth it belongs to, 0 for none. Ropes and cloths need two of those numbers:

- **The name.** A spring joins two particles by their names, but the world sorts its particles into cells at every substep, so a particle's row changes all the time. A *register* says in which row each name is now, and it is written from the names in the properties ([decision 036](./036-names-and-a-register.md)).
- **The body.** Two particles that touch are pushed apart along the line they were on when the substep began, *the side kept*, so that one that went past another is pushed back where it came from ([decision 046](./046-the-side-kept.md)). Between two particles of the same cloth that is wrong: a fold that has crossed another must be free to cross back, as its springs pull it. The shaders for sizes push those two along the line they are on now. Those for one size do not know which cloth a particle is in, and keep the side for every pair.

The pages of ropes and cloths in `heap-lab` already ran on the shaders for sizes, for the same reasons: their `<body>` said `data-sizes="1"`. Decision 075 turned down an engine that chooses by itself because both copies of the shaders would then be compiled on every page, before the scene was known. Since [decision 081](./081-a-world-is-filled-then-started.md) a world compiles at `init`, when it knows what it holds: it compiles only the copy it needs.

## Not chosen

- **An option for the user**, `sizes: true` on the world, needed by every rope and cloth: one more thing to know, and a world that breaks when it is forgotten ([decision 081](./081-a-world-is-filled-then-started.md) hides what needs knowledge of the inside).
- **Shaders for one size that read the body too:** a third set to write and keep in step, for a saving we have not measured.

## Consequences

- A world of loose particles of one size runs on the lighter shaders, as before; the same world with one rope in it runs on the other ones, for all its particles.
- Since a world changes shaders at `init`, the pipelines are made again when the choice changes from one `init` to the next.

## Revisit if

The shaders for sizes cost noticeably more than the others on a large heap with a small cloth in it.
