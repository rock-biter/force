# 193 · A Bridge over a Valley

*December 19, 2026 · 2 min read*

**In short:** A second demo of meshes, `examples/bridge`: a bridge made with three.js stands over a valley of hills, and sand, tables, chairs, cups and crates fall on it. It shows in one page what the last days built and no page showed: a mesh beside a ground with hills, and bodies of several parts on both.

## The story

**Where we were.** A *mesh* is a surface of triangles that does not move; a *ground with hills* is a grid of heights; a *compound* is one rigid body made of several parts, a table as a top and four legs. The one demo with a mesh, a knot with sand on it, has neither hills nor compounds. A mesh beside hills ([chapter 179](./179-a-bridge-over-hills.md)), compounds on the edges of a mesh ([chapter 186](./186-a-crate-on-its-edge.md)) and how a compound stands on either ([chapters 189](./189-two-cures-built.md) to [192](./192-legs-on-a-mesh.md)) were tried on pages made to measure them and then thrown away: the bridge of chapter 179 was one. The user, thinking of a new version of the package with meshes in it, asked where the demos of those things were. There were none.

**The scene.** The valley is a `Ground`, 32 m wide with a height every half meter: two banks 3 m high and low bumps between them. The bridge is a `Mesh`: boxes of three.js joined into one geometry, a deck 18 m long in two halves with a gap of 1.4 m in the middle, a low parapet on each side, a pier under each half. The same geometry is drawn and given to the engine. Over the deck, 20 000 particles and 40 bodies: 16 tables, chairs and cups, each a `Compound`, among crates, balls and capsules.

**What it shows.** The sand heaps on the deck, held by the parapets, runs through the gap and piles in the valley around the piers. The bodies are let go nearly upright, so most tables land on their legs; what goes over the side falls to the hills. Every demo has a yellow ball that follows the pointer and pushes what it meets; here it must know how high to be, and the page gives it one function, the height of the deck over the deck and of the ground elsewhere.

**What it took.** No change to the engine: the page is written with what the package gives, as its user would. It is on the page of the demos with its picture, and the page of the manual on meshes links it.

Looked at in Chrome 160 on the Mac, with a mouse and with the touch of a finger simulated by the browser: not in Safari, and not on a phone.

## What we take away

- What is measured on a page that is thrown away does not exist for who comes to the site.
- A demo that joins three features is a first look at whether they hold together: here nothing was measured.

## Open questions

- The demo on a phone and in Safari.
- Convex hulls, cloths and ropes on a mesh have no demo.

## Next step

With the user: a version of the package with meshes, after a look at the demos on a phone.
