# 167 · How Many Neighbours

*December 17, 2026 · 3 min read*

**In short:** On the way to bodies made of several parts, one number of the engine became a choice of who makes the world: how many neighbours a rigid body can have. Measuring it cost little, and showed why a large slab on many small crates does not rest.

## The story

**The next shape.** After the *convex hull*, the shape a film takes around a set of points, comes the body made of several parts: a chair as a seat, a back and four legs. In chat, three ideas, each with a question to the user. Such a body is one body, with one weight, the sum of its parts. It is at its *center of mass*, the point it balances on: a dumbbell of 1 kg and 3 kg, 2 m long, balances 0.5 m from the heavy end. And it can touch another body in several places that push different ways: a ball in a cup made of five boxes rests on the bottom and against two sides, three directions between two bodies.

**Where that does not fit.** A body keeps a list of the bodies near it, its *neighbours*, 20 at most, and for each of them one *set of contacts*: the direction the two push each other along, and up to 8 points where they touch. One set for each neighbour is right for two shapes without dents, which touch in one place. A ball and a cup want three. Besides the 20, a body has 10 more sets, for the walls and the ground: 30 in all.

**Two ways, and the user's third.** Write the same neighbour in several places of the list, so a cup takes three of a ball's 20, and four at most. Or give every place four sets: 80 and the other 10, 90 sets a body where there are 30, three times as many for every body of every scene, cups or no cups. Asked which, the user chose the first, and added: let the length of the list be set when a world is made, with a default and with advice on what to give ([decision 118](../decisions/118-how-many-neighbours-a-body-has.md)). So this step is that number, `new World({ neighbours })`; the bodies of several parts come after.

**What a place costs.** In memory, 72 bytes for each place of each body: 20 places are 1.4 kB a body. In time, almost nothing. A step of a heap of 120 boxes, timed by the GPU itself in Chrome on the Mac, a *step* being a sixtieth of a second of simulated time, takes 4.3 ms with 12 places, 4.4 with 20, 4.6 with 64 and 5.1 with 256; of 1920 boxes, 8.3 ms with 20 and 8.5 with 64.

**What too few cost.** In a heap of 120 cones of 16 sides, with 12 places 59 cones have none free and contacts are left out; with 20, one; with 32, none. Boxes of one size never use more than 15.

**The slab.** One scene was made to break it: 144 small crates on the floor, a slab 6 m wide let down on them, and 100 more crates on the slab. The crates are 0.4 m high and the slab 0.3 m thick, so it should come to rest, lie still, with its center at 0.4 + 0.15 = 0.55 m.

| Places for neighbours | 12 | 20 | 32 | 48 | 64 | 256 |
| --- | --- | --- | --- | --- | --- | --- |
| Where the slab rests | 0.50 m | 0.86 m | 0.94 m | 0.549 m | 0.550 m | 0.550 m |

With 12 it lies 5 cm into the crates under it; with 20 or 32 it floats 30 to 40 cm too high, and never rests. A small crate has room in its list for the slab, so it knows the two touch. The slab touches 244 crates and has room for 20: for most of them it does not know. One of two bodies pushes and the other does not answer. A board 12 m long "did not work as a body" in [chapter 141](./141-eight-cubes-eight-balls.md), and this may be part of why; that board is also wider than the 6.6 m the engine looks around a body for neighbours, which this slab is not.

**The demos.** The user chose to leave the default at 20, and to raise the number only in the demos that need it. So each of the 23 demos with rigid bodies was run without a window and its lists read: in 22 no body uses more than 16 of its 20 places. One fills them: the slope to roll down, where a slab holds 20 balls and crates, and the ball under the pointer makes 21. That demo now asks for 32, and runs in Safari too.

## What we take away

- A limit that is the same for all bodies is felt by the one that is not like the others: the large one among the small.
- Before fearing what a number costs, time it: 256 places cost less than a fifth more than 20.
- "Too large" was two limits, not one: how far a body looks for neighbours, and how many it can keep. The second could be counted, 244 against 20, and now can be set.

## Open questions

- Nothing tells who uses the engine that a body has no place left.
- With 48 and 64 the slab rests right though it still lacks places: which contacts it keeps is by chance.

## Next step

The body made of several parts, on the CPU first: its weight, its center of mass and how hard it is to turn, from its parts.
