# 078 · A Surface for Each Cloth

*November 30, 2026 · 2 min read*

**In short:** A net held by its corners catches a pile of cloths. With a surface on every cloth the pile is not stable, so between cloths we keep the spheres. The surface stays for a cloth that holds up loose particles, and each cloth has a switch for it.

## The story

**What we wanted.** [The surface of a cloth](./077-the-surface-of-a-cloth.md) was made for grains: a loose particle on a cloth is pushed along the cloth's *normal*, the direction that leaves it, and slides. The same push between two cloths was left open: 6 thin cloths in a pile held, 12 tangled. The user asked for the scene that needs both: a net that catches a pile of cloths.

**The page.** [A net that catches cloths](../../examples/net-cloths/index.html): 8 cloths of 24 by 24 particles fall on a net of 44 by 44, held level by its 4 corners at 3.5 m. The hand drags a cloth out from under the others, or off the net. A slider makes the net up to 4 times finer, as on the page of the net.

**One switch for all was not enough.** Until here the surface was on or off for the whole page. On this page the user wanted to try each mix, so every cloth got a switch of its own. It took no new buffer: the table that tells the shader where each cloth starts and how large it is had a number to spare, and now it says whether the cloth has a surface. A cloth with the surface off gets no normal, a vector of zero length, and that is how the shader that pushes knows.

**What a cloth without a surface is.** To a cloth with a surface, the particles of one without are grains: each rests its own radius and half the cloth's thickness from the middle of the cloth under it. Between two cloths without a surface nothing changes: spheres pushed between centers, each keeping [the side it came from](./075-which-side-you-came-from.md).

**The verdict.** The user tried both entries of the menu "surface of" on the page.

- **Every cloth:** not stable. Whether it is the tangle of chapter 077 again we have not checked, and its cause is still not known.
- **The net only:** it works. The cloths pile up on the net, and can be dragged out.

So the page starts with the net only. But one page is one case: a net held by its corners, 8 cloths. We do not know that the mix works everywhere, and the user did not make a rule of it.

**What the user decided.** Two things we do know. Between cloths, spheres are the most stable way, above all when many cloths collide and are moved and pushed by other things. Under loose particles, the blended normal is the best and stable way, and a finer net can be added to it. That one has a price the user saw on the page: a finer net is more elastic and gives way more.

### What is proven, and what is not

Seen by the user on the page, in Chrome on this Mac: the two verdicts above, and the finer net that gives way more. Not measured: how much more it gives way, how unstable "every cloth" is, and with how many cloths it starts. Not tried: Safari, a phone, and what the switch costs, which should be nothing, since the normals of a cloth without a surface are not worked out.

## What we take away

- Between cloths, spheres; under loose particles, the blended normal, and a finer net if it helps ([decision 048](../decisions/048-spheres-between-cloths.md)).
- A cloth without a surface is a set of grains to one that has it, so the two kinds mix with no rule of their own.
- A spare number in a table that is already on the GPU is cheaper than a new buffer: we are still at 8 storage buffers.
- A push that works for a grain on a cloth does not have to work for a cloth on a cloth.
- A mix that works on one page is a case, not a rule.

## Open questions

- Why do cloths with a surface tangle when they lie on each other?
- Where does the mix of the page, normal below and spheres above, hold?
- Why does a finer net give way more?
- Would a surface help a cloth against itself?
- What does the pass that works out the normals cost? Does it all run in Safari and on a phone?

## Next step

Why thin cloths with a surface tangle when they fall on each other.
