# 126 · Two Pages Move Over

*December 7, 2026 · 3 min read*

**In short:** The page about how particles are drawn and the fountain now run on the package `force-gpu`, as someone who installs it would write them. The first looks as it did; the fountain had to change, since particles in today's engine collide with each other and do not bounce. Twelve pages of ropes, cloths and nets are left on `heap-lab`, the old page they share.

## The story

**Where we were.** Twelve demos already used only the `World` of the package, the object that holds what is simulated and moves it on. Fourteen did not: twelve of ropes, cloths and nets, which wait for `Rope` and `Cloth` ([decision 082](../decisions/082-a-cloth-and-a-rope-placed-like-a-mesh.md)); the page about drawing, which ran on `heap-lab`, the page the demos of particles once all shared; and the fountain, which ran on the very first `World` of the project, kept in `examples/first-world` because our guides to WebGPU are built on its code. The user asked for all the demos on the package. We started with these two, which need no rope and no cloth.

**Spheres, light and shadows.** This page, `debug-viewer`, draws a heap of particles in a small box in four ways, from the panel. Each sphere can work out its own light, or only say where it is and which way it faces, the light being worked out after, once for each pixel of the screen ([decision 030](../decisions/030-viewer-shadows-shaded-once-per-pixel.md)). They can also be drawn as flat discs, or not at all. The shadows are made by code of ours on three.js, and can come from spheres, from discs or from nothing; the panel times the drawing on the GPU. All of it was a few hundred lines inside `heap-lab`, among the code of ropes and cloths. Now it is a file of its own. The world, with its particles, the walls of the box and the yellow ball under the pointer, comes from the package; the drawing comes from three.js and from our shadows, as before. Its picture looks as the old one did.

**The fountain.** The first `World` threw 5000 particles from one point. They did not meet each other, and they bounced on the ground. Today's engine does neither. Its particles push each other apart, so 5000 born in the same place would burst, and they come to rest without bouncing. So the fountain is now what a fountain of grains would be. It throws them in sets of 25, side by side, from the top of a pillar 1 m tall, one set at every frame. They land around the pillar and pile up, and when all 200 sets are out, the oldest leaves the ground and is thrown again. This uses what [chapter 125](./125-particles-that-come-and-go.md) gave the world: every set is announced at the start, prepared, so that the world keeps room for it, and comes in and goes out while the world runs. The world keeps the particles that are in at the start of its buffer, and those out after them. So the piece of our page that draws the particles can now be told how many to draw, from the start of the buffer.

**A limit in the way.** In the first run no particle went faster than 4.8 m/s, though the fountain throws at up to 10 m/s. The engine moves on by steps of 1/60 s, here cut into two slices, and lets no particle go farther than its radius in one slice, so that it cannot jump through another ([decision 027](../decisions/027-the-safe-speed-limit-by-default.md)). With a radius of 4 cm that is 0.04 m × 2 × 60 = 4.8 m/s, and a jet that cannot rise more than 1.2 m above the pillar. The fountain is a thin jet, where a particle has room, so its page raises the limit to 11 m/s, with a setting the package already had; the default stays for every other world. At the 300th step after that, the highest particle was at 3.3 m and the fastest went at 8.3 m/s: a moment of the fountain, not its most.

**Checked.** In a browser with no window, the fountain ran 300 steps, a set at each: 5000 particles, and no position that is not a number, NaN. Both pages, opened as a user would, ran with no error, WebGPU's errors included. Their pictures were taken again.

**Left as it is.** The page `falling-particles` still runs on the first `World`: it is not a demo, but the test of the first loop the engine ever ran, which compares what the GPU computes with JavaScript, and a guide relies on it.

## What we take away

- What is not physics, as drawing, moves out of a demo as it was; what is physics may have to change with the engine.
- A safe default can be wrong for one scene: that scene's page sets its own limit, and the default stays for the others.

## Next step

`Rope` and `Cloth`, as decision 082 says, and the demos of ropes, the cloth, the nets and the curtains moved to them.
