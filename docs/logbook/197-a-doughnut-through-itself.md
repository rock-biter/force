# 197 · A Doughnut Through Itself

*December 29, 2026 · 6 min read*

*What came after: The two rules of this chapter were for soft bodies made of particles. [Chapter 198](./198-the-surface-it-is-drawn-with.md) gave them a lattice of their own, which meets itself another way. This chapter is left as it was told.*

**In short:** The user opened the demo of chapter 196 and still saw doughnuts that stay crumpled. They were right: a doughnut hit by the ball under the pointer went through itself and stayed folded, 3 to 6 doughnuts of 12 after 6 seconds of hits. Two rules cure it. *The self push:* two particles of one soft body push each other, unless they started as neighbours. *The one-radius rule:* a rigid body moves a particle of a soft body one radius at most in a substep. With both, none of 12 is left folded, with the ball at 8 or at 30 m/s.

## The story

**What the user saw.** "I still see the doughnuts crumple", in the demo `soft-toys`, a heap of soft toys with a ball under the pointer that pushes them. And the panel of that demo had no `firmness`, the setting that pulls a whole body back to its shape, which the demo `jelly` has: added.

Chapter 196 had looked at that demo in a browser with no window, with the pointer moved slowly. The ball follows the pointer at up to 30 m/s, and a hand moves a mouse fast.

**What a soft body is here.** A doughnut of the demo is a shape filled with 384 particles, small spheres 8 cm wide, placed in rows, columns and layers one diameter apart: a *lattice*. Each cube of the lattice is cut into five pyramids with four corners, *tetrahedra*, and each tetrahedron is a piece of a rubber-like material that pulls its four particles back to where they were (chapter 196). A step of the engine, 1/60 of a second, is cut into 2 *substeps*. In a substep the particles are first moved by their speed, then pushed apart where two overlap, a few times over (the *rounds*), then pushed out of the rigid bodies they are in.

**Seen again, with numbers.** The scene of the demo in a browser with no window, and a ball of 1 m swept back and forth through the heap at 8 m/s for 6 seconds, then taken away. For each toy: lay its shape at rest over it as well as it fits, and measure how far its particles are from that, on average. One doughnut ended 365 mm from its shape, and that number did not change in the next 12 seconds. A doughnut is 1 m wide.

**Three wrong guesses.** Each was measured before the next.

- *The rule that puts a still particle to rest holds it.* With the rule off: the same.
- *The lattice has hinges,* places where two parts are joined by one edge only. Counted: the 1008 tetrahedra of a doughnut are one piece, joined face to face.
- *Some tetrahedra are inside out,* one corner pushed through the opposite face, *and the material cannot turn them back.* Counted, in another run, in a doughnut 363 mm from its shape: none of 1008 is. But 396 of them are *strained a lot*, which here means sides stretched or squeezed by a quarter or more: the body is bent hard, and at rest.

**What it is.** Cut the doughnut in 12 sections round its ring, and look where the middle of each section is. At rest they are on a circle 36 cm in radius. In the folded doughnut they are between 8 and 41 cm from the middle, all in one plane within 12 mm: the ring has drawn a small loop inside itself, flat on the floor, as a rubber band laid down with one twist in it. One side of the doughnut has gone through the other.

A ring of rubber cannot do that: rubber does not go through rubber. Ours could, because two particles of one soft body did not push each other. Chapter 196 chose that: the outer particles of a body are moved at the start to fit its surface, and end nearer to their neighbours than a diameter, so a push between neighbours would never stop. And once through, the ring is at rest: flat on a floor, a band with a twist in it cannot lose the twist without crossing itself again. That last part is my reading of the numbers, not checked against a source.

**The self push, and what the user saw of it.** Let two particles of one body push each other, except those that started as neighbours on the lattice, along a side or a diagonal of a cube. The shader of the rounds must then know, for two particles, whether they were neighbours. It already reads 8 storage buffers, the arrays a shader reads on the GPU, and many devices allow no more, so there is no room for a new one. But each particle already carries the number of its body, a float that holds a whole number: 3 for every particle of the third body. Its place on the lattice, row, column and layer, now goes after the decimal point: 3 bits of each of the three, 9 bits, so that a particle of the third body carries something like 3.2715. Two neighbours differ by 1 at most in row, in column and in layer, and that can be read from those bits. With 3 bits a place is known only round 8: two particles exactly 8 places apart look like one, which is in the open questions.

With the ball at 8 m/s: no doughnut through itself. With the ball at 30 m/s the doughnuts *burst*: their particles were thrown apart, with tetrahedra thousands of times their size. The user was watching: the page they had open is reloaded at every change to a file, and they wrote "the last change made the stability much worse". The self push was switched off again, and every trial after that ran in a copy of the repo with a server of its own.

**Why they burst.** At 30 m/s the ball moves 25 cm in a substep, three diameters. Every particle the ball meets is put on the ball's surface at once, and so carried through three layers of the doughnut it is part of. There it overlaps particles it must now push, by up to a diameter each, and the pushes add up. Our notes of chapter 194 had both halves of this: NVIDIA Flex warns that "when the time-step is too large the particles can tunnel through each other and become interlocked", and Rapier adds substeps where there is an impact "to bound the per-substep travel of its particles and approaching rigid bodies by one radius".

