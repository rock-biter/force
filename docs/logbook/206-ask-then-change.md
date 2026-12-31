# 206 · Ask, Then Change

*December 31, 2026 · 4 min read*

**In short:** A joint near the ground said it held much more than it did, so one told to break at a given force could break at once. While curing it, we dropped dolls in heaps, and found something worse: in version 0.24.0, now and then, a doll explodes. Both are cured, though some parts of a heap still jump faster than they should.

## The story

**A weld that lies.** A *weld* is a joint that lets nothing move. Weld a crate of 20 kg to a point in the air, one meter up, and ask the weld what it holds: 196 newtons, the unit of force, which is the crate's weight. In the first *step*, the first sixtieth of a second of the world, while the engine is still finding that number, it says 204. Now weld the crate 5 cm over the ground, touching nothing. The first step said 304, and up to 325 with other settings. A joint told to break at 230 held one meter up, and broke 5 cm over the ground.

**A contact that is not one yet.** The engine makes a *contact*, the place where two things push each other, a little before they touch: from 10 cm away. An open contact pushes nothing. But the *solver*, the part that works out all the forces, also counts how hard each contact makes it to move a body, and it counted the open ones too. So the crate seemed stuck in something. The solver works by tries, called *rounds*. Gravity has pulled the crate a little under the place where the weld wants it: at each round the solver moves it up, and if it is still under, the weld adds some force. The moves came out too small, so the crate was still under at each round, and the force added up to too much.

Now, for a body with joints, a contact open by more than 1 mm that does not push, now or in the round before, is left out. The first step says 204, as in the air, and then 196.2, at every height we tried from 2 mm up. Under 1 mm the two count as touching, and the weld still says too much.

**Why only bodies with joints.** We tried it for all. At first we left out every contact that does not push at that moment, and towers, walls and pyramids flew apart: in a pile a contact pushes in one round and not in the next, and it must be there for both. That is where "or in the round before" comes from. With it piles stood, but a tower of 60 crates took 7 seconds to stop moving in place of 5. Piles gained nothing we could measure, so they stay as they were.

**The dolls.** To be sure, we dropped 60 dolls, each of ten bodies held by joints, from 1.5 to 6 meters up, again and again. The highest land at 11 meters a second. In some falls a leg or an arm left at thousands. We took our change out, and it still happened: the fault was already in the version put on npm the day before.

**Two in a doorway.** The GPU solves bodies in groups, the *colors*: those of a group all move at once. There are ten at most. Two joined bodies must never be in one group: if there is a gap between them, each moves to close all of it, and together they go past each other. When a body lands next to others, one of them may have its color, and it picks another. A leg and its shin, landing together, look at the colors around at the same moment, and both see the same one free. Like two people in a doorway who step aside to the same side. Then they are in one group, and can fly off. We had written, in our list of open points, that two joined bodies with one color were never seen in our scenes. We had not looked while things fall: there we found some in each of 6 falls. Most did no harm.

**Ask, then change.** Colors are chosen at each step in a few rounds of their own. Now a body that needs another color *asks* in one round, and changes only in the next. If one it is joined to asks too, only one of the two goes, and the other looks again. Who goes is drawn by lot. If the first in the list went first, a long chain would wait for its first link, then for the second, and so on; with a lot, many links that are not neighbours go at once.

The same falls, 120 with the version on npm and 120 with bodies that ask, one after the other, reading the speeds every third step:

| | 0.24.0 | now |
| --- | --- | --- |
| falls where a part passes 50 m/s | 10 of 120 | none of 120 |
| the fastest part of all | 4254 m/s | 32 m/s |
| falls where a part passes 20 m/s | 21 of 120 | 16 of 120 |

**The lot was not a lot.** A chapter is read by an agent that knows nothing of it, and compares it with the code. This time it rewrote our coloring in JavaScript and found a hole. Our lot was the body's number times a large one, keeping the last 32 bits, which jumps up and down as a lot should. But along a chain whose bodies are 21 places apart in the list, it goes one way at every link: the wait we wanted to avoid. It shows when joints come in while the world runs, since new bodies all start with the same color. A net of 420 balls kept shared colors for five steps, in that program. Now the high bits of the number are folded onto the low ones too, twice, and in the step where joints come in there are 16 rounds of coloring in place of 6. On the GPU, the same net has no shared color from the first step.

**What is left.** The last row of the table: in some falls a part still jumps at more than 20 meters a second, when nothing lands faster than 11. In all the falls run while we worked on this, over 500 with bodies that ask, two parts passed 50, at 53. The rule for open contacts has no part in it: without it, 8 falls of 152 had such a jump, and with it 9 of 152. Loose parts with no joints jump too, to 16. We do not know why yet.

## What we take away

- What does not push can still get in the way.
- "Never seen" is worth as much as the scenes we looked at. Look where things change fastest: at the moment of a hit.
- When many decide at the same moment, let them say what they want first, and then let one of two go.
- Take your own change out before blaming it.

## Open questions

- Why some parts of a heap of dolls jump at 20 to 53 m/s. Two bodies that touch and are not joined can still take the same color at once, since the asking looks only at joints: we have not tried whether it is that.
- If bodies *joined* to one held all ten colors, it would keep a color that one of them has. No scene of ours gets there.

## Sources

- The code: [`bodies-joints.wgsl`](../../src/shaders/bodies-joints.wgsl), `colorJoined` and `lotOf`, and [`bodies.wgsl`](../../src/shaders/bodies.wgsl), `settle`.
- [Joint](../topics/joint.md), the theory. [Joints](../manual/joints.md#joints-that-break) in the manual.

## Next step

Demos and showcases, to see how far the engine goes.
