# 199 · Never Out of the Far Side

*December 29, 2026 · 5 min read*

**In short:** A crate thrown at a jelly ball ended up inside it and stayed there. More steps only made it need a faster crate. One rule cured it, at no cost: a point of a soft surface is pushed back into its own body, never out of the other side of the crate. In the demo 26 starts of 80 ended with something stuck inside a soft body, and now none. Small things that go very fast can still get in.

## The story

**What the user saw.** They, for whom these demos are made, liked them, and found one fault: now and then a crate is inside a soft ball, when the ball is large enough to hold it whole. Is there a limit to how fast these things go? And what is the cure: more steps?

**The limits.** The engine cuts each step of 1/60 of a second in two *substeps*. Rigid bodies have no speed limit. A soft body is bent by a coarse lattice of cubes, with its true surface inside, and points on that surface that ask what they touch ([chapter 198](./198-the-surface-it-is-drawn-with.md)). It goes one cube a substep at most: 14.4 m/s with cubes of 12 cm. Thrown or falling faster, it is slowed to that. The manual did not say so, and now does.

**How a crate gets in.** A page threw a crate of 50 cm at a soft ball of 96 cm, 36 times for each speed, each time turned another way and a little to a side. Up to 12 m/s none stayed inside. At 20 all 36 did. At 20 m/s a crate goes 17 cm in a substep, and the points of the ball it runs into are moved only a part of the way out, or they would tear the ball. After two substeps some are past the middle of the crate, and there the shortest way out of it is its *far* face. So they were pushed there. The surface went over the crate and closed behind it.

**Why it stays.** Each of its eight corners is pushed toward the piece of surface nearest to it. Eight pushes, eight directions: they cancel out.

**More steps?** The soft bodies cut each substep again, in small steps of their own (`softSteps`). More of those change nothing, because what touches what is looked for once a substep. Four substeps in place of two do help: the crate has to come at more than 30 m/s and not 15. But the whole step takes 70 to 80% more time.

**The rule.** A point of a surface knows something the engine did not use: on which side its own body is. If the shortest way out of the crate leads *away* from there, it is the wrong one. The point goes the other way, through the crate, back to the side it came in by. A step costs as much as before. And it frees a crate that is wholly inside: where the crate touches the skin from within, the skin is pushed through it, inward, and the crate outward.

A point looks about half a cube around itself, so the rule also covers one that has just gone past the far face. That mattered more than we thought: a soft body that fell on a plate 2 cm thick was often left hanging on it, with some points above and some below.

**A pop.** A crate that begins inside a ball now came out at 26 m/s, as a cork. So where the rule turns a point back, the push stops the two from coming together and then parts them at 3 m/s at most. Box2D, a 2D physics engine, has the same cap with the same number. The crate comes out at 12: what is left, we think, is the ball itself, stretched around it, that springs back.

**Before and after,** on the same scenes, the old engine and the new one side by side, each run turned and placed another way. The soft bodies are of 100 kPa, a firm jelly. How many end with one in the other:

| | before | now |
| --- | --- | --- |
| the demo `jelly`, with 20 rigid bodies, thrown about by the rigid ball that follows the pointer, at 15 and 30 m/s | 26 of 80 | 0 |
| a crate of 50 cm at a ball of 96 cm, 20 m/s | 36 of 36 | 0 |
| a crate of 30 cm at a soft cube of 60 cm, 20 m/s | 36 of 36 | 0 |
| a soft cube of 60 cm that falls on a crate of 50 cm at about 10 m/s | 49 of 49 | 0 |
| a soft cube on a plate 2 cm thick, at the speed limit | 37 of 49 | 0 |
| a crate that begins inside a ball | 36 of 36 | 0 |

The fourth row was the surprise: an ordinary fall, slower than the others, wrong every time, and nobody had tried it. That crate cannot get out of the way: it lies on the floor, under a cube six times heavier, that goes on sinking for many substeps until its points are past the middle.

**A proposal that was wrong.** We had also told the user that soft bodies could go four cubes a substep in place of one: a few scenes had shown no harm. The user said yes, and before it went in we tried it, with the new rule in place, on thin plates and on other soft bodies. At two cubes a substep and 28 m/s, soft cubes went through the plates 49 times of 49, and two soft bodies ended 18 to 24 cm into each other, however stiff. The limit stays at one cube. More `substeps` raise it: with 4, a soft cube that falls at 28 m/s on another is stopped if they are of 300 kPa, a firm gel, and not if they are of 100.

## What we learned

- A shortest way out forgets where one came from. For a thing with an inside, the side its body is on is enough to remember it.
- "More steps" moves a threshold. It does not remove a wrong direction.
- A few scenes with no harm are not a proof: the scenes must be those where the change should hurt.

## Decisions

- [132 · A soft body is a material on a lattice, met on its true surface](../decisions/132-a-soft-body-is-a-material-on-a-lattice.md), accepted by the user: the rule added.

## Open questions

- A rigid body that goes farther than its own thickness in a substep can still get in, its points left too far behind to be seen: a crate of 20 cm at 30 m/s stayed 10 times of 36, one of 10 cm at 20 m/s 34 times of 36. With 4 substeps, none: that is what the manual says to do.
- A soft cube that falls too fast on another ends in it: at 14 m/s if they are of 30 kPa, at 28 if of 100. Our guess, not proven: it happens above two or three times the speed of sound in the material, √(stiffness / density), 5.5 and 10 m/s for those two, as dense as water. There the hit crushes the near side before the rest of the body knows.
- Not tried on a phone.

## Sources

- Box2D, [types.c](https://github.com/erincatto/box2d/blob/main/src/types.c) and [types.h](https://github.com/erincatto/box2d/blob/main/include/box2d/types.h): `contactPushSpeed`, 3 m/s, "only puts a cap on the resolution speed".
- The scenes: a page that is not in the repo, run in Chrome 160 with no window and, the main ones, in Safari 26.3.1, on a Mac M1.

## Next

Not chosen yet: what is left on soft bodies is in the [open points](../open-points.md).
