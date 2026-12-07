# 132 · Capsules

*December 7, 2026 · 4 min read*

**In short:** Rigid bodies can be capsules, given as three.js's `CapsuleGeometry` takes them. A ball and a capsule are now one thing to the engine, a core, a point or a segment, with a radius around it, so the same code finds every contact they make. Measuring overlaps pair by pair found two mistakes that no picture showed.

## The story

**What we wanted.** The first new shape of [decision 091](../decisions/091-the-order-of-new-shapes.md). A capsule is `{ capsule: [radius, length] }`, the two numbers of `CapsuleGeometry(radius, height)`, along the body's own y axis ([decision 092](../decisions/092-a-capsule-as-three-js-draws-it.md)). The engine keeps, as its half sizes, those of the box around it, so the grids that find which bodies are near see it with no change.

**A ball is a capsule of no length.** A capsule is every point within its radius of a segment, its *core*. A ball is the same around a point. So both meet anything at the point of their core nearest it, a radius out. We wrote that once, and the old code for balls went: the ball now goes through the capsule's code with a core of length 0. A demo where balls and crates drop one by one gave the same positions as before, to a hundredth of a millimeter, for 80 steps. After that they drift apart by millimeters that grow: rounding, which a pile magnifies. Two runs of a pile with the same code already differ, probably because many threads take their places in the list of contacts in no fixed order.

**One point or two.** A capsule lying on the floor touches it along its whole length. One contact in the middle and it rocks, as a plank on a stone. So:
- a wall gets one contact at each end of the core;
- two capsules side by side, within about 6 degrees, get one at each end of the stretch where they overlap;
- a capsule lying on a face of a box gets one at each end of the stretch of its core over that face, cut where it leaves the face, as a face of one box is cut by the sides of another today.

The point of a box nearest a capsule's core is found by narrowing a range along the core. The distance to a box along a straight line falls, then rises, so each time the part where it is larger, 38% of the range, can go: 24 times, the same work in every thread, so that none waits for another. It is a search by the *golden ratio*. The capsules of three-avbd, the engine on WebGPU we follow, do this search and this cutting too: we had seen them in its code for chapter 131.

**Ten small scenes.** A capsule dropped flat rests at 0.250 m, its radius. One dropped tilted lies down. On a crate, one with its middle over the crate stays and one past the edge falls off. Two crossed capsules hold, and so does one in the groove between two. A capsule set rolling at 2 m/s stops 10.00 m on. Worked out by hand, with our rolling resistance, a brake on the spin of 0.03 times the push of the floor times the radius, it should stop at 10.02 m. Only the spin about its length is braked: that is the only way a capsule rolls.

**Two mistakes, by measuring.** A script measured every overlap in piles of 200 and 400 capsules, balls and crates. One capsule was 6 cm into a crate. It lay flat on the crate's face, and its nearest point fell on the edge of that face, which the code took for a capsule meeting an edge: one contact, and the other half sank. Now the face is the one whose outward direction points most toward the capsule. Then a capsule crossing an edge was 3 cm in. It got two contacts over the face and lost the deepest point, past the edge. Now two contacts only if the nearest point is over the face too. After both, the deepest overlaps in a pile of 400, and in the demo, where the bodies lie on particles:
- balls and capsules into crates: 1.0 mm, and 2.4 mm in the demo;
- balls and capsules into each other: 1.6 mm, and 5.5 mm;
- into the floor: 1.7 mm, and 4.3 mm.

**Particles and drawing.** A particle meets a capsule as a ball around the nearest point of its core. 2000 particles poured on one leave it lying at its radius. The kit, the code the demos share to draw, makes a capsule from a `CapsuleGeometry(1, 2)`, its straight part stretched to the body's and its ends scaled by the radius: scaled whole, its ends would stretch into points on a long capsule and flatten on a short one. The new [demo](../../examples/capsules/main.ts) drops capsules with crates and balls into a heap of particles. The demo and a page of ten small scenes, made for this step and not kept, ran in Safari on the Mac too; the iPhone can try them once the code is pushed.

The manual and the skill for agents say how to give and draw a capsule, and that capsules come in the version after 0.2.0.

## What we take away

- A ball is a capsule of no length: one piece of code for both, and the old balls became the check of the new code.
- A body that lies needs a contact at each end it could rock on, not only its nearest point.
- Overlaps measured pair by pair found two mistakes that the pictures of the same piles hid.
- In a pile, rounding grows: tell a change from noise on a scene where one body falls at a time.

## Sources

- three.js 0.187, `CapsuleGeometry`: `radius` and `height`, the middle section.
- three-avbd, [`wgsl-capsule.ts`](https://github.com/sbobyn/three-avbd/blob/615bfc6/src/avbd3d/gpu/wgsl-capsule.ts) at 615bfc6: the names of its functions and their comments only.

## Next step

Convex hulls, studied together before they are built, as the user asked.
