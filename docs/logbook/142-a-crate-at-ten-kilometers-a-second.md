# 142 · A Crate at Ten Kilometers a Second

*December 14, 2026 · 3 min read*

**In short:** A crate that came into a world already running could fly off at its first step, in the air, touching nothing. A list on the GPU was laid out by how many bodies there are, so it moved when one more came in. Now it stays in a fixed place, and no crate leaves; how the wrong list became a push, we did not trace. And the next version is named: 0.2.2.

## The story

**Where we were.** [Chapter 141](./141-eight-cubes-eight-balls.md) gave a little bounce to the demos, and in one of them, where 60 crates fall one by one onto the same place, a crate left at 1800 m/s, and two seconds later it was 8 km up, at more than 10 km/s. With no bounce it took longer, 25 seconds, but one flew off too. The code of chapter 135, from before there was any bounce, did the same.

**Which crate, and when.** We ran the page in a browser with no window, as our checks do, and read every body at every step, until one went faster than a fall can make it. It was never a crate of the heap. It was the one that had just come in, 6 m up, at its first step in the world: 17 m/s sideways in one case, 45 in the other, with nothing within a meter of it: the first push, which the steps after made larger. Every crate before it had started as it should: let go at 1 m/s down, 1.16 after a step of gravity. We let the page drop 80 crates in place of its 60, to see past the last. With a bounce of 0.2 it was the 31st crate; with none, the 60th; with 0.5, none of 80. So not a number of crates, and not the bounce: something in the state of the heap.

**A list that moved.** Each rigid body keeps a short list of the bodies near it, 20 places, in one buffer on the GPU: body 0 in the first 20 numbers, its *row*, body 1 in the next 20, and so on. The same buffer holds a second list for each body, the contacts it is part of, written again at every step. That second half began right after the first: at 20 × the number of bodies in the world. With 30 bodies it began at the row of body 30, which was not in the world yet. When the 31st crate came in, the row where it looks for its neighbours held what was left there a step before: the second list of body 0, numbers of contacts, which the crate read as numbers of bodies. A body that has just come in looks at its list again and throws away who is not near; when what it read passed for a neighbour that was near, the crate was given a contact with something it did not touch, and pushed out of it.

**The fix** is one line, in the two places that read the second half: the second half begins at the middle of the buffer, which has room for all the bodies the world can hold, and no longer moves. With it, 80 crates with a bounce of 0.2 and 60 with none fall and none leaves; after 40 s all 60 are at rest. The demo has its bounce of 0.2 like the others. The other fourteen demos with bodies ran 15 s each: none faster than a fall, none below the floor. That says the fix broke nothing; it is the two long runs that say it cured the fault.

**What we did not trace.** We know the row was read with the wrong meaning, and that the fix ends the fault in every case we had. We did not follow which number passed for which body, step by step, to the push itself.

**The version.** The README, the manual and the skill, the page that teaches an AI coding agent to use the package, name the next version, 0.2.2, the user's choice. It carries materials, the bounce of bodies and of particles, the two demos of chapter 141, and this fix. The manual says "from 0.2.2" where these are told. One thing changes for who draws particles from the engine's buffers: of the four numbers the engine keeps for each particle, the last was 0 for one that is in the world and 1 for one that waits out of it, and is now the number of its material, or less than 0 out of it.

## What we take away

- A layout that depends on a number that changes is a layout that moves: what was written under the old number is read under the new one.
- By the code, every world that adds bodies after its start could meet this; we saw it in one demo, after 25 s.
- Our check of a demo runs its first three seconds: not a demo's life. Run the long ones to their end.
- Read every body at every step, and stop at the first wrong one: that named the crate in two runs, where scenes that only looked at the end had said nothing.

## Open questions

- The path from the wrong row to the push, not traced.
- A body can be taken out of a world, and the next one added takes its row, with that one's list of neighbours. By the code it is looked at again and thrown away; not measured.
- From before: large rigid bodies, a cloth that slides too well, a crate that stops too soon on particles. Not tried on a phone.

## Sources

- `src/shaders/bodies.wgsl`: `gather`, which writes the second half, `setOf`, which reads it, and `link`, which keeps the list of neighbours.

## Next step

The user releases 0.2.2, after a look at a phone.
