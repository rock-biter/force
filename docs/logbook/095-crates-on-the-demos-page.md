# 095 · Crates on the Demos Page

*December 5, 2026 · 3 min read*

**In short:** The crates left the lab: a pile, a tower, crates dropped one by one, and crates with particles are now demos, each with a small panel. Three more, with a cloth, stay behind: a crate still goes through a cloth.

## The story

**One page, three addresses.** The user asked for demos of the crates, each with a panel of a few things to change, "not 100k parameters". The page of the crates read everything from its address: now each demo is that same page under its own address, and its `<body>` says which scene, how many crates, which friction. The panel has four or five lines: how many crates, the friction, the radius of the ball under the pointer, a restart, and one thing of the scene's own. More crates or fewer means buffers of another size, so the simulation is made again when the slider is let go, and the old one gives its buffers back.

**One by one.** The first try dropped 40 crates at once from one above the other: the last fell from 60 m and landed at 20 m/s, and the pile was scattered over the floor. To fall one *after* the other at the same speed, crates must start at different times, not at different heights. So each waits its turn out of sight, under the floor, as a crate that never moves, and is written at 6 m when its turn comes, one every 0.4 s. It starts already falling at 1 m/s: a crate that appears at rest in the air counts as calm, and one calm for long enough sleeps ([decision 060](../decisions/060-what-is-at-rest-sleeps.md)), hanging there.

**No walls.** On the page of crates and particles the box held the particles and not the crates, which know no walls. The user had them removed: a floor only, for both. Swept by the ball, particles went 33 m from the middle, with none under the floor.

**The cloth that does not hold.** A net held by its corners already catches crates: its particles are particles like any other ([chapter 093](./093-grains-and-crates.md)). But not well. Of 8 crates dropped on it the first always went through, and of 12, in one run, 9 did. The two share an overlap by lightness: a particle of cloth is very light and a crate heavy, so the particle takes nearly all the push and the crate nearly none, until the particle is pushed out on the wrong side. With loose particles on the net as well, none of 8 went through, in one run. The two pages are in the lab as trials, and a third demo, a cloth over crates that can be dragged, waits: nothing grabs a crate yet. The T-shirt went back to the lab too, still rough, and the demos have a new order: crates, particles, the two together, ropes and cloths.

## What we take away

- A demo is a scene and a few numbers on a page: the code can be one.
- Things that must arrive at the same speed start at different times, not at different heights.
- What appears at rest may fall asleep where it is: give it a speed.
- Sharing by lightness fails when one side weighs almost nothing: the cloth cannot stop a crate.

## Open questions

- Where a cloth should be solved, with the particles or with the blocks, and how a crate is kept from going through it.
- The panels were tried by script, not by hand. Nothing tried in Safari or on a phone.
- With particles, a new number of crates loads the page again.

## Sources

- None new.

## Next step

A sleep for the particles, as the crates have.
