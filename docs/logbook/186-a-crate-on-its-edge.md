# 186 · A Crate on Its Edge

*December 18, 2026 · 3 min read*

**In short:** Two things left open on the edges of a mesh, for rigid bodies. A body of several parts now feels them under each of its parts. And a crate that lands on one of its own edges across a rail is now held where the two edges cross: before, it sank into the rail, and from 3 m it ended half a meter inside a roof.

## The story

**Where we were.** A *mesh* is the triangles of a level. Since [chapter 182](./182-a-crate-on-the-edge-of-a-table.md) the edges of a mesh that count, its rim and its ridges, push the faces of a crate or of a convex hull they are under: a crate rests with a third of it over the edge of a table. Two cases were left. A *compound*, a body made of several shapes held together, a table with four legs, met a mesh with 8 of its points only. And an edge of the body against an edge of the mesh was not looked at.

**The parts.** The first was short. The parts of a compound are boxes and hulls, each with faces of its own, and the code that tries the edges of a mesh against a box takes where the box is and how it is turned. So each part is given to it where it is in the world, and what comes back, a point of the part, is written as a point of the whole body. A plank made of two boxes side by side now rests with 30 cm over the edge of a table, and across a rail, as the crate did; with the mesh's edges not marked it tips off and falls through, as before.

**Is the second needed?** Before building, a scene: a crate 1 m long and 50 cm square, turned 45 degrees about its length, let go across a rail. It has no face over the rail: the rail's edge goes in under one of the two lower faces and out under the other. What the code did was choose one, and push along it, at 45 degrees.

| the lowest the crate's middle got, m | let go 5 cm over a rail | dropped 1 m onto the ridge of a roof | dropped 3 m onto it |
| --- | --- | --- | --- |
| before | 1.19 | 1.08 | 0.75, and it stayed there |
| now | 1.353 | 1.353 | 1.353 |

Flat on the rail the crate's middle is at 1.25 m, and on its edge at 1.354: the rail's top and half the diagonal of a square of 50 cm. So "1.19" is a crate 6 cm lower than it lies when flat, turning as it sinks until a face comes level; it took 2 s to come back out. From 3 m it ended half a meter down, astride the ridge and inside the roof. Needed.

**The cure.** Two convex things touch where they are least in each other, measured along every direction they could be parted: out of each face, and across each pair of edges, one of each. That is the test FORCE has for two crates ([decision 053](../decisions/053-rigid-bodies-as-blocks-after-the-particles.md)), called separating axes. For an edge of a mesh and a box it is six directions: the box's three faces, and across the mesh's edge and each of the three ways the box's edges run. If a crossing is the best, the contact is one point, where the two edges are nearest, and the push is across both. Otherwise the face code of chapter 182 goes on as it was.

Now the crate at 45 degrees stays on its edge, at 1.353 m, on a rail and on the ridge of a roof, from all three heights; at 30 degrees it falls flat, at 1.25, after going down to 1.238 on the way.

**What a reviewer and harder scenes found.** An agent with no context read the code and doubted the rule for "a face is better": it measured a face over the whole edge of the mesh, so the answer would change with how a level is cut in triangles. So the same rail was cut in 40 short edges, and three things broke. First, a crate laid flat on it, no edge of its own involved, tipped off: chapter 182's fault, not this one's. Twenty ends of edges were under the crate, a set of contacts holds 8, and the first 8 found were all on one side of the rail. Now, in a set that is full, of the two points nearest each other one is left out. Second, a crate dropped on its edge slid along the rail and off its end: the short pieces beside the crossing each lay under one face and pushed along it, aslant. Now a face is asked only if the edge runs along it, rising less than 2 cm over the length of the box; an edge that leans is measured as a line, however short the piece at hand, and a piece the crossing is not on pushes nothing. Third, the plank of two boxes was thrown. Its contacts were found as each box sees them, and turned to how the whole body sees them afterwards: a contact that had taken the place of another in a full set was not turned. Now each is written as the body sees it at once.

120 scenes give what arithmetic gives: a crate and a plank of two boxes, on the ridge of a roof and on rails of 5 and 20 cm, whole and cut in 40 and 41 pieces, at angles from 0 to 45 degrees, let go and dropped from 1 and 3 m. So in Chrome 160 and in Safari 26.3.1, but for one case below; the 25 scenes of chapter 182 give the numbers they gave, and so do the hills. 1000 crates on a rough mesh take 1.4 times a wall, before and after.

**Left as it is.** An edge of a mesh that runs right under the seam between two parts of a compound is felt by neither: for each it is along the rim of a face, which chapter 182 taught the code to leave alone. A plank of two boxes laid with its seam on the ridge of a roof sinks until its points hold it, half a meter down.

**Found on the way.** A rail 20 cm wide given a `thickness` of 1 m threw the crate off: a corner beside the rail is "within a meter behind" its far side. A thickness is for a floor, and must be less than the thinnest solid thing of the mesh. The manual now says so.

## What we take away

- A scene before the code said whether the code was worth writing, and gave the numbers to beat. A harder scene after it found three faults the first ones could not: cut the same level finer and run it all again.
- "Sinks a little and recovers" at one speed is "goes through" at another.
- The test for an edge against an edge was already in the engine, for two crates. A mesh's edge is the smallest convex thing there is.

## Open questions

- Hulls on their edges are not done ([decision 127](../decisions/127-an-edge-of-a-box-against-an-edge-of-a-mesh.md), proposed), nor the seam of a compound over an edge.
- A crate balanced on its edge stays there for good: nothing tips it, and nothing was tried to.

## Next step

With the user: the planes kept for a substep, for particles ([chapter 185](./185-five-questions-a-substep.md)), or the next shape.
