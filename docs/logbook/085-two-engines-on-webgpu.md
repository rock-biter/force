# 085 · Two Engines on WebGPU

*December 3, 2026 · 3 min read*

**In short:** Two open engines already run AVBD, the solver of chapter 084, on WebGPU. We read their code to see how: one fits in the 8 storage buffers a device gives a shader, the other asks for 10; one launches every body for every group, the other only the bodies of that group; both remember their contacts, and that memory is most of their memory. Neither makes particles touch each other, which is what FORCE is made of.

## The story

**The question.** In AVBD, *Augmented Vertex Block Descent*, each particle or body gathers its springs and contacts and moves itself; bodies that do not touch can move at the same time, so they are sorted into groups called *colors*, solved one color after another. [Chapter 084](./084-a-particle-that-jumps-to-balance.md) tried it on the CPU. How does it run on a GPU? Two engines answer: [webphysics](https://github.com/jure/webphysics), rigid boxes and spheres, and [three-avbd](https://github.com/sbobyn/three-avbd), rigid bodies and, since this very day, particles. Two AI agents read one repository each, citing file and line for every point, and we checked the points we use in the copies they saved.

| | webphysics | three-avbd |
| --- | --- | --- |
| What it simulates | rigid bodies; its "cloth" is a grid of small boxes that cannot turn, joined by springs | rigid bodies, and particles joined by springs |
| Storage buffers in its heaviest shader | 9, so it asks the device for 10 and stops if it has fewer | exactly 8 |
| Colors | 8, fixed | worked out at every step, up to 64 |
| Dispatches a step | about 190 to 210 in its demo: two for each color, one to solve and one to copy the result back | about 125 in a typical case |
| Times | none published | 110 000 bricks: 10.4 ms in Chrome on an M4 Max, 38.7 ms on an M1 Pro |
| Browsers | "Chrome only for now" | Chrome and Safari 26 |

A *storage buffer* is a block of GPU memory a shader reads or writes; a device lets one shader use 8 unless asked for more. A *dispatch* is one launch of a shader on many threads. With 8 fixed colors, webphysics gives a body that finds none free a color its neighbours have, and they are then solved together for that color, from where each was before it.

**Fitting in 8.** three-avbd added its particles with no new buffer: "putting them in the same buffer as the rigid bodies," the user guessed. A particle is a slot of the bodies' buffer with a type that says so, and its springs live in the table of joints, the links between bodies. That is [decision 052](../decisions/052-room-to-spare-in-every-shader.md), taken by the user the same day: data read together shares a buffer.

**Threads, not dispatches.** [Chapter 020](./020-a-cheap-launch.md) timed it on our Mac: a dispatch of 4 096 threads costs about 2 µs, one of a million threads 600 to 790 µs. webphysics launches every body for every color, and the threads of other colors stop at once: with 8 colors, 8 times the threads, the user worked out. For a million particles, about 8 × 0.7 = 5.6 ms for one round over the 8 colors, where launching each particle once would cost about one of those dispatches. three-avbd sorts the bodies by color and launches each color for its own bodies, with an *indirect dispatch*: the GPU reads how many threads to launch from a buffer that a shader before it wrote, with no trip to the CPU. Our springs already launch each of their groups for its own springs.

**A memory for contacts.** To take back λ, the force a contact learned the step before, an engine must find this step's contact among last step's. three-avbd keeps last step's pairs of bodies in a hashed table and matches the points of a pair by which corner or edge they are; 220 of the 278 MB of its 110 000 bricks are contacts. webphysics spends 144 bytes on each point of contact. Two dice face to face touch at 4 points, the user answered; two spheres at one. So for our particles the pair is the key: the numbers of its two particles, which never change while particles move in memory ([decision 036](../decisions/036-names-and-a-register.md)). Our guess, not measured: 100 000 particles in a pile touch about 12 others each, 600 000 pairs, 32 bytes a pair in two copies: about 40 MB.

### What surprised us

**Neither does what we do.** three-avbd's particles touch rigid bodies only; particles touching particles, and a cloth touching itself, are left for later. webphysics's cloth nodes do not touch each other. In chapter 084 a box of 216 particles already needed 20 colors: in a dense pile the colors grow, and what that costs on a GPU nobody has measured.

### What is proven, and what is not

Read: the two repositories, by agents, and checked where we cite them. Measured by others: three-avbd's times. Not comparable with ours: their bricks have several points per pair and a system of 6 numbers to solve for each, 3 to move and 3 to turn; and an M1 Pro is not our M1. Our guesses: the 40 MB and the 5.6 ms.

## What we take away

- AVBD fits in 8 storage buffers when new kinds of data reuse the buffers there are.
- Launch each color for its own particles, counted on the GPU.
- Remembering contacts is the heaviest part, and for spheres the simplest: one record per pair.
- Particles touching particles with AVBD, at our scale, is ours to find out.

## Open questions

- The user's idea: our particles where they are enough, and AVBD where rigid bodies touch. How do the two meet?
- How many colors a dense pile needs, and what they cost.

## Sources

- [webphysics](https://github.com/jure/webphysics): src/physics/gpu/avbdState.ts, contactRecord.ts, bindingBudget.ts, src/gpuLimits.ts, the cloth demos.
- [three-avbd](https://github.com/sbobyn/three-avbd): src/avbd3d/gpu, src/core, docs/FINDINGS.md, docs/DEFORMABLES_DESIGN.md, docs/USER_GUIDE.md.

## Next step

A mix of our particles and AVBD, where rigid bodies touch: from where we left off, tomorrow.
