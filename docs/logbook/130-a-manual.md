# 130 · A Manual

*December 7, 2026 · 4 min read*

**In short:** FORCE has a manual: 23 pages on the website, with a table of contents and a search. They explain how to use the package, how to draw what it simulates, how a step of the simulation works inside, and the whole API. Demos and six small live examples run inside the pages, and 13 drawings explain the hardest ideas. An AI coding agent gets its own way in: a skill, and the manual as plain text.

## The story

**What the user asked.** Version 0.2.0 was on npm, and nobody could learn it but by reading the code of the demos. Before moving the last demos to the package, the user asked for documentation, laid out like that of three.js:
- the table of contents on the left, in groups, with a search;
- pages that explain how the engine works, step by step;
- demos and small examples with settings to try;
- drawings where an idea is hard to say in words;
- *skills* for AI coding agents, which today write much of the code that uses a library.

**The pages.** They are markdown files in `docs/manual/`, readable on GitHub as they are, and shown by the website at `/docs/`. The table of contents has five groups:
- **Start**: what FORCE is, and a first world.
- **Rendering**: what any renderer reads from the engine's buffers, then a page for each library. Only three.js today; Babylon.js, WebGPU directly, TypeGPU and PixiJS 3D are to come, as the user asked.
- **How the engine works**: eight pages. The life of a world, from `new` to `init` (the start) and `clear`. A step pass by pass, a *pass* being one launch of a shader over every particle or body. The cells of space that tell which particles are near. Contacts, springs, rigid bodies, particles meeting bodies, and what to change when a scene misbehaves.
- **API**: a page for each class or group of exports.
- **For agents**: the skill.

In a page, a link to a demo whose markdown title, the quoted word after the address, is `"demo"` becomes the demo itself, started by a click: a page that ran every scene it shows at once would be slow. The title `"live"` does the same with one of six small examples made for the manual, each with a few settings, as in three.js's documentation:
- a first world;
- how much a rope gives;
- the 4, 8 or 12 springs of each particle of a cloth;
- friction in a pile;
- rigid crates and balls;
- a point that pulls.

The code is colored as in an editor, by Shiki, the library behind the `</> code` button of chapter 128.

**Who wrote them.** Two AI agents, run by Claude for this step, wrote the pages at the same time, each reading the code and the decisions. One wrote the pages on how the engine works, with their drawings; the other the practical pages and the API. Meanwhile Claude built the website, the live examples and the skill, and drew the springs of a cloth for its page. A third agent, with no context, then checked every number and name of their pages against the code.

It found 16 mistakes, now put right. The worst three:
- A page said that the buffers of the particles survive `clear`; they are made anew at every `init`.
- Several pages said that two rigid bodies that touch never get the same *color*: the bodies of one color are solved at the same moment, so two that touch should not share one. Two rounds of choosing colors do not guarantee it, as [chapter 104](./104-a-wall-and-a-ball.md) had already found reading the code.
- One page said friction across a contact holds each of the two sideways directions on its own; the code puts one limit, the friction times the push, on the sideways force as a whole.

It also confirmed every default, every constant and the order of the passes. Checked in a browser: the whole program of the three.js page runs as it is copied, the 23 pages open with no error, and a script found no link that leads nowhere.

**For agents.** A skill is a short file an agent reads when the task calls for it. `skills/force-gpu/SKILL.md` gives the shape of every program, and ten rules that break a scene when missed: among them, one GPU device for the world and the renderer, and everything given before the start. It also says how to draw from the buffers, and what to change when a scene looks wrong. It is in the repository now, and in the npm package from the next version. At every build the website also writes `llms.txt`, the list of the manual's pages with links to their markdown, in the format of the [llms.txt proposal](https://llmstxt.org/), and `llms-full.txt`, the whole manual in one file. The second is not part of the proposal.

**What writing it found.** Saying exactly what the engine does turned up what it does oddly. One was fixed: a world of particles alone made the browser warn in the console, since the rigid bodies ran their passes over no body at all. The others are left for the user to decide:
- `body.reshape` on a body that moves puts it back where it was last placed.
- Some mistakes, such as a bad shape given to `reshape`, throw only at the next step.
- A world made with the `particles` option and given none runs its bodies with 3 substeps, the slices a step is cut into, where the world says 2.
- A body that was asleep, put somewhere new, may fall asleep again at once. This was read in the code, not run.
- The grid where particles find the rigid bodies keeps the old scene for the first step after `init`.
- The comment at the top of the bodies' shader lists their passes in an old order.

Chapter 129 had a mistake of its own, now corrected: in that grid, the box of a body is a particle's diameter wider, not a radius.

## What we take away

- Writing down what the code does is a review of the code.
- A page that copies a program must have run it: the three.js program was run as written.
- What an agent reads should be written for an agent: short, exact, and with the mistakes named.

## Next step

The hand that grabs, which takes hold of a net or a cloth under the pointer: the next piece the engine needs to move the curtains and the nets onto the package.
