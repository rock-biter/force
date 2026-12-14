# 139 · Sand on a Crate

*December 14, 2026 · 3 min read*

**In short:** Where a particle touches a rigid body, its friction is now that of their two materials, read in the same table as every other contact. We measured no cost, and a scene made to check it showed an older fault: a crate that stops too soon on particles.

## The story

**Where we were.** Since [chapter 138](./138-sand-and-silk.md) a set of particles, a rope or a cloth can be made of a *material*, an object with a friction, how much it grips. The world keeps a table with the friction of every pair of materials, and each contact reads its number there: two rigid bodies, a body and a wall, two particles, a particle and a wall. One contact was left out: a particle on a rigid body. There the friction was the particles' own, 0.5, whatever the body was made of. Sand slid the same on a crate of rubber and on one of ice. Chapter 138 was the first of three steps on the materials of particles, this is the second, and the third is their bounce.

**What the pass needed.** Particles and bodies push each other in a pass of their own, after the particles have pushed each other ([chapter 094](./094-grains-that-stay-on-a-slope.md)). The rule of its friction stays: of how far the particle slid over the body in this bit of time, the contact undoes a part, at most µ × how deep the two are in each other. Only µ changes, and to find it the pass needs two rows of the table. The body's it had: each body carries the number of its material. The particle's is the last of its four *properties*, numbers that do not change in a step: its radius, its name, the rope or cloth it is part of, and its material. So the pass now reads the properties and the table: seven *storage buffers*, the large arrays a shader reads, of which a phone may allow eight to one shader ([decision 052](../decisions/052-room-to-spare-in-every-shader.md)). One is left.

**Where particles have no material each.** A world of loose particles of one size keeps no properties: all its particles are of one material, the one the world keeps for particles given none. There the pass gets the row of that material as one number, and reads nothing for each particle.

**The measure.** A particle pushed at 2 m/s along the top of a fixed slab should stop after v² ÷ 2µg meters, where g is gravity, 9.81 m/s²: "asked" in the table. Three particles, of rubber (friction 1), of no material (0.5) and of ice (0.05), where the default rule gives a pair the root of the product of the two frictions:

| slab | rubber | none | ice |
| --- | --- | --- | --- |
| none, asked | 0.288 m | 0.408 m | 1.289 m |
| none, GPU | 0.280 | 0.399 | 1.281 |
| ice, asked | 0.912 | 1.289 | 4.077 |
| ice, GPU | 0.903 | 1.281 | 4.066 |

The code of chapter 138 gave 0.399 m in all six. A pair told its own number with `world.pair`, rubber on ice at 0.3, went 0.671 m for 0.680. Chapter 138 measured the same particles on a floor: 0.280, 0.399 and 1.281 m, then 0.903, 1.281 and 4.067. A slab and a floor are now one thing for a particle.

**The cost.** A heap of 65 536 particles that buries 49 crates: 9.11 ms a step before, 9.05 after, three runs each, taken in turn. With properties for each particle: 10.29 and 10.25. The runs of one version differ by 0.05 ms among themselves: no cost we can see.

**The other way round.** A contact pushes both ways, so we slid a crate at 2 m/s on a carpet of particles that never move. Its distances follow the materials: 0.27 m with no material, 0.92 m on a carpet of ice, 2.90 m with crate and carpet of ice. But each is short of what µ asks, 0.41, 1.29 and 4.08 m: by 33%, 29% and 29%. The code before materials gives the same 0.27 m, so it is not of this step. A guess, not checked: a push at the edge of a crate also turns it, so the crate gives way to it more easily than to one at its middle. The pass counts that for the push that holds the crate up and, apart, for the friction, which pushes along the floor and turns the crate less. Then the friction the crate gets is no longer µ times what holds it up.

## What we take away

- The last contact with a number of its own now reads the table: one place says how much any two things grip.
- A shader has few buffers to read: this pass is at seven of eight, with room for one more and no margin after it.
- A scene made to check one thing measures others too: the crate on the carpet was right in what we asked and wrong in what we had never asked.
- With the defaults nothing changes for who uses the engine: particles and bodies are both of 0.5.

## Open questions

- A crate on particles stops about 30% sooner than its friction asks, and we have only a guess why.
- A cloth on a floor has half the friction it is given (chapter 138).
- Not tried on Safari or on a phone.

## Sources

- Decisions [063](../decisions/063-friction-between-a-particle-and-a-block.md), [100](../decisions/100-thirty-two-materials-and-how-they-are-given.md), [101](../decisions/101-materials-for-particles.md) and [102](../decisions/102-a-particle-and-a-body-by-their-two-materials.md); only 102 is of this step.
- `examples/bounce/?measure=particles-bodies` runs the scenes again, and `?measure=particles-cost&kind=bodies` the cost.

## Next step

The bounce of particles off walls and bodies, by their materials.
