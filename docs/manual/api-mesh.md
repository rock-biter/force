---
title: Mesh
group: API
order: 9
---

A `Mesh` is a surface of triangles that does not move: a room, a rock, a level, as a modelling
program or a three.js geometry gives it. Where a `Wall` is one flat plane and a
[ground with hills](./api-walls.md#a-ground-with-hills) has one height at each place, a mesh can
have overhangs, holes and caves. Not in a version yet: after 0.21.1.

Particles meet it, and so ropes, cloths and soft bodies, which are made of particles. Rigid bodies
meet it too: balls, capsules, boxes, convex hulls and bodies of several parts
([with some limits](#what-it-does-not-do-yet)). A world has one mesh, beside a level ground, a
ground with hills, walls, or by itself.

[Sand on a mesh](../../examples/mesh/ "demo")

[A bridge over a valley](../../examples/bridge/ "demo")

```ts
import { Ground, Mesh, Particles, World } from 'force-gpu'
import { TorusKnotGeometry } from 'three'

const knot = new TorusKnotGeometry(2.2, 0.55, 120, 12).translate(0, 3, 0)

const world = new World({ device, ground: new Ground(), particles: { radius: 0.1 } })
world.add(
  new Mesh({
    positions: knot.attributes.position.array,
    indices: knot.index?.array,
  }),
)
world.add(new Particles({ positions }))
await world.init()
```

FORCE draws nothing: draw the geometry you made the mesh from, where it is.

## Mesh

```ts
new Mesh(options: MeshOptions)
```

A mesh is prepared once, when it is made, and that takes time: about 0.6 s for 100 000 triangles
on an M1. Make it once and keep it. It is given to a world with `world.add`, before `init`, and
stays where it is: it cannot move, turn or change while the world runs.

### MeshOptions

| Option | Type | Unit | Default | What it is |
| --- | --- | --- | --- | --- |
| `positions` | `ArrayLike<number>` or triples | m | required | The corners, x, y and z each: as the `position` attribute of a three.js geometry holds them. |
| `indices` | `ArrayLike<number>` | | the corners three by three | Three numbers of corners for each triangle, counterclockwise seen from the side things are on, as three.js draws them. |
| `position` | `Vec3` | m | the origin | Where the origin of the corners is in the world. |
| `turn` | `Quat` | | not turned | How the mesh is turned, a quaternion x, y, z, w. |
| `scale` | `number` or `Vec3` | | 1 | What its sizes are multiplied by. |
| `doubleSided` | `boolean` | | `false` | Whether things meet its triangles from both sides. |
| `fold` | `number` | degrees | 5 | How much two triangles must fold at an edge for it to count as an edge. |
| `thickness` | `number` | m | 0 | How far behind its faces things are still put back in front. See [a floor](#a-floor-and-a-sheet). |
| `material` | `Material` | | the world's own | What it is made of. See [Material](./api-material.md). |

From a three.js mesh that stands somewhere in a scene:

```ts
const collider = new Mesh({
  positions: mesh.geometry.attributes.position.array,
  indices: mesh.geometry.index?.array,
  position: mesh.position.toArray(),
  turn: mesh.quaternion.toArray(),
  scale: mesh.scale.toArray(),
})
```

Several geometries become one mesh if you join them first, with three.js's `mergeGeometries`.

### What it gives back

| Field | What it is |
| --- | --- |
| `positions` | The corners as the mesh collides, in the world: those at one place joined into one. |
| `indices` | The triangles, three corners each. Not in the order given: in the order of its tree. |
| `count` | How many triangles it has. Those with no area are left out. |
| `bounds` | The low and the high corner of the box around it. |
| `trianglesIn(low, high)` | The triangles whose own boxes reach into a box, given by its two corners. |

### Throws

`RangeError` if a number is not finite, an index points at no corner, no triangle has an area, or
there are more than 2 097 152 triangles, `MESH_TRIANGLES`, or the thickness is below 0.

## One side

A triangle has a front, the side its corners turn counterclockwise seen from: the side three.js
draws. Things meet the front. A particle that ends a little behind a triangle, by less than its
radius, is put back in front; farther behind, the triangle does nothing to it. For a rigid body
that distance is how far it goes in a step and 2 cm. So a closed shape,
a rock or a room modelled from the inside, keeps things on the right side of it, and a particle
cannot be pushed out through the wrong face.

Two things follow. A shape seen from the wrong side holds nothing: if particles fall through a
mesh, its triangles may turn the other way, and three.js would not draw them either. And a sheet
with things on both sides of it, a table top with no thickness, needs `doubleSided: true`.

## A floor and a sheet

A mesh is a sheet with nothing behind it. A thing that goes a little into a face is put back: a
particle by less than its radius, a point of a rigid body by less than 10 cm, while the body's
center is still in front of the face. A
thing that ends up wholly behind a face is on the other side, and is left alone: so a crate can
stand under a bridge, 5 cm under its deck, and nothing pulls it up through it.

The price is under a very deep heap: of 400 crates piled 45 layers deep on a mesh, 7 were pushed
through it. A floor or a terrain has nothing under it, so say so: with `thickness: 1`, whatever is
within 1 m behind a face is put back in front, and nothing falls through, as nothing falls
through a `Wall`. It is put back through the nearest face it is behind.

A thickness is for a level that is a floor and what stands on it. Whatever is under a part of the
mesh, within the thickness, is pulled up through it: under a table, under a bridge, under the roof
of a cave, between two rooms. A world has one mesh, so a level with such places gets none. It does
nothing on a mesh made with `doubleSided`. It costs nothing at each step: it is worked into the
mesh when the mesh is made. Keep it under the thinnest solid thing of the mesh: with 1 m on a rail
20 cm wide, what is beside the rail is "behind" its far side, and is thrown through it.

## Edges that count

A ball that rolls over a flat floor made of many triangles must not feel the seams between them.
So when a mesh is made, each edge is marked: it counts as an edge only where the surface ends, or
folds outward by more than `fold` degrees, 5 unless you say; with `doubleSided`, inward too. A particle is pushed away from such
an edge as from a rounded corner. On every other edge it is pushed along the face, as if the seam
were not there.

The same edges hold a box and a convex hull where no corner of theirs touches: a crate with a
third of it over the edge of a table, or laid across a rail, rests there. So do the parts of a
compound that are boxes and hulls. And a box that lands on one of its own edges across a rail is
held where the two edges cross.

Checked: 100 particles sliding for 2 s over the seams of 12 800 triangles ended where they did on
a `Wall`, to a tenth of a millimeter, with and without friction.

## What it costs

A rigid body looks for the triangles near it once a step, and not at all while it rests: 2000
balls in a heap took about a tenth longer a step on a mesh of 200 000 triangles than on a wall.
Boxes and hulls try every edge that counts of the mesh under them: 1000 crates on that mesh,
whose triangles are 20 cm wide, took as long as on a wall where it is smooth, and a fifth to a quarter
longer where it is rough, with 75 000 edges that count.

The triangles near a particle are found in a tree of boxes built when the mesh is made, once a
substep: what it touches is kept as planes for the rest of the substep, 64 bytes a particle. A
heap of 100 000 particles of 5 cm took a third longer a step on a terrain of 200 000 triangles
than on a wall, on an M1, and about twice as long where it lies in a thin layer on 500 000.

## What it does not do yet

- A convex hull that lands on one of its own edges across an edge of the mesh sinks a little
  into it before it rights itself. A box does not: it is held where the two edges cross.
- A part of a compound that is a ball or a capsule meets the mesh by the compound's 8 points,
  those nearest the mesh.
- An edge of the mesh right under the seam between two parts of a compound is not felt.
- A kinematic body does not meet a mesh, as it does not meet walls.
- One mesh a world.
- A mesh is no wall for the limits of a world: a particle that goes around it, or through a hole
  in it, falls. Put a `Ground` or walls where things must stop.
- Particles do not bounce off a mesh: for them the restitution of its material is not read yet.
  Its friction is, and rigid bodies bounce off it.
- A particle keeps out of a mesh while it moves less than its radius in a substep, which the
  world's speed limit sees to. One pushed farther behind a face, by a heap or by your own code, is
  lost through it.
