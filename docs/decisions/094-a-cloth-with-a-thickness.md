# 094 · A cloth with a thickness

*Accepted · December 7, 2026 · The user, for the demo of a cloth over a pile ([chapter 133](../logbook/133-a-cloth-over-a-pile.md)), choosing to add it to the `World`*

**Decision:** we will let a cloth be given a `thickness`, in meters. Then rigid bodies and loose particles meet it as a surface that thick, pushed along its normal blended over its neighbours, and no longer as a net of spheres. Without it a cloth meets them with its spheres, as before. In one world, every cloth with a thickness has the same.

## Why

A cloth of spheres is a tray of dimples to what lies on it, and lets a ball or the corner of a crate through between two spheres when they part. The trials of the cloth's surface cured both: grains slid off a slope instead of lodging ([decision 047](./047-pushed-by-the-surface.md)), and in trials of December 5 on the page of the net with a surface, never told in a chapter, crates dropped on a fine net went through it 3 times in 8, and none in several runs once the push went along the cloth's normal. Both lived only in the old pages.

## Not chosen

- **Always on:** between two cloths, spheres are the steadier ([decision 048](./048-spheres-between-cloths.md)); a cloth that needs no surface keeps the cheaper passes.
- **A thickness for each cloth:** the shaders read one, for the whole world.

## Consequences

- A world with such a cloth compiles the shaders of the surface: a pass more at each substep, for the normals.
- A cloth can be drawn and touched as thinner than its particles: their size then says only how they keep apart from each other.
- Where two cloths with a thickness meet, the surface decides there too: not measured yet.
