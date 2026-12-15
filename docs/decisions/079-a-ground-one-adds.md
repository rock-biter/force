# 079 · A ground one adds

*Accepted · December 6, 2026 · The user, after reading how other engines do it ([chapter 116](../logbook/116-gravity-and-ground-in-other-engines.md))*

**Decision:** we will give a world no ground unless it is given one: `World.create({ ground: new Ground() })`. A `Ground` made with no numbers is flat and level, at y = 0, and bodies and particles rest on it. A ground with hills will be the same class with numbers of its own.

## Why

A world had a floor always, at y = 0, and lost it by itself when gravity pulled toward a point ([chapter 103](../logbook/103-gravity-toward-a-point.md)): the floor was tied to the gravity, and neither could be said alone. With gravity as sources that add up ([decision 078](./078-gravity-as-sources-that-add-up.md)) the tie has no meaning. In the pages of six engines we read, no new world has a ground, and one adds it as a shape. And nothing in a simulation should be there that the user did not put there ([decision 074](./074-nothing-in-a-simulation-outside-the-engine.md)).

## Not chosen

- **A ground by default, and an option to take it away:** shorter for the common case; but a thing in the world that nobody added.
- **A fixed body as the ground:** it works today for a slab; but a body is found from its center and has room for 20 neighbours ([chapter 107](../logbook/107-a-world-of-bodies.md)), and a ground is under everything.
- **An option `floor: true`:** nothing to grow into when the ground has hills.

## Consequences

- Every demo with a floor says so, in one line.
- A world with no ground and a gravity downward lets everything fall for ever: no error says it.
- For the particles the ground is one of their 6 planes; the walls a scene gives are the others, and only the particles meet those.

## Still open

A ground that is not at y = 0, or not level. A ground with hills: in the engines we read, a grid of heights comes before a mesh of triangles; settled by [decision 104](./104-a-ground-with-hills-as-a-grid-of-heights.md). Walls that rigid bodies meet too. Changing or taking away the ground while the world runs.

## Revisit if

Hills are wanted, or a demo needs to move the ground.
