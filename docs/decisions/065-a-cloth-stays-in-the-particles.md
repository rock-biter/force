# 065 · A cloth stays in the particles, also under a crate

*Accepted · December 5, 2026 · The user, on Claude's proposal, after the trials of a net that must hold crates ([chapter 097](../logbook/097-a-cloth-that-holds-a-crate.md)). Settles for cloths a point left open by [053](./053-rigid-bodies-as-blocks-after-the-particles.md)*

**Decision:** we will keep cloths as particles joined by springs, solved with the particles, and make them hold rigid blocks with three rules in the pass where particles and blocks meet: a particle of a cloth leaves a block along the cloth's normal; a particle may not go farther from where its cloth is held than a tether allows, and gives way less and less near its end; and the push of the particles on a block becomes its speed only as far as it stops it.

## Why

The other way is the cloth in AVBD with the blocks, as three-avbd has it: a second cloth solver, while ours is tuned over many chapters and holds grains, the pointer and other cloths. The trials say the particles can do it: of 8 crates dropped on a fine net, 3 went through and the net stretched to the floor; with the three rules none goes through, the net stops where its tethers end, 6 to 8 stay on it, and at rest they move at about 1 cm/s. Each rule answers one fault, found by counting where the crates end: the wrong way out, a light thing that cannot stop a heavy one, a push that all became speed.

## Not chosen

- **The cloth in AVBD:** not tried. It stays the way to go if the limits below do not yield.
- **Larger particles for the cloth:** nothing goes through, but crates bounce off it and a cloth of large spheres is a tray, not a cloth.
- **The particle's own radius against a block:** more crates went through, 6 of 8.
- **A particle that is taut or not, all at once:** crates at rest shook, 5 to 10 cm/s.

## Consequences

- A cloth must know where it is held and how far each particle was from there: today a net and its 4 corners, in a straight line. Other cloths need their own tethers, along the cloth.
- The slack of a tether is a number to tune for each cloth, as the user noted: with it a taut cloth of particles gives acceptable results.
- The meeting pass reads the normals of the cloths: only pages that compute them have the rule.
- More rounds of springs make crates rest quieter, and cost time.
- The rule on the push also acts on a block among loose grains: no difference was seen there, but how deep a block sinks was not measured.

## Still open

Twenty crates on a net: most leave it. A crate at rest creeps. Whether the rules hold for a cloth over crates, and for clothes. They are switches of a panel until the user has looked.

## Revisit if

A cloth must carry a pile of blocks, or blocks must rest still on it, and tuning does not get there: then the cloth in AVBD.
