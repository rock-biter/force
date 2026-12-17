# 117 · A hull against the rest

*Accepted · December 17, 2026 · The user, on choices Claude made building the pairs a hull still lacked, after the user refused the hull as a box ([chapter 161](../logbook/161-a-hull-against-the-rest.md))*

**Decision:** we will have a ball or a capsule meet a hull at the point of the hull nearest its core, a particle meet it by the planes of its faces, and a hull meet a ground with hills by 8 of its vertices.

## Why

**A ball or a capsule: the nearest point, truly.** A ball and a capsule are a core with a radius ([decision 092](./092-a-capsule-as-three-js-draws-it.md)), so what counts is how far the core is from the hull. That is found on the faces that look at the point: straight under it, or on the rim of the face when that is past a side. So a ball on the ridge of a roof rests a radius over the ridge, 1.2999 m for 1 + 0.3, and not higher, as it would by the planes alone. A capsule's nearest point is found by narrowing a range along its core, as against a box, and one lying along a face gets a contact at each end.

**A particle: the planes alone.** A particle is tried against every body near it, at every substep, so it reads one texel a face and no more: the face it is farthest over is the way out. Near an edge the hull is then sharp where it should be round: a particle of 5 cm near a right corner stands 2 cm off. Of 2000 particles let fall on a cone, none ended inside it.

**A ground with hills: 8 vertices.** A box meets it with its 8 corners, and the code is made for 8. A hull gives it 8 of its vertices, chosen as on a wall, by how low they are. A cone, a cylinder and a cube rest on a level ground of heights at 1.5000, 2.0000 and 1.5000 m, and on a slope of 20 degrees a cube as a hull holds or slides as a box does, to a centimeter.

## Not chosen

- **The planes alone for balls too:** a ball would float off every edge by a part of its radius, which for a ball of 30 cm is centimeters.
- **The true nearest point for particles:** many reads for each particle and each body, for 2 cm.
- **The ridges of the ground against the faces of a hull:** what a box does, with its three pairs of faces; a hull's faces are any. Left out for now.

## Consequences

- A capsule against a hull tried the hull 49 times, narrowing a range along its core: a heap of 120 balls, capsules and hulls took 31 ms a step. Since [chapter 163](../logbook/163-where-the-time-of-a-hull-goes.md) it tries the two ends and the middle of its core, and the core against each edge of the hull: the same nearest point, four times cheaper.
- A hull on a ground rough at its own scale can sink onto a ridge between its vertices.
- A particle of a cloth with a thickness leaves a hull along a face of the hull, not along the cloth's normal as it leaves a box.

## Still open

The cost of capsule against hull, with the rest of what a hull costs. A pyramid dropped 1.5 m on a ground of heights slept 4 mm in it. Not run on a phone.
