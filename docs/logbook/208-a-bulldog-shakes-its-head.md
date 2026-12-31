# 208 · A Bulldog Shakes Its Head

*December 31, 2026 · 5 min read*

**In short:** The user asked how one gets to a character with soft parts, like the one of a video. We made one: a bulldog, whose lips swing, hang and flatten on a glass. It took four things, bones, flesh, weight and skin, and nothing new in the engine. The hard one was the weight: a model is drawn with its soft parts hanging already.

## The story

**The video.** In [that post](https://x.com/1w7g0/status/2138094573557780555) the chest of a character leans, shakes and is pressed by glass, and its soft parts follow, with a checkerboard on the skin to show how it stretches. It was worked out offline, its author says, to be made light enough for a game later. We wanted the same trials worked out while one watches. Its model is the author's, so we needed one of ours, with a part that is really soft. Who has the softest face of all? A bulldog. Its lips are two flaps of flesh, sewn to the skull at the top and free at the bottom.

**The model.** The head is made as shapes are in GLSL raymarching, a *signed distance field*: ellipsoids and tubes melted together, in [a file](../../examples/bulldog/model/sculpt.ts) of 260 lines. A script turns it into a mesh, Blender makes that lighter, and another script lays the skin flat for the checks. Blender's own way of flattening squashed the top of the head, and squares that are not square say nothing about how a skin stretches. We wrote the one of Liu and others (2008), which keeps each triangle as close as it can to its true shape.

**Bones and flesh.** The head and the chest are two bodies that the page moves, with `moveTo` and the [`turnTo` of the step before](./207-a-table-that-turns.md). Each lip is a soft body given as a closed surface, whose upper part goes on into the skull. Its stiffness is 10 kPa, kilopascals: a third of a jelly's. The skull holds it there, with [`pin`](./202-a-jelly-on-a-crate.md). That was all: the head shook, and the lips went the other way.

**It hung twice.** They were also 5 cm too long. A sculptor draws a dog as it stands, so gravity is in the drawing already. We gave the engine that shape as the one with no weight, and gravity pulled it down again. What we needed was the lip as it would be in space, which nobody has ever drawn.

It can be found by trying. Let the lip hang, and see how far each point ends from the drawing. Move the starting shape almost as much the other way: 8 parts in 10, since the whole of it goes too far. Again:

| round | the farthest point is off by |
| --- | --- |
| 1 | 48.4 mm |
| 2 | 12.3 mm |
| 3 | 2.1 mm |
| 4 | 0.6 mm |

Two seconds, before the first picture. Then we looked for who else does this, and found hearts. A scan shows a heart with blood in it, stretched, and doctors who simulate one need it empty. They find it by the same rounds, called *Sellier's method*, and know its fault as well: with a load too large for the stiffness it may not end. Our lips at 6 kPa, softer, were still 3.8 mm off after ten rounds.

At first the search failed at anything under 10 kPa, and that was our own fault. Which part of the lip is held by the skull is decided on the starting shape, and that shape moves at each round: at the border, a point was held in one round and free in the next. Now the skull holds what is within 2 cm of it too.

**One skin.** The dog is a single mesh. Each of its points has a place by the bones, as in any animated character, and one by the soft body, and is drawn between the two by a number painted on it: 0 on the skull, 1 on the lip. The number begins to grow where the skull holds the lip, and there the two places are the same: no seam. Farther on they part, up to 17 cm at the hardest shake, and the skin between is stretched, as at an elbow. The vertex shader reads both from the engine's buffers, so nothing comes back to the CPU.

**The trials.** Shaking the head, looking down with three hops, glass from the front and from the sides, two glass arms that squeeze, upside down. After each one the lips are back within 3 mm of where they started, at 10 kPa. Pressed on the glass, the skin goes into it by 5.5 mm as it arrives, and 4.3 after. A step takes about 4 ms in Chrome on a Mac M1, where a frame lasts 16.7.

One went wrong: at 6 kPa, after the two arms, a lip stayed stuck, 23 cm from its place. The slider of the demo now goes no lower than 8.

**The recipe.** What we learned is a page of the manual, [a character with soft parts](../manual/soft-characters.md), four pieces of code to copy. The first draft was missing one line, the one that puts the shape we had looked for into the world. A reader who knew nothing of the project found that, and that the skeleton of a model has turns of its own already in the drawing. The code of the page now runs, on two bones moved by an animation of three.js: what is held stays on its bone to a hundredth of a millimeter.

## What we take away

- A character with soft parts is four things: bones that the page moves, flesh that a bone holds, the shape of the flesh with no weight, one skin over both.
- What an artist draws has gravity in it. A simulation wants the shape without.
- When the answer cannot be computed, but can be checked, try, see how far off it is, and correct. Not all the way: 8 parts in 10.
- To see if a skin stretches, first make sure that the squares are square.
- A recipe is tested by running it as it is written, not the program it was taken from.

## Open questions

- Should the engine find the shape with no weight by itself? Today it is about 60 lines in the page. To decide with the user.
- One stiffness for the whole body: no firmer flesh near the bone, and no skin that pulls when it is taut.
- Why the lip stays stuck at 6 kPa. We only stay away from it.
- On an iPhone it was not tried. In Safari the simulation is right, but the picture was not looked at.

## Sources

- [The post with the video](https://x.com/1w7g0/status/2138094573557780555): "FEM soft tissue sims for my characters. Offline for now".
- [Reconstructing relaxed configurations in elastic bodies](https://arxiv.org/abs/2312.11477), N. A. Barnafi, F. Regazzoni, D. Riccobelli, 2023: hearts with no load, Sellier's method and its limits. Read in part.
- [A Local/Global Approach to Mesh Parameterization](https://www.cs.jhu.edu/~misha/ReadingSeminar/Papers/Liu08.pdf), L. Liu and others, 2008: a mesh laid flat, each triangle as rigid as possible. Read in part.
- The code: [the demo](../../examples/bulldog/), [the model](../../examples/bulldog/model/).

## Next step

The user looks at the bulldog, then a character of their own, or another demo.
