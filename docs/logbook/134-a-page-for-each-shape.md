# 134 · A Page for Each Shape

*December 7, 2026 · 2 min read*

**In short:** The manual has a group of its own for the shapes of rigid bodies, one page each: boxes, balls and capsules, with a drawing of how each meets the others and a live example of capsules. An agent checked the pages against the code: one sentence was wrong.

## The story

**What the user asked.** Pages in the manual for capsules, then, rightly: a page for each shape, since convex hulls, compounds and meshes will come ([decision 091](../decisions/091-the-order-of-new-shapes.md)). The group is called "Rigid body shapes", as the user named it, between how the engine works and the API.

**What a page says.** Each shape the same way: how it is given, as a three.js geometry; how heavy it is and how hard to turn; how it meets the others; how it rolls; how a particle leaves it; how it is drawn from the buffer. The page about rigid bodies keeps what is common to all of them, and points to the shapes. Three drawings, in the style of the manual, show how each finds its contacts:
- two boxes, apart along one of 15 directions, face on face with up to 8 points, edge on edge with one;
- a ball against a ball, a box and the ground;
- a capsule's core and radius, and a capsule half past the edge of a crate, with a contact at its end and one at the edge.

A new live example drops capsules in a box, with their radius, their length and their rolling to change.

**Checked against the code.** An agent with no context took every claim of the three pages to the code and confirmed about 52, the arithmetic included. One was wrong: a capsule of length 0 meets things as a ball, but rolls as a capsule, braked only about its own axis. Three were loose: a box lying flat touches a wall with all 8 corners if it is thinner than the 10 cm margin within which contacts are made; a ball's direction of contact is found once a step, not at every substep. Two were missing: a particle of a cloth with a thickness leaves a body along the cloth's normal, and a capsule gets two contacts on a face only within about 25 degrees of it. All put right.

**The version.** The README, the manual and the skill name the next version, 0.2.1, the user's choice: capsules, the hand that grabs and the cloth's thickness come with it.

## What we take away

- A group for the shapes leaves room for those to come, one page each.
- A page checked claim by claim against the code finds what a reread does not.

## Next step

The user releases 0.2.1; then convex hulls, studied together before they are built.
