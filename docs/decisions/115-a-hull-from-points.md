# 115 · A hull from points

*Accepted · December 17, 2026 · The user, on Claude's proposal, shown as the code of who writes a scene, before the first piece of convex hulls was built ([chapter 158](../logbook/158-a-hull-from-points.md))*

**Decision:** we will have a convex hull made with `new Hull(points)`, given to a body as `shape: { hull }`, and have it say how to draw itself, `positions` and `indices`, and where it is among the points given, `center` and `turn`.

## Why

Who uses the engine knows three.js ([decision 081](./081-a-world-is-filled-then-started.md)): a thing is made with `new` and given to the world. A hull is to bodies what a geometry is to meshes, one made, many using it ([decision 114](./114-how-a-hull-is-kept.md)), so it is an object of its own and not numbers inside each body. Its points are taken as a geometry holds them, `geometry.attributes.position.array`, or as triples.

A body is at its center of mass, and its inertia is three numbers only along the axes it is simplest along: the passes that solve a body count on both. So a hull moves its points there, and they are no longer those given. Two things mend that. To draw the hull itself, `positions` and `indices` are ready for a `BufferGeometry`. To draw a finer mesh of one's own, or to put the body where the points were, `center` and `turn` say where the hull's frame is: a body made at `position: hull.center, turn: hull.turn` lies exactly on the points given.

```ts
const stone = new Hull(geometry.attributes.position.array)
world.add(new Body({ shape: { hull: stone }, position: [0, 3, 0] }))
world.add(new Body({ shape: { hull: stone }, position: [1, 5, 0] }))
```

## Not chosen

- **Points in each body,** `shape: { hull: points }`: the hull worked out again for each body, 150 ms for a mesh of 8000 points, and nothing to share.
- **Leaving the points where they were given,** with the center of mass as an offset in each body: every pass that turns a body would carry an offset, and an inertia of six numbers.
- **Taking a three.js geometry,** `new Hull(geometry)`: the engine has no three.js in it ([decision 072](./072-no-three-js-where-we-simulate.md)).

## Consequences

- A mesh of one's own must be moved once, by `center` and `turn`, to lie on its body.
- A shape of more than 32 vertices collides as a smaller one, inside it: a ball of 8000 points keeps 81% of its volume, a cylinder of 64 sides becomes one of 16, 97% of a round one. `positions` shows what is left.
- Built in three pieces: the shape on the CPU, done; the texture and walls; hull against hull and box. Until the second, `shape: { hull }` is not there.

## Still open

`Hull.cylinder` and `Hull.cone`, a scale for each body, `Hull` beside the other shapes as classes. A simplification that loses less volume than keeping the vertices farthest apart.
