# 079 · Engines Made by One Person

*December 3, 2026 · 3 min read*

**In short:** A post listed eight game engines, each made by one person. We checked which ones are open and what they do with physics. Three are worth reading for FORCE, and one engine they use, Jolt, now runs compute shaders on WebGPU.

## The story

**What we wanted.** Someone sent the user [a post by Ramon Santamaria](https://x.com/raysan5/status/2127495878671819124), the author of raylib, that lists eight engines with an editor, each made and kept alive by one developer. The question: which ones are open source, and can we study them or take ideas from them?

**What each one is.** We opened every repository and site. Open means the code is public with a license that lets us read it.

| Engine | Open? | Physics |
| --- | --- | --- |
| [Wicked Engine](https://github.com/turanszkij/WickedEngine) | yes, MIT | Jolt; particles and a fluid on the GPU |
| [Spartan Engine](https://github.com/PanosK92/SpartanEngine) | readable, own license | PhysX; its own cloth; smoke on the GPU |
| [Lumix Engine](https://github.com/nem0/LumixEngine) | yes, MIT | PhysX |
| [Murder](https://github.com/isadorasophia/murder) | yes, MIT | 2D, simple collisions, C# |
| PETAFAB (Sebastian Aaltonen) | a game, not open | clay and fluid on the GPU |
| Detis | no, sold | Jolt |
| Kaigen | no, own license | rigid bodies and joints |
| Degine | not stated | not stated |

Aaltonen's [NoGraphicsAPI](https://github.com/sebbbi/NoGraphicsAPI) is open (MIT), but it is a layer over Vulkan and Metal, not an engine.

**Three worth reading.**

- **Wicked Engine.** Its particles can run as a fluid, *SPH*: each particle works out the density around it from its neighbours. To find neighbours it builds a grid in [three passes](https://github.com/turanszkij/WickedEngine/blob/master/WickedEngine/shaders/emittedparticle_sphcellallocationCS.hlsl): count the particles of each cell; give each cell a range in one long list, taken from a single atomic counter; write each particle into its cell's range. We build ours by counting and a *prefix sum*, a running total that puts the ranges in cell order. Theirs skips the prefix sum, and the ranges land in any order.
- **Spartan Engine.** Rigid bodies come from PhysX at 200 steps a second, but the cloth is its own, on the CPU: Verlet steps, then stretch, bending and tethers solved together: the same three rules as our cloth, on the CPU. Its [smoke solver](https://github.com/PanosK92/SpartanEngine/blob/master/data/shaders/particles_fluid.hlsl) is a grid fluid with every pass explained in the comments. And [its WebGPU page](https://github.com/PanosK92/SpartanEngine/blob/master/docs/webgpu.md) lists what a large engine had to make up for on WebGPU. Its license was MIT and now is its own: free for study, royalties on large sales. We read it; we copy nothing.
- **Aaltonen's [No Graphics API](https://www.sebastianaaltonen.com/blog/no-graphics-api)** (December 2025). Today's GPUs could take a much smaller API: shaders that reach any buffer through a pointer, *bindless*. WebGPU, he writes, has no bindless resources, no 64-bit pointers and no memory mapped for good. PETAFAB, his game, runs a clay and fluid simulation on the GPU that he [presented at GDC in 2018](https://gdcvault.com/play/1025030/Advanced-Graphics-Techniques-Tutorial-GPU) for Claybook.

**The surprise was in Jolt.** Wicked keeps a copy of Jolt, and the copy has shaders. Since [version 5.6](https://github.com/jrouwe/JoltPhysics/blob/master/Docs/ReleaseNotes.md) Jolt simulates [hair on the GPU](https://github.com/jrouwe/JoltPhysics/blob/master/Jolt/Physics/Hair/Hair.h): each hair is a *Cosserat rod*, a chain of short pieces that can also twist; long range attachments, as in our cloth, keep it from stretching; hairs do not collide one by one, they share a grid of average velocities. And on its main branch, in no release yet, those compute shaders [run on WebGPU](https://github.com/jrouwe/JoltPhysics/tree/master/Jolt/Compute/WGPU), and Jolt's samples run in a web page.

### What is proven, and what is not

Opened: the eight repositories or sites, Jolt's release notes and the hair header, Wicked's grid shaders, Spartan's physics and WebGPU pages and the top of its smoke shader, Aaltonen's post. Not opened: the Claybook talk itself, Jolt's WebGPU code. Not tried: running any of them.

## What we take away

- The engines that say what they use for rigid bodies use Jolt or PhysX. What they write themselves, often on the GPU, is particles, fluids, cloth and hair.
- A grid can get its ranges from one atomic counter instead of a prefix sum: one pass less, the cells out of order.
- Jolt has started to move work to the GPU, only hair so far, and to run it on WebGPU: worth watching, since it is the closest a large engine has come to FORCE.
- A license can change: Spartan was MIT. We read sources, and copy only from MIT ones, citing them.

## Open questions

- Is Wicked's atomic counter cheaper than our prefix sum, and does the order of the cells matter for reading memory?
- How does Jolt turn its shaders into WGSL, and does its hair run in Safari?

## Next step

Back to why thin cloths with a surface tangle when they fall on each other.
