# 097 · A Cloth That Holds a Crate

*December 5, 2026 · 4 min read*

**In short:** A crate dropped on a net went through it. Looking for why split one problem into four: the crate went through, the net stretched to the floor, the crate bounced off, and at rest it shook. Each has its own remedy, all without moving the cloth out of the particles. They are switches of a panel for now, not rules.

## The story

**The question.** A cloth is made of particles joined by springs, and a crate meets them as it meets any particle ([chapter 093](./093-grains-and-crates.md)). So a net already held crates, badly ([chapter 095](./095-crates-on-the-demos-page.md)). Before deciding whether cloths should move to AVBD, the solver of the crates, as three-avbd has them, the user asked for tests: the cloth as it is, with smaller particles, with its normal. The scene: a net held by its 4 corners at 3.5 m, 8 crates dropped on its middle, and after 12 seconds a count: on the net, through it, off its edge.

**Through.** A particle found in a crate was pushed out by the shortest way. When the crate has gone past it, the shortest way is the wrong face, and the crate is through: 3 crates of 8 on a net of small particles. The cloth knows which way is out of itself, its *normal* ([chapter 077](./077-the-surface-of-a-cloth.md)): a particle of a cloth now leaves the crate along it, on the side the crate's center is not on. None of 8 went through, in several runs. The particle's true radius, in place of the largest of the page, made things worse: 6 of 8.

**To the floor.** With nothing going through, the net stretched from 3.5 m down to 0.5. A particle of a fine net weighs 1/27 kg and a crate about 40: when they push each other the particle takes nearly all of it, and the springs, a few rounds a substep, never carry the pull to the corners. Kim, Chentanez and Müller answer this with *long range attachments*, tethers: no particle may be farther from a held corner than it was when the net was made, with some slack. A particle a tether stops cannot give way, so the crate takes the whole push. The net stopped at 2.3 m.

**Off the net.** Then 7 crates of 8 flew off. One crate alone, on a net that cannot move at all, came back up at 3 m/s and spun faster at each bounce, from 14 to 30 radians a second. Not the net's spring: our way of moving a crate out of particles. The push moves the crate, and a crate's speed is how far it went in the substep, so all the push became speed. Now it becomes speed only as far as it stops the crate. The same crate came to rest in 2 seconds, and 6 or 7 of 8 stay on the net.

**Shaking.** The user looked: fine with large particles, but on a fine net the crates at rest shake. Measured: 0.4 to 1.3 cm/s with particles as large as the loose ones, 5 to 10 with particles 3 times smaller. More rounds of springs helped. And a particle was taut or not, all at once, a millimeter apart: now it gives way less and less from 95% of its tether on. Both together: 0.8 cm/s, and a crate that sleeps.

**Two mistakes of Claude's.** The tethers ran after the pushes, and pulled the net back up through the loose particles lying on it: the user saw particles fall through. They now run before. And twice Claude committed the user's work in progress with its own, by adding a whole folder, then a whole file: now it reads what changed and adds only its own lines.

## What we take away

- "It does not hold" was four faults. Counting where the crates end told them apart.
- A cloth has a side: use it, and not the shortest way out.
- A light thing cannot stop a heavy one by giving way: something must say "no farther".
- A push that moves a body must not all become its speed.
- A rule that switches all at once makes what rests on it shake.

## Open questions

- With 20 crates most still leave the net. A crate at rest creeps: 10 cm in 4 seconds.
- Whether a cloth should be in AVBD is not answered: the particles hold 8 crates, by [decision 065](../decisions/065-a-cloth-stays-in-the-particles.md) the cloth stays there.
- Tethers go to 4 held corners in a straight line: a cloth held another way, or folded, needs more.
- One to three runs for each number, and they vary a lot.

## Sources

- Kim, Chentanez, Müller, [Long Range Attachments](https://matthias-research.github.io/pages/publications/sca2012cloth.pdf), 2012: the tethers.

## Next step

The user tries the switches in the panel of the two trial pages; then cloth on cloth.
