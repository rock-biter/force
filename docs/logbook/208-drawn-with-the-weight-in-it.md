# 208 · Drawn With the Weight in It

*January 2, 2027 · 4 min read*

**In short:** How one gets to a character with soft parts: bones, flesh, weight and skin, tried on a mannequin that one moves by hand. It took nothing new in the engine. The difficult one was the weight: whoever draws a body draws it with gravity already in it, and a simulation adds gravity a second time.

## The story

**The question.** The user had sent [a video](https://x.com/1w7g0/status/2138094573557780555) in which a character moves and its soft parts follow, and asked how one gets there. Characters in games need it: a belly, a cheek, the flesh of an arm. Our first try was a bulldog with soft lips, and it is where we learned the method. But the user wanted a human body, so the method moved to [a mannequin](https://rock-biter.github.io/force/mannequin/): a bust that does nothing by itself. One takes it with the pointer, moves it and turns it, and what is soft in it follows.

**Bones and flesh.** What does not bend, the trunk, is a *kinematic* body: the page says where it is, with `moveTo` and the [`turnTo` of the step before](./207-a-table-that-turns.md), and nothing pushes it. Each soft part is a [soft body](../topics/soft-body.md) whose shape is a closed surface. It goes on for 3 cm inside the trunk, like a root, and the root is what is held, with [`pin`](./202-a-jelly-on-a-crate.md). Its stiffness is 3 kPa, kilopascals: a tenth of a jelly's.

**It hung twice.** A sculptor draws a body as it stands, so its soft parts hang in the drawing already. We gave the engine that shape as the one with no weight, and gravity pulled it down again, by 2 cm. What we needed was the shape the flesh would have in space, which nobody has ever drawn.

It can be found by trying. Let the flesh hang, and see how far each point ends from the drawing. Move the starting shape the other way by 8 tenths of that, since the whole of it goes too far. Then again, from the new shape:

| round | 1 | 2 | 3 | 4 | 5 | 6 |
| --- | --- | --- | --- | --- | --- | --- |
| how far off the farthest point is, in mm | 21.2 | 6.1 | 2.3 | 2.0 | 1.6 | 0.5 |

The page does this once, while it loads: 2.6 seconds. Then we looked for who else does this, and found hearts. A scan shows a heart with blood in it, stretched, and whoever simulates one needs it empty. They find it by these same rounds, called *Sellier's method*, and know its fault too: with a load too large for the stiffness, it may never settle.

**One skin.** What is seen is a single mesh, as in any animated character. Each of its points has two places, one if it went with the trunk and one if it went with the flesh, and a number that a script gave it says how much to take of each, from 0 to 1. The number starts to grow where the flesh is held: there the two places are the same, so no seam shows. The vertex shader reads both from the engine's buffers, and nothing comes back to the CPU.

**A checkerboard that tells the truth.** The skin is drawn with a checkerboard, to show how it stretches. That works only if its squares are square to begin with. To draw them, the skin must be laid flat, like a tailor's pattern, and something round does not lie flat without being pulled. So a script of ours does it with the method of Liu and others (2008): it turns each triangle to fit its neighbours and keeps it as close as it can to its true shape.

**Does it behave?** With a jerk of 10 cm upward the flesh stays up to 39 mm behind, then swings nearly four times a second. Shaken hard for 3 seconds, it comes back within 1.5 mm of where it was. A frame lasts 16.7 ms, and the simulation takes about 5 of them in Chrome on a Mac M1. The user tried it on an iPhone too, and it works well; there we measured nothing.

One limit shows through. The flesh is made of cubes of 1.8 cm, and the engine works out where it goes 120 times a second. Each time it should not go farther than one cube: 1.8 cm, 120 times, is 2.16 meters a second. So the mannequin follows the pointer at 2.1 at most, and a quick hand leaves it behind.

## What we take away

- A character with soft parts is four things: bones that the page moves, flesh that a bone holds, the shape of the flesh with no weight, one skin over both.
- What an artist draws has gravity in it. A simulation wants the shape without.
- When an answer cannot be computed but can be checked: try, see how far off it is, correct most of it, and again.
- Before reading a stretch on a checkerboard, make sure that its squares are square.

## Open questions

- Should the engine find the shape with no weight by itself? Today the page does it, in about 60 lines.
- A soft body has one stiffness everywhere: no firmer flesh near the bone, and no skin that pulls when it is taut.
- The demo is still in the works: it is linked here, and not yet among the others.

## Sources

- [The post with the video](https://x.com/1w7g0/status/2138094573557780555): "FEM soft tissue sims for my characters. Offline for now".
- [Reconstructing relaxed configurations in elastic bodies](https://arxiv.org/abs/2312.11477), N. A. Barnafi, F. Regazzoni, D. Riccobelli, 2023: hearts with no load, Sellier's method and its limits. Read in part.
- [A Local/Global Approach to Mesh Parameterization](https://www.cs.jhu.edu/~misha/ReadingSeminar/Papers/Liu08.pdf), L. Liu and others, 2008: a mesh laid flat. Read in part.
- [MakeHuman](https://github.com/makehumancommunity/makehuman): the body the mannequin is made from, in the public domain (CC0).
- The code: [the rounds](../../examples/kit/flesh.ts), [the skin](../../examples/kit/flesh-view.ts) and [the skin laid flat](../../examples/kit/model/flatten.mjs).

## Next step

Version 0.24.1, with the cures of the joints and bodies that turn.
