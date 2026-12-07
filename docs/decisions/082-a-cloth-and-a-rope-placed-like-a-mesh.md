# 082 · A cloth and a rope, placed like a mesh

*Accepted · December 7, 2026 · The user, in place of [decision 080](./080-ropes-and-cloths-as-one-description-with-builders.md), after reading how other engines do it ([chapter 119](../logbook/119-ropes-and-cloths-in-other-engines.md))*

**Decision:** we will have two classes, `Cloth` and `Rope`, made with `new` and added to a world ([decision 081](./081-a-world-is-filled-then-started.md)). A `Cloth` is `columns` × `rows` particles, one diameter apart, laid out like a three.js `PlaneGeometry`: in its own XY plane, the first row on top, each row from left to right. Its `position` is its center, and `turn` (a quaternion, as for rigid bodies) turns it. `links` says how many springs each particle has: 4, to its neighbours along its row and its column; 8, with the diagonals too; 12, with the bend links two places further along as well ([decision 041](./041-bend-by-distance.md)). A `Rope` is a chain of particles one diameter apart, given by how many `particles` or by a `length` in meters, rounded to a whole number of diameters of the world's particles. It is laid along Z at `position`, its center, and turned by `turn`. Or it is given by `from` and `to`: it starts at `from` and runs toward `to`, its length rounded the same way. Position and turn only place the particles when the thing enters the world, at `init` or later for one that was prepared. Both classes have methods that hold particles with an infinite mass (1 / mass of 0), and options with defaults that work in our demos: how much the springs give, how much the bend links give, their damping, the mass of a particle, how far a held cloth may stretch.

## Why

The user wants a cloth handled like a mesh: one says its size, then where it goes and how it is turned. That is how a three.js mesh is placed. And the order of a `PlaneGeometry` makes particle *i* vertex *i* of a `PlaneGeometry(width, height, columns − 1, rows − 1)`, so a renderer can draw the cloth from the buffer with no table between the two. The example of three.js with ammo.js relies on the same match ([chapter 119](../logbook/119-ropes-and-cloths-in-other-engines.md)). A rope from one point to another is what Bullet's `CreateRope` takes. With a default for every option, `new Cloth({ columns: 40, rows: 30 })` is a whole cloth. A net is a cloth turned flat and held by its corners.

## Not chosen

- **Builders that hand back numbers for the user to join** ([decision 080](./080-ropes-and-cloths-as-one-description-with-builders.md)).
- **A rope stretched to end exactly at `to`:** its particles would no longer be one diameter apart, and they would overlap or leave gaps.

## Consequences

- Each spring takes the give and the damping of its own rope or cloth. The list of springs already has room for them, 5 numbers each; today one value is written for all.
- The tethers, which today start from the 4 corners of a net, must start from any held particle of a cloth.
- A rope given in meters, or by two points, can be up to half a diameter longer or shorter than asked.
- A cloth placed by its center: a curtain that hangs from 4 m has its center half its height lower.

## Still open

A cloth made from a 3D model, such as the T-shirt, and a surface made of triangles. Holding or letting go of particles after `init`. A particle tied to a moving body. A rope that twists. The hand that grabs a cloth. The names of the options and the methods, fixed when we build them.

## A correction

*December 7, 2026, [chapter 127](../logbook/127-ropes-and-a-cloth-on-the-world.md).* "With no table between the two", in Why, is wrong. Particle *i* of a cloth is vertex *i* of a `PlaneGeometry` by its name, but the world keeps its particles in the order of the cells they are in, which changes at every substep ([decision 033](./033-particles-in-order-by-default.md)). A renderer finds the row of a name in the world's register ([decision 036](./036-names-and-a-register.md)), `world.particles.registerBuffer`. The decision itself does not change.
