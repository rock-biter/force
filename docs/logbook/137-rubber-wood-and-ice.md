# 137 · Rubber, Wood and Ice

*December 14, 2026 · 3 min read*

**In short:** A body, a wall and the ground are now made of a material, with its own friction and bounce, and the world keeps a number for every two materials that touch. On the GPU it is one small table, read once a step for each pair of bodies; on a heap of 4096 crates it costs about half a millisecond in fifteen.

## The story

**Where we were.** Since [chapter 136](./136-a-heap-that-would-not-rest.md) rigid bodies bounce, by one number for the whole world, its *restitution*: the share of the speed two things meet with that they part with. Their friction, how much two things grip where they touch, was one number too. A rubber ball and a wooden crate behaved as the same stuff. Three decisions were waiting to be built: friction and bounce belong to a pair of materials, not to one (097); unless told, the friction of a pair is the root of the product of the two and its bounce the larger of the two (098); the numbers live in a *uniform*, a small buffer every thread of the GPU reads and none writes (055).

**The user's side first.** We wrote the code someone would want to write, then made it work:

```ts
const rubber = new Material({ friction: 1, restitution: 0.8 })
const ice = new Material({ friction: 0.05 })
const world = new World({ device, ground: new Ground({ material: ice }) })
world.add(new Body({ shape: { ball: 0.2 }, material: rubber }))
world.pair(rubber, ice, { friction: 0.1 }) // one pair, told by hand
```

A material is an object, as a body is: the same one given to a hundred crates is one material, and its `restitution` changed while the world runs changes all hundred. A body, a wall or a ground given no material is made of the world's own, `world.material`: its numbers are the `friction` and `restitution` the world is made with, 0.5 and 0 unless said, so a scene written yesterday runs as it did. The rule that mixes two materials can be replaced when the world is made, `new World({ mix: { friction: Math.min } })` ([decision 100](../decisions/100-thirty-two-materials-and-how-they-are-given.md)).

**A table the CPU fills.** A GPU cannot call the user's function for every contact. So the CPU calls it once for each two materials and writes the answers in a table of 32 × 32 places: the friction and the bounce of materials 3 and 7 are at place 3 × 32 + 7. The world numbers its materials as it meets them, its own is 0. On the GPU every body is a row of 24 numbers, its position, its speed, its sizes; one of them was free, kept for this since decision 055, and now holds the number of the body's material. The points where a body touches one other body, its *contacts* with it, are kept together as a *set*, found again once a step. When the shader writes a set it reads the two bodies' numbers and one place of the table, and keeps the friction and the bounce in the set. When a material's number changes, or a pair is told, the CPU fills the table again and writes it whole. Thirty-two, because a place is four numbers of 4 bytes, two still free, and 32 × 32 × 16 bytes is 16 KiB: the size WebGPU promises for a uniform in its compatibility mode, the one for older devices (64 KiB otherwise).

**What had to stay equal.** On a GPU the two bodies of a contact are worked on by two threads, and each works out the bounce of that contact for itself (chapter 136): the ball looks up "rubber, ice", the floor "ice, rubber", and they must find the same numbers, even if the user's rule answers differently for the two orders. So the rule is asked once for each two materials, and its answer written in both places.

**The numbers.** The page of [the demo](../../examples/bounce/), with `?measure=materials` in its address, runs these on the GPU and copies the bodies' rows back to the CPU after every step. Where nothing is said the floor and the bodies are of the world's material, friction 0.5 and no bounce; a ball of bounce e dropped from 1 m should come back to e² m.

| | should be | GPU |
| --- | --- | --- |
| three balls dropped from 1 m on a floor that does not bounce: rubber 0.8, wood 0.3, no material | 0.640, 0.090 and 0 m | 0.624, 0.086 and 0.003 m |
| the same, with rubber on that floor told to be 0.2 | 0.040 m | 0.037 m |
| a rubber ball, its material changed to 0.3 while it falls | 0.090 m | 0.086 m |
| a floor of rubber, balls of wood and of no material | 0.640 m both | 0.624 m both |
| a rubber ball at 2 m/s hits one of no material and the same mass, no gravity: their speeds after | 0.2 and 1.8 m/s | the same |
| flat boxes pushed at 3 m/s on that floor, how far they slide: rubber (friction 1), no material (0.5), ice (0.05) | 0.65, 0.92 and 2.90 m | 0.64, 0.90 and 2.88 m |
| the same with the smaller friction as the rule | 0.92, 0.92 and 9.17 m | 0.90, 0.90 and 9.10 m |
| rubber and none on a floor of ice | 2.05 and 2.90 m | 2.03 and 2.88 m |
| rubber and that floor told to be 0.2 as a pair, and the world's friction changed to 0.1: a box of rubber, one of no material | 2.29 and 4.59 m | 2.28 and 4.56 m |

A box at speed v slides v² ÷ (2 × µ × g) before friction stops it, with µ the friction of the pair and g gravity, 9.81 m/s²: that is where the second column comes from. The boxes are within 2% of it. The balls come back 2.5 to 7.5% short, more the less they bounce, as chapter 136 found with one number for all: it is the bounce that is short, not the table.

**What it costs.** We timed the heap of 4096 crates of chapter 136, with no bounce, on the code of that chapter and on this one, one after the other, nine times each. The first version read the table at every pass of the solver, dozens of times a step for each pair: 15.4 ms a step against 14.3, on a machine whose times that day moved by 1.5 ms from one run to the next. So the read moved to where the sets are written, once a step, and the passes of the solver read nothing more than before. Measured again, alternating the two: 15.5 ms against 15.0, the runs of each within 1 ms of each other. Half a millisecond, 3%, and we do not know where it goes: nothing in the solver's passes changed. Eight materials in the heap cost what one does.

**The demo.** Balls of rubber and crates of wood now fall together, with a slider for the bounce and the friction of each. Drag the bounce of the balls to 0 while they are in the air and they land like clay; the crates do not notice.

## What we take away

- What a GPU cannot ask at every contact, the CPU can answer once for every case, in a table.
- What many things share is kept once, and each thing holds only its number: change it there, and all follow.
- Two threads that must agree must read the same place, or two places written from one answer.
- The old options became the numbers of the world's own material: the scenes of chapter 136, measured again, give what they gave.

## Open questions

- Particles, ropes and cloths have no material yet: one friction for all of them, and against bodies.
- A ball on a floor is braked a little so that it does not roll for ever: that brake is still one number for the world. A place of the table has two numbers free.
- A body cannot change material once made.
- The half millisecond: the table is read once a step, and still the step is 3% slower. Not found.
- Not tried on Safari or on a phone.

## Sources

- Decisions [055](../decisions/055-a-row-for-each-material.md), [097](../decisions/097-a-table-for-pairs-of-materials.md) and [098](../decisions/098-how-two-materials-mix-by-default.md), and [chapter 135](./135-a-bounce-worked-out-from-before-the-hit.md), where the rules of eight engines were read.

## Next step

The bounce of particles against walls and bodies (decision 096), or materials for particles.
