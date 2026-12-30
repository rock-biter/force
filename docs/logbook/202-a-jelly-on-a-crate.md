# 202 · A Jelly on a Crate

*December 30, 2026 · 4 min read*

**In short:** A part of a soft body can now be held by a rigid one: an antenna on a car, a crate that hangs from a jelly. `pin`, the method that holds a part of it, takes the body as a second argument, and the pull goes both ways. Checking it showed two old faults of all our soft bodies, both cured: hits that lost up to 40% of their push, and crates that jumped at the moment they fell asleep.

## The story

**What was asked.** [Chapter 201](./201-a-foot-in-the-ground.md) planted a mushroom in the ground. Next, the ground moves: `post.pin((x, y, z) => y < -0.3, crate)`. The soft body is bent by a coarse grid of points, the *nodes*, and the function is asked for each, in meters from the middle of the post. Those it chooses now belong to the crate, and go where it goes.

**Following is easy, pulling back is not.** For the first, copy the crate's move to the nodes, as with a child of a three.js `Group`. But a child weighs nothing. A post of 45 kg that sways on a crate must drag it about, and a crate that hangs from a jelly must be kept up by it.

The soft bodies already cut each step of 1/60 of a second in *small steps* of their own, six of them. In each: put the nodes on the crate, let the jelly pull at them, and see how far each was dragged away. That distance, times a mass, is the push the jelly gave the crate there. All the pushes together, divided by the mass of the crate and its nodes, are one move; how far from the center each acts gives one turn. The crate takes both, and the nodes are put back on it.

**How to know it is right.** With no gravity and nothing around, a jelly and a crate can push each other as they like: their *momentum*, mass × speed summed over both, cannot change. We threw a jelly of 45 kg held by a crate of 100: 77.1 kg·m/s at the start, 74.9 after 16 seconds of wobbling, with most of the loss in the first two. With a crate of 5 kg, 76.0. Not perfect, and we do not know where those 2 or 3 parts in a hundred go. Let fall for a second, crate and jelly are where a crate alone is, within a millimeter. A tray of 1 kg under a jelly of 96 stays where it is, within 0.1 mm, and sleeps.

**The first fault: hits that lost their push.** With that check at hand we tried something older, with nothing held: a jelly thrown at a rigid body at rest in empty space. It arrives with 128 kg·m/s, and the two must have as much after the hit.

| the rigid body | after the hit, until today | now |
| --- | --- | --- |
| a box | 122.6 | 128.0 |
| a ball | 89.4 | 128.0 |
| a capsule | 78.0 | 128.0 |

A soft body writes each push it gives in a list that the rigid ones read. But a rigid body read its line only if someone had been *counted* as touching it, and the count was made before the small steps, where most of the pushes happen. When a jelly comes fast, nothing touches at the count: the jelly was slowed, the push for the other was written down, and nobody read it. Nor had anyone seen it: a ball pushed a little less by a jelly looks like a ball pushed by a jelly.

**The second: a jump before sleep.** A body at rest is put to *sleep*: it is not solved until something moves it. A crate on a jelly slept for one step, and woke at 5 to 11 cm/s, about once a second, for as long as we looked. At rest, a crate is always a little into the jelly, since its weight pushes it there. The engine parts the two at every step, and moves each by its share: the lighter one more. Asleep, the crate was taken for a thing that cannot move, so the jelly took the crate's share too, and drew back all the way. The crate had nothing under it: it woke, and fell a millimeter. Now a crate asleep has the share it had awake, and only does not move by it. Nothing changes for the jelly when the crate falls asleep, and the crate goes on sleeping.

**A post that comes back.** Chapter 201 left one open: a post of 60 cm, hit by a ball of 18 kg, stayed bent for good. The engine leaves in place what hardly moves in a step, so that a heap comes to rest. We had guessed that rule, and it was that one: a post comes back slower and slower, and was stopped on the way. It is now off for a body with a part held, which has something to keep it from creeping. How far off its place the post is twelve seconds after the hit:

| stiffness | before | now |
| --- | --- | --- |
| 100 kPa, a firm jelly | 31.8 mm | 2.8 mm, still moving |
| 300 kPa | 2.6 mm | 0.1 mm |
| 1000 kPa | 1.6 mm | 0.0 mm |

**Two that went wrong on the way.** A jelly wrapped around a capsule that held it made it spin faster and faster: the two were one inside the other by intent, and the engine pushed them apart at every step. What a soft body has in its holder at the start, or within a cube of the grid from it, does not meet it now. And with `firmness`, an option that pulls the whole jelly back to its shape at once, a crate of 5 kg under 45 blew up: it was sent past the mark, then back, farther each time. A `firmness` higher than the two can bear is now lowered.

**One we did not cure.** We held a whole cube of 27 kg at the end of a board of 10, and laid the middle of the board on a narrow block. It should tip, and it stays level: what is held weighs as if it were at the center of the board. With only the foot of the cube held, the rest pulls where it is, and the board tips.

## What we take away

- A number that must not change finds faults that no eye sees.
- Sleep must save work, and change nothing for who is awake.
- When two things are held together, first decide what they no longer do to each other.

## Decisions

- [135 · A rigid body can hold a part of a soft one](../decisions/135-a-rigid-body-can-hold-a-soft-one.md), accepted by the user.

## Open questions

- What a body holds cannot be let go while the world runs. Ropes and cloths cannot be held by one.
- What is held weighs at the center of the body, wherever it is held.
- Two crates in the air, joined by a bridge of jelly, lost a tenth of their momentum in the first second, and no more after. As for the 2 or 3 parts in a hundred above, we do not know why.
- Measured in Chrome 160 and in Safari 26.3.1, on a Mac M1. On an iPhone 16 Pro the user opened the live example, once it was online: it works well. Not timed there.

## Next step

For the user to choose. The new live example is in the manual, under [holding it by a rigid body](../manual/api-soft-body.md#holding-it-by-a-rigid-body).
