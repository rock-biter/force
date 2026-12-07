# 121 · A World That Fills, Then Starts

*December 7, 2026 · 4 min read*

**In short:** The world of the package is now put together as we decided: things made with `new`, given with `world.add`, bodies that come later announced with `world.prepare`, then `await world.init()`. Sixteen demo pages were written again on it. Of the fourteen we can measure, five give the same numbers as before to the last digit, as often as they did before, and nine give numbers of the same kind.

## The story

**Where we were.** [Chapter 120](./120-a-cloth-like-a-mesh.md) decided how a world is filled and started ([decision 081](../decisions/081-a-world-is-filled-then-started.md)): every thing the world will hold is given before it starts, so that it can keep, in GPU memory, the *room* they need, buffers large enough for all of them. It was too much for one step, so the user split it in three. This one, A, does the start with what we already have: rigid bodies, the solids that do not bend, and *loose particles*, small spheres joined to nothing. B will let particles come and go while the world runs. C will let the world keep some room more, as much as the user chooses, for things nobody announced, with a `tryAdd` that puts one in if it fits.

**What the user writes now.** Before, a world was made with `await World.create({ bodies: 401, … })`, a number saying how many bodies it had room for: 400 crates and the ball under the pointer, in the demo of crates dropped one by one. Particles were handed over as one list of numbers with `world.particles.reset`. Now, with a flat floor, `new Ground()`:

```ts
const world = new World({ device, ground: new Ground(), particles: { radius: 0.1 } })
world.add(new Body({ shape: { box: [1, 1, 1] }, position: [0, 3, 0] }))
world.add(new Particles({ positions }))
const ball = new Body({ shape: { ball: 0.2 }, mass: 1 })
world.prepare(ball) // it will be thrown later: the world keeps room for it
await world.init()  // the room, the buffers, the shaders, then the start
```

Nobody says the room any more: `init` counts it. Nor whether there are particles to compile shaders for: `init` sees them. A scene starts again with `world.clear()`, then the things again and `init` once more: the user chose this, and the names `Body` and `Particles`. The room for bodies only grows, so a restart with no more bodies makes no new buffers; one with more makes them again, larger, and the buffer the bodies are drawn from is then another. While `init` waits for the GPU, `world.add` throws an error, since `init` has already counted what it will put in, and a thing given then would be left out without a word. These smaller choices, ours, are in [decision 083](../decisions/083-starting-again-and-the-room-that-grows.md), which the user accepted.

**Sixteen pages.** Each demo was written again, and two things went to the folder the demos share. The first is a view of the bodies that makes its meshes again when the buffer of the bodies is another. The second runs one restart at a time, since a slider can ask for two close together. The demos of crates dropped one by one, and the wall where balls are shot, now *prepare* their bodies at the start: a crate enters when its turn comes, a ball when it is shot.

**Did anything change?** Fourteen of the demos have a test with no screen: with `?check=180` in the address a page runs 180 *steps*, the small slices of time the simulation moves by, 3 s in all, without drawing. Then it sends to a program of ours where every body is and how fast it goes, and, for the particles, how many there are, how low and high, how far and how fast the farthest and the fastest. We ran the fourteen twice before touching anything. Five gave the same numbers both times: the crates and the balls dropped one by one, the slope, the tower, the box that tilts. The other nine differ from one run to the next, by up to 5 m for a body. Most likely, though we did not look for where, the GPU adds up some pushes in whatever order its threads finish, and with the numbers of a computer the order changes the last digit; in a heap, a last digit can change which way a crate falls. After the rewrite, the five gave the old numbers again to the last digit. The nine gave as many bodies and particles as before, no position that is not a number, and gaps of the same size as between two old runs. The box that tilts, though, later gave in some runs a lowest particle up to 3 cm lower, all its other numbers the same. So we ran the old code again too, ten runs of each in all: the old gave a lower particle 3 times, the new 5, and the lower values are the same ones in both, to the millimetre, such as a height of −1.968 m. With so few runs the two rates cannot be told apart: the box varies by itself, old and new alike.

**As a user would.** A test with no screen does not press buttons. So a second program opened each page in a Chrome with no window, pressed restart twice in a row and, on the wall, fired 30 balls when 24 were prepared. Past the 24th, a shot takes the ball shot longest ago and throws it again, as the page always did. The program read the errors the page wrote and those of the console. None, on sixteen pages. And we checked that it does see errors, on two pages made to fail. That a prepared ball really enters, the test with no screen shows: asked to shoot once, the wall ends with 1 201 bodies in place of 1 200, the last one a ball lying on the ground.

## What we take away

- When the engine counts the room itself, the user no longer writes a number the engine could count, such as 401 bodies.
- To know whether a rewrite changed the physics, first measure what changes when nothing does.
- A result that is different once is not a fault until the old code has been run as many times.

## Open questions

- Particles that come and go while the world runs, and `remove`: step B.
- A margin and `tryAdd`: step C.
- The user wants, later, classes for the shapes of bodies: a box, a sphere, a cone, a capsule, a cylinder.
- Not tried in Safari nor on a phone. The pages were opened in a Chrome with no window, not looked at by us.

## Next step

Step B: particles that enter and leave a world while it runs, and `world.remove`.
