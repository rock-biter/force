# 131 · On a mesh a compound chooses its points by how near the mesh they are

*Accepted · December 19, 2026 · Proposed by Claude; the user asked for the next step after the ridges, this was the one named, and the user accepted it as built ([chapter 192](../logbook/192-legs-on-a-mesh.md))*

**Decision:** on a mesh that does not move, a compound will choose its 8 points by how far each is from the face of the mesh it is nearest to, asked within 3 cm of the point; a point with no face that near is judged by its height, after all those that have one. This carries [decision 129](./129-a-compound-met-part-by-part.md) from the hills to the mesh.

## Why

A compound gives a mesh 8 points of all its parts, and chose them by height: the lowest, then the outermost of those about as low. A beam with 15 legs on a mesh of bumps had a leg in a hollow as its lowest, and the legs on the bumps sank 105 mm ([chapter 188](../logbook/188-two-shortcuts-weighed.md)). Now each point of each part asks the mesh what it touches as a sphere of 3 cm (`groundGap` in `bodies-ground.wgsl`), once, and is ranked by the gap. The same beam: 0 mm, at rest, in Chrome 160 and Safari 26.3.1.

Asked within 10 cm, the reach a body has, the question cost one such beam on a mesh of 820 000 triangles 3.7 ms a step, over the 4.7 it took. Within 3 cm, nothing that can be told: 4.7. And 200 of them took less than before, 39 ms a step while they land where they took 44 in Chrome, 44 where they took 96 after 10 s in Safari: beams that stand on their legs go to sleep, in Safari 118 of 200 after 10 s where 36 did.

## Not chosen

- **One question a part, and its plane for all the points of the part:** fewer walks of the tree, but a part on bumps is over many faces.
- **Only the lowest corners of each part:** a mesh may be a wall or a roof.
- **Asking within the reach of the body, 10 cm:** nearly twice the step of a compound of 16 parts.

## Consequences

- A compound that falls faster than 3 cm a step, 1.8 m/s, chooses by height in the step before it lands, and by the mesh from the next: dropped from 2 and from 5 m the beam ends as when let down.
- 3 cm is in meters, as the other distances of the engine are: a world of things a centimeter wide would ask too far.
- A compound of more than 128 points asks again for those past the first 128.
- In a world with hills and a mesh a point is judged by the nearer of the two.

## Revisit if

A compound on a mesh sinks or rocks where the same on hills rests, or its step on a fine mesh is to be made cheaper: the edges of the mesh against each part are most of it.
