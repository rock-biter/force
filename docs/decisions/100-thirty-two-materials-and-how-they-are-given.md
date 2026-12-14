# 100 · Thirty-two materials, and how they are given

*Accepted · December 14, 2026 · The user, on Claude's proposal while building the table of pairs for rigid bodies ([chapter 137](../logbook/137-rubber-wood-and-ice.md)). Settles what [097](./097-a-table-for-pairs-of-materials.md) left open*

**Decision:** a world will have room for 32 materials. A material is an object made with `new Material({ friction, restitution })` and given to a body, a wall or the ground when it is made; the world numbers its materials as it meets them, and a body's row holds that number. What is given no material is made of the world's own, `world.material`, number 0, whose numbers are the `friction` and the `restitution` of the world. `world.pair(a, b, numbers)` gives the numbers of one pair, and `mix`, an option and a setting of the world, the rule for all the others.

## Why

**32,** because the table has a place for every two materials, four numbers each: 32 × 32 × 16 bytes is 16 KiB, the most a uniform can be on the devices that allow least. A scene has a handful of materials: rubber, wood, ice, steel. With 16 the table would be 4 KiB; we did not measure whether that costs less.

**An object, not a name or a number,** as bodies, walls and cloths are objects made with `new` ([decision 081](./081-a-world-is-filled-then-started.md)). The same object given to a hundred crates is one material; its friction changed while the world runs changes all hundred, with one write of the table.

**The world's own material** keeps what was there working: `new World({ friction, restitution })` and `world.set` mean what they meant when there was one number for all, and a scene that names no material behaves as before. And it gives the material of what was given none a name, to say it in a pair.

**The number of a material in the body's row,** the place decision 055 kept for it. The row of decision 055 was to be a material and a kind of body together: the kind turned out to live elsewhere in the row, so the place holds the material alone.

## Not chosen

- **Friction and restitution as options of each body,** as Rapier's colliders and Box2D's shapes have them: with a table of pairs a body must point at a row, so every body with its own number would be a material of its own, and 32 would be gone at once.
- **Materials said by a name,** `material: 'rubber'`, with a list in the world: one more thing to keep in step, and a typo is a silent default.
- **A material changed on a body that is in the world:** not now. It is one number of the row to write; nobody asked.

## Consequences

- The thirty-third material throws when the thing made of it is given to the world.
- A rule that does not answer the same for a with b and b with a is asked once, the lower number first: the table is the same both ways whatever the rule.
- The table is written again, whole, when a material, a pair or the rule changes: 16 KiB.
- A shader reads the table when it writes a set of contacts, once a step, and keeps the pair's two numbers in the set: a change is felt from the next step. On a heap of 4096 crates a step went from 15.0 to 15.5 ms, and we have not found why.
- Materials are for rigid bodies, walls and the ground. Particles still have their one friction, between themselves and against bodies and walls.

## Still open

Particles: the fourth property of a particle is free for the number of a material (decision 055), and the round of pushes would read the same table. What that costs is not measured. Whether how much a ball resists rolling belongs in the table too: a pair has two numbers free.

## Revisit if

A scene needs more than 32 materials, or bodies that each have a friction of their own.
