# 123 · Walls That Stay

*December 7, 2026 · 2 min read*

**In short:** A wall that moved sank into the crates, the rigid boxes, it pressed. So we proposed walls that travel with a speed. The user chose the other way: walls never move. They set the limits of a scene, and what moves is a body. The code for moving walls went, and so did the demo of the box that tilts.

## The story

**Where we were.** In [chapter 122](./122-walls-that-bodies-meet.md) a wall that closed in on a pile of crates sank into them, up to 67 cm. The page moved it by putting it a little farther at each step of the simulation, a jump, with no speed said to the engine. The *solver*, the part of the engine that moves bodies apart when they overlap, works in small slices of a step. Of an overlap that is already there when a slice begins, it leaves 99% for later, so that bodies that start inside each other part slowly and are not thrown. The crates found the wall already inside them at every step, and got out of it only a little at a time. A *kinematic* body, one the user moves, is told its speed and pushes with it. So we proposed that a wall should travel the same way, a little in each slice of the step ([decision 085](../decisions/085-a-wall-travels-where-it-is-told.md)).

**The user's answer.** Walls are not for pushing: they keep a simulation inside an area. Something that pushes is a body, and the engine already has a body that moves with a speed. So walls stay where they are made ([decision 086](../decisions/086-walls-stay-where-they-are.md)). Decision 085 stays in the record, marked withdrawn, so that the reason is kept. Walls that move will be built from rigid bodies. A long one may be longer than our bodies can be today, since the engine finds a body by the cell of space its center is in, and misses a very long one far from its middle: so perhaps a group of bodies joined together, when a scene needs it. The ground is a wall too, a level one, and it is the only limit that will change, when it holds hills, a height for each point.

**What went.** The *world* is the object of our package that holds everything and moves it on. A wall's normal and place are given when it is made, `new Wall({ normal, constant })`, and are read only after. The world writes the walls on the GPU once, when it starts: it no longer checks before every step whether they changed. The shader of the bodies no longer has a switch for walls that moved. The demo of the box that tilts rotated its walls, a box of particles turned by two sliders: it served to test walls that turn, and with walls still it shows nothing the demo of the heap of particles does not. Its page, its card on the site and its picture are gone. Two old chapters that linked to it now link to it as it was in the repository.

**Checked.** The four demos of rigid bodies that give the same numbers at every run gave the numbers of before to the last digit. The heap, the particles of many sizes and the wall of bricks, opened in a browser with no window, ran with no error. Building the site to see the card gone, we found it did not build at all: since [chapter 113](./113-one-world.md) the page of a guide, about how pipelines are made, looked for a shader in the folder it had left. One line, and the site builds again.

**And in the demo of gravity toward a point.** The user found the yellow ball under the pointer too slow: it covered a fifth of the way at each step, at 8 m/s at most, in a scene seen from 24 m. Now it covers half, at up to 30 m/s, in that demo alone. It starts with 100 crates and 100 balls, up to 200 of each: with 400, after 10 s of simulation, no body was farther than 3.6 m from the point, and no number had gone wrong. Its picture on the site was taken again.

## What we take away

- A problem can be taken away rather than solved: a wall that never moves never jumps into what it bounds. What moves is left to bodies, which already move with a speed.
- Each kind of thing in the world does one job: walls bound, bodies move.

## Next step

The demo of two points that pull, made into a solar system.
