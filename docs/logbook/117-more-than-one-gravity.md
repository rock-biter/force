# 117 · More Than One Gravity

*December 7, 2026 · 4 min read*

**In short:** A world of FORCE can now have several gravities at once, whose pulls add up: a vector, the same everywhere, and pulls toward points that can move, reach only so far and fall with the distance. A rigid body can feel gravity more, less or upside down. And a world has no ground unless one gives it one. Eight sources cost about 1% of a step more than one. Not all of it was watched running: the chapter says what.

## The story

**What was there.** Gravity was one strength, down. A pull toward a point existed, for one demo ([chapter 103](./103-gravity-toward-a-point.md)), but as a line of a shader, the program the GPU runs for every particle, rewritten when the page started: one point, that could not move, of one strength at every distance. And a world with that pull had no floor: the engine took it away, without being asked.

**What the user asked.** A vector by default; other kinds of gravity as things to add, more than one at a time; for a point, a distance beyond which it does nothing, and a strength that changes with the distance; a number on each body that scales gravity for it; and a ground that is never there unless one adds it. We first read how six other engines do it ([chapter 116](./116-gravity-and-ground-in-other-engines.md)).

**What it looks like.**

```ts
const sun = new PointGravity({ position: [0, 6, 0], strength: 9.81 })
const world = await World.create({
  // a second pull, of 9.81 m/s² when no strength is given, that fades to nothing 30 m away
  gravity: [sun, new PointGravity({ position: [8, 2, 0], range: 30, falloff: 'linear' })],
  ground: new Ground(),
})
sun.position = [x, y, z] // while it runs
world.bodies.add({ shape: { ball: 0.3 }, gravityScale: -0.2 }) // a balloon
```

`gravity: [0, -9.81, 0]`, one vector, is still the short way, and what a world has when nothing is said ([decision 078](../decisions/078-gravity-as-sources-that-add-up.md)).

**How the pull falls.** Three ways. Not at all: 10 m/s² at 1 m and at 50 m, as before. In a straight line, down to nothing at the range: with a range of 20 m, 10 at the point, 5 at 10 m, 0 at 20 m. Or with the square of the distance, as the pull of a planet: one gives a radius, where the pull is full; at twice the radius it is a quarter. Inside the radius it stays full: without that, the nearer to the point the stronger with no end, and a simulation does not survive it.

**In the shaders.** The sources are a small table that both shaders read, the one of the particles and the one of the rigid bodies, the crates and balls that turn and pile up without bending: eight numbers for each source, eight sources at most. A function adds up the pulls at a point, and is written once, in a file of text that is joined to both shaders. Where a shader had "gravity", it now asks that function, with where the particle or the body is. So "down" is no longer one direction: it is where the sum points, there.

**What it costs.** A step is a row of *passes*, each a shader launched on every particle; two of them ask for gravity, in each of the small steps a step is cut into. On a heap of 50 000 particles, on a Mac, with one source and with eight, two runs each: those two passes went from 0.15 ms to 0.21 together, of a step of 6.4 ms. So eight sources cost about 1% of a step more than one, less than the difference between two runs of the same. We keep eight as the most a world can have; a phone was not measured.

**Asleep.** A body at rest *sleeps*: the engine stops working it out. Two of the engines we read warn that a change of gravity does not wake what sleeps, and leave it to the user. Here the engine knows when a source changed, since it reads them before every step: then it wakes every rigid body. To sleep, a body counts its calm steps; waking is setting that count to zero. Particles have a rest of their own, and are not woken yet.

**A number for one body.** `gravityScale` multiplies gravity for one body: with 1 nothing changes, with 0 it feels none, with 2 twice as much, and below 0 it falls the other way. It can change while the world runs, and that asked for something new. The engine keeps the bodies in a table on the GPU, a row of 24 numbers each. Until now a command to a body wrote its whole row again, which is right for a body the page moves. But a body the simulation moves is where the GPU says, not where the page last put it: writing its row would send it back. So the engine now writes that one number, and leaves the rest. For particles there is no such number yet: particles all of one size have no numbers of their own on the GPU but where they are and how fast.

**The ground.** It was always there, at y = 0. Now a world has none unless it is given one: `ground: new Ground()` is a flat floor at y = 0, and the class is where hills will go ([decision 079](../decisions/079-a-ground-one-adds.md)). The seven demos of rigid bodies each say it in one line.

**A demo.** `examples/gravity-points/`: no ground, no gravity downward, two points that pull 8000 particles and 120 crates and balls. One point goes around the other. With two pulls of the same strength at every distance, the cloud does not gather on a point: in the picture of the page it lies stretched from one to the other. On the line between the two the pulls are equal and opposite, and cancel: we think that is why, and did not check it further.

**Checked.** Pages run in a browser with no window, and send where their particles and bodies are to a program of ours. Four older demos, ropes, a cloth, a tower of crates and a slope with balls, gave the same numbers as before the change, to the last digit; the old demo of the pull toward a point runs on the new table. The new demo: 300 steps with the point going around, and no position that is not a number. Only the pull that does not fall was run on the GPU; the two that fall, and a scale below zero, are checked as numbers in the table, not as motion.

## What we take away

- A gravity is a function of the place: give the shaders one function, and every kind of gravity is a case inside it.
- Adding up eight sources for every particle cost about 1% of a step here, on one Mac and one scene.
- When the engine can know that something changed, it should not leave the waking to the user.
- A body the simulation moves cannot be commanded by writing all of it again: only the number that changed.

## Open questions

- The *levels* of the particles, by which those with many others above push harder, still take "above" for higher in y: right only with a gravity along it.
- Particles at rest are not woken when gravity changes.
- The two pulls that fall with the distance, a scale below zero and the waking were not watched on the GPU. Not tried in Safari or on a phone.
- A ground with hills; a ground that is not at y = 0; walls that rigid bodies meet.

## Sources

- None new: those of chapter 116.

## Next step

The demos of loose particles, a file each, written with the world.
