# 201 · A Foot in the Ground

*December 30, 2026 · 3 min read*

**In short:** A soft body can now be held by a part of it, as a mushroom by its foot: `pin` takes a function that says where. On the way, marbles that fell through the ground taught us that things nobody can move were quarreling over nothing.

## The story

**Where it came from.** A showcase is a track of marbles in six places. In a forest the obstacles are soft mushrooms, in Kyoto rice cakes, in Shanghai buns. A soft body that holds its shape had no `pin`: nothing kept it where it was put. So the page planted sticks around each foot. It looked like a mushroom with crutches, and hit at 6 to 11 m/s nearly every bun came out. The user asked: why not hold them inside the engine?

**Which part?** A rope is held by the number of a particle. But a soft body is bent by a *lattice*, a coarse grid of cubes the engine lays over the shape, and nobody outside knows the numbers of its corners, the *nodes*. What one knows is the shape. So the question is asked the other way: `pin((x, y, z) => y < 0.05)`, once for each node, like a `discard` in a fragment shader. The three numbers are in meters, in the coordinates of the shape as it was given, not of the world.

**Almost done already.** Each node carries 1 / its mass, and 0 means a mass with no end. The shaders had been written to take a 0 as "do not move this", with nobody to use it. All did, and one drew a wrong conclusion from it. `firmness`, from 0 to 1, pulls a body back as a whole, to where it would be if it had only moved and turned, and to know where that is it takes a mean over the nodes, by their mass. A mass with no end cannot go in a mean, so the held nodes were skipped: the pull went after the free part, wherever it had gone. Now what is held counts a hundred times the rest.

A post of 60 cm and 35 kg held by its foot, hit by a ball of 18 kg, how far it bends at most:

| | the mean skips what is held | what is held counts most |
| --- | --- | --- |
| `firmness` 0.2, 5 m/s | 37 cm | 9 cm |
| `firmness` 1, 10 m/s | 39 cm | 3 cm |

What was held moved 0 mm in all 18 hits we tried: 5, 10 and 20 m/s, `firmness` 0, 0.2 and 1, with and without a ground. The ball did not always stop: at 20 m/s it went on past the post every time, and at 10 with no `firmness`; over it as it bent, or through it, we did not look. A bar of 60 cm that hangs from its top grew by 2.2 cm under its own weight, where the formula says 1.8: that one is for a bar much thinner than ours, so near is all we asked.

**The marbles that fell.** In the same showcase, in the first two seconds of a run, marbles went through the ground. Not always, and not in every place. A *contact* is a note that two things are near enough to touch, and the engine pushes apart only what has one. The bodies share one list of them, with room for 16 a body: one can take more, if others take less. Two bodies nearer than 10 cm have a contact, and nobody had asked whether either could move. A fence is dozens of fixed sticks side by side, half in the ground: each had contacts with its neighbours and with the hills, and took places for them. When the list is full, a contact is lost with no word. The ones that needed theirs were the marbles. We never read how full the list was: we take it from the code, and from the marbles that stopped falling once the list was given more room.

A page of our own made it plain: 100 fixed boxes that overlap on a ground with hills, and balls dropped elsewhere. The lowest ball ended at −77 m; on a flat ground none fell. Now two bodies that nothing moves have no contacts with each other, and a fixed one has none with the ground and the walls. With 1000 of them the balls rest where they rest with none.

## What we take away

- Ask in the words of who uses it. They do not know our nodes; they know their mushroom.
- A case written in the code "just in case" is not tested until someone gets there: all the shaders but one were right.
- A list that fills in silence is found far from where it was filled.

## Decisions

- [134 · A soft body is held by a region](../decisions/134-a-soft-body-is-held-by-a-region.md), accepted.

## Open questions

- With no `firmness` the post stayed up to 5 cm off after a hit, ten seconds later. A guess: the rule that keeps still what hardly moves stops it on its way back. Not looked into.
- What is held cannot be moved or let go.
- Measured in Chrome 160 on a Mac M1. Not in Safari.
- A ball at 20 m/s that goes on past the post: over it or through it?
- A full list still says nothing, and we did not read it. Not explained: why the marbles stopped falling after two seconds with the fence still there, and why 400 or 1000 fixed boxes did less harm than 100.

## Next step

A held part that follows a body that moves. And the showcase uses `pin` and the cure for the marbles, once they are in a release.