The engine already limits the speed of a particle to one radius a substep (chapter 033). But that limit cuts a speed, and a rigid body that pushes a particle out does not give it a speed: it puts it somewhere else.

**The one-radius rule.** A rigid body moves a particle of a soft body one radius at most in a substep: 4 cm in 1/120 of a second, 4.8 m/s. A ball that comes faster goes into the toy for a few substeps, and pushes it away as fast as its particles can go.

**Which of the two is needed.** Four scenes. Twelve doughnuts and the ball of 1 m for 6 seconds, at 8 m/s and at 30, two runs each. The heap of the demo, 24 toys of which 8 are doughnuts, with the ball at 3 m/s for 18 seconds, to press them slowly against each other. And 60 doughnuts dropped in a pile from 2 m, with no ball. Counted: the doughnuts that end more than 100 mm from their shape.

| doughnuts more than 100 mm from their shape | 12, ball at 8 m/s | 12, ball at 30 m/s | 8 in the heap, ball at 3 m/s | pile of 60 |
| --- | --- | --- | --- | --- |
| as in chapter 196 | 3 and 4 | 6 and 3 | not run | not run |
| the self push | 0 and 1 | 6, burst, and 2 | not run | not run |
| the one-radius rule | 0 and 0 | 0 and 0 | 1 | 1 |
| both | 0 and 0 | 0 and 0 | 0 | 1 |

Whether a doughnut is through itself is counted another way: pairs of its particles pressed together that started more than two diameters apart. With the self push there is no such pair in any run where nothing burst, the doughnut left over at 8 m/s and the one in the pile included: those are bent, not through themselves. With the one-radius rule alone, the doughnut in the heap, 272 mm from its shape, and the one in the pile are through themselves.

So both. The one-radius rule stops the fast ball, but a doughnut pressed slowly between the others still goes through itself. The self push stops that, but not the fast ball. With both, in seven more runs with the ball, no doughnut ended more than 100 mm from its shape.

In the pile of 60, with both, the doughnut left over is 103 mm from its shape under four layers of others, and 8 doughnuts have more than a tenth of their tetrahedra strained a lot. Whether that is what their load should do was not looked at.

**Two forms of the self push that were not kept.** *Keeping the side,* tried before the one-radius rule: two particles of two bodies are pushed along the line they were on when the substep began (decision 046), so that one that got past the other is sent back. Between two of one body the bodies burst with the fast ball just the same, and with the ball at 8 m/s 2 doughnuts of 12 ended more than 100 mm from their shape in each of two runs. *A self push no larger than a fifth of a radius at a time:* alone, nothing burst, but after the fast ball 6 to 10 doughnuts of 12 stayed wrinkled, with more than a tenth of their tetrahedra strained a lot; together with the one-radius rule it did no better than the plain one.

**What it costs.** 512 soft cubes of 216 particles, at rest in a heap, in Chrome 160 on a Mac M1: a step of the engine takes 19.4 ms with the self push, 18.0 without. As first written the self push took 23 ms: it asked "were they neighbours?" for every two particles of a body in reach. Now it asks only for two that overlap.

**What did not change.** The cube of 60 cm at 100 kPa rests 582.5 mm high (583 in chapter 196); a crate of 200 kg stays on it; dropped on a box, a capsule, a table of several parts, a ball, a mesh, hills and a cloth it comes to rest as before. The demos of ropes, cloths and meshes ran their own checks with no number broken; in one of them, `cloth-cover`, a particle of the cloth is up to 25 mm under the floor, and it is at the last commit too.

## What we learned

- The demo was checked with a pointer that moves slowly. The user moves it as a hand does, and the fault needs speed.
- Three guesses were wrong, and each cost a run. What found the fault was looking at the folded body itself, section by section.
- A cure was tried in the files the user was watching, and they saw it make things worse. Trials go in a copy.
- A body that pushes itself can no longer go through itself, and so it can no longer come back from a tangle either: after the fast ball the doughnuts burst or stayed wrinkled. The cure was to take the violence away, not to make the self push cleverer.

## Decisions

- [132 · A soft body is a material on a lattice of particles](../decisions/132-a-soft-body-is-a-material-on-a-lattice.md), still proposed: the two rules are added to it.

## Open questions

- A ball faster than 4.8 m/s, a radius a substep, goes into a soft toy for a few substeps before it has pushed it away. Is that what the demo should show?
- The rigid body is pushed back by the whole push, and the particle moves by a part of it: the two no longer get equal and opposite pushes *(read in the code, not measured)*.
- The one-radius rule is for the particles of soft bodies that hold their shape only. A cloth or a rope under a fast ball was not looked at.
- Places are known round 8: two particles of a body that are 0, 1, 7, 8 or 9 places apart in row, in column and in layer are taken for neighbours and do not push each other. Not seen to matter; no body larger than 8 particles a side was hit.
- Not on a phone. In Safari 26.3.1 on the Mac the two rules ran once: 12 doughnuts hit at 30 m/s, none more than 100 mm from its shape.

## Sources

- The notes of chapter 194 on what other engines do: [soft-body-engines-notes.md](../topics/soft-body-engines-notes.md), for NVIDIA Flex and Rapier, quoted above.
- The scenes: a page that is not in the repo, run in Chrome 160 with no window on a Mac M1.

## Next

For the user to open the two demos again, and move the pointer fast.
