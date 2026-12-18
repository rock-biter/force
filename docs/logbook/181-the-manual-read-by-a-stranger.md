# 181 · The Manual Read by a Stranger

*December 18, 2026 · 3 min read*

**In short:** The user asked to go through the whole project for mistakes, and for documentation a stranger could follow. Four AI agents read the manual, the guides, the README and the file that teaches AI agents to use the package, each against the code. The code was right; the pages had fallen behind it in about forty places. All are fixed, and the manual has four new pages.

## The story

**Who reads.** The manual of FORCE, the engine, has a reader in mind: someone who knows JavaScript and three.js and has never used FORCE, nor any physics engine. The user asked for it to be checked as that reader would, and against the code. Four AI agents read it in parallel, one corner each: the reference pages of every class, the pages on how the engine works, the pages on drawing, and the rest. The rest is the README, the WebGPU guides, and the *skill*: a file shipped in the npm package that an AI coding agent reads before it writes code with FORCE. Each agent was told to open the code for every claim, and to say what it had checked and what it only suspected.

**What they found.** The tests, the types and the linter passed: the engine does what its own comments say. The pages did not always say the same. Three kinds of fault came back.

- *Code that breaks for whoever copies it.* The world keeps each rigid body as a row of 24 numbers in a GPU buffer, and one of them says its shape: 0 a box, 1 a ball, 2 a capsule, 3 or more a convex hull, below 0 a body of several parts. The three.js page drew the boxes by scaling every body's box by `1 − shape`: 1 for a box, 0 for a ball, so a ball's box shrank to nothing. Right when there were only those two; since capsules, it gave −1, and every capsule got a box drawn over it, turned inside out. And the skill called `world.update(seconds)` with a `seconds` it never made, next to a comment an agent would read as "the time of the frame". `update` wants the time since the last frame, and runs at most 4 steps of 1/60 s for it: given the time since the page opened, it would run 4 at every frame.
- *Pages the engine had overtaken.* "A world has no hand yet": `world.grab`, which drags a cloth with the pointer, has been there for weeks. "A shader that writes the ground's heights is not built yet": it is. "Babylon.js and TypeGPU to come": they have pages. Number 21 of a body's row, "not used yet": it holds its material.
- *Pages that disagree with each other.* A step is cut into *substeps*, smaller steps that miss fewer contacts. How many do the bodies take in a world made to hold particles, before any particle comes in? One page said 3, another 2. The code says 2.

**What was missing.** Convex hulls and bodies of several parts had pages on how they collide, but no page listing what their classes take and give. Whole features were explained only in tables of options: the ground with hills, materials, gravity, ropes and cloths. Four pages are new: the reference of `Hull` and `Compound`, and three pages that start from an example. Walls and the ground start from a glass box of sand. Ropes and cloths start from a string of beads. Materials and gravity start from a rubber ball and an ice cube.

**What a stranger trips on.** The worst was not a wrong number. It was the project's own past in the pages: a hundred references to logbook chapters, decisions and old versions, "up to 0.2.2 it did this". To us they are memory; to a new reader, noise in a language they do not speak. The pages on how the engine works now say how it works, and point to a chapter only as a source. Getting started now has the loop that runs at every frame, with where its seconds come from: `requestAnimationFrame` gives milliseconds since the page opened, not seconds since the last frame.

**Run, not only read.** The three.js page was the only page on drawing with no live example of its own, and its code had never run. Now it has one, built from the page's code: particles, boxes, balls and capsules, and a cloth. Five loads in Chrome, no error, and the capsules are no longer boxes. It found one more thing. The page draws every particle as a sphere, and a cloth as a surface through its particles; together, the spheres cover the cloth. The page now says so.

## What we take away

- A test checks the code against itself. Only a reader checks the pages against the code.
- A formula that is right for the cases that exist when it is written waits for the next case. `1 − shape` waited for capsules.
- History belongs in the logbook. A manual that tells how things used to be makes the reader learn two engines.
- The skill ships in the package, so its mistakes ship too: it is code, and is reviewed as code.

## Open questions

- The pages on drawing with WebGPU alone, Babylon.js and vgpu, a small WebGPU library, have cloth code that has never run.
- The package exports two types, `HullFace` and `HullEdge`, that describe parts of a hull it keeps to itself: keep them or take them out?

## Next step

The edges of a mesh under a crate. This chapter was written on a branch of its own, as 176, while chapters 176 to 180 built meshes that do not move on `dev`; it took the number 181 when the two were joined.
