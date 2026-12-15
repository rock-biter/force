# 146 · Sand on Hills

*December 15, 2026 · 4 min read*

**In short:** Particles meet a ground with hills: `new Ground({ heights, rows, columns, size })`, a grid of heights in a texture, cut into the triangles three.js draws. A particle rests on a slope, in a valley, by a ridge, where the arithmetic says, in Chrome and in Safari. Two faults found by measuring: what was pushed up from under the ground left like a rocket, and a heap sank into it by millimeters. A step costs 5 to 50% more, not well measured. Rigid bodies do not meet it yet.

## The story

**What we built.** [Decisions 104 to 106](../decisions/104-a-ground-with-hills-as-a-grid-of-heights.md) said how. The heights go in a texture, since our shaders have no buffer to spare: a small page first showed, on the user's iPhone too, that a compute shader, the kind that works out numbers and draws nothing, reads such a texture ([decision 105](../decisions/105-heights-in-a-texture.md)). Then the ground itself. Each particle finds the squares of the grid its shadow falls on, 3 along each way at most, which is enough while a square is no narrower than the particle's radius, and for each of their triangles the point nearest to its center. If that point is nearer than its radius, it is pushed away from it. This is written once, in a file of shader code added to the shaders that meet the floor today: the *rounds* that push particles apart, the *levels* that say how deep in a pile a particle is, and the shader that ends each of the small steps a step is cut into, and gives the bounce. A world with no hills gets another file in its place, with functions of the same names that find nothing: its shaders read no texture, and cost what they did.

**One particle at a time.** A page that draws nothing and only reads numbers back put one particle in each place where the idea could fail, and compared with the arithmetic:

| Where | What should be | What was |
| --- | --- | --- |
| a slope of 20°, friction 1 | stays, a radius from the slope | stays, 0.1000 m from it |
| the same with no friction | slides 6.71 m down the slope in 2 s | 6.74 m |
| a valley, both slopes at 45° | touches both: its center 0.1414 m over the bottom | 0.1414 m |
| the left slope of a roof, 6 cm from the top | a radius from its own slope, not pushed by the other | 0.1000 m, not moved |
| a level ground of squares of 20 cm, sent across with no friction | its way and its height kept over the seams | after 6 m: a radius over the ground, the same speed, 2 m/s along and 0.3 across |
| a bounce of 0.8 from 1 m | back to 0.64 m | 0.61 m: 4% short, as our particles are off a level floor ([chapter 140](./140-a-marble-on-a-floor.md)) |

The row of the seams is the *ghost collision* of [chapter 145](./145-a-ground-with-hills.md): a thing that slides over the edge two flat triangles share can be pushed aside by it, as by a corner. Here an edge pushes only where the ground folds as a ridge, by more than 5°. The same page gave the same numbers in Safari.

**A rocket.** A particle 2 m under the ground was put back on it, as decided: what is under a grid of heights is inside it. And left at 12 m/s. Our particles read their speed from how far they moved in a small step, and a jump of 2 m in a 120th of a second reads as 240 m/s, cut to the most a particle may go: those 12 m/s. Now the shader that ends a small step knows a particle that began under the ground, and takes away the part of its speed that goes out of it: the jump is a place given, not a way travelled.

**Millimeters.** To see what the grid costs we timed one heap on two grounds that are the same floor: the old level ground, which is a plane, a *wall* that faces up, and a grid whose heights are all 0. We read the lowest particle too: 0.100 m on the wall, 0.091 on the grid. Under 100 000 particles the lowest sank 9 mm. The rounds share a push among all that touch a particle, so one under a heap is never pushed out whole. On the wall something hid it: a pass, written for particles under rigid bodies, that keeps every particle over the floor. Now the shader that ends a small step does the same for the ground with hills, and the lowest is at 0.100.

**The cut is three.js's.** A test builds a `PlaneGeometry`, turns it flat, lifts each vertex to its height, and asks the ground how high it is at the middle of each triangle three.js would draw: the same, for every triangle. The demo draws that same mesh, with its lines: they are the triangles the sand lies on.

**What it costs.** Not well measured: the Mac was busy all day, and the same scene took from 7 to 19 ms. Side by side in one page, in bursts that take turns and keeping the least of each: a deep heap of 100 000 costs 5 to 15% more a step on a grid than on a wall, and one layer of 100 000, where every particle touches the ground, 30 to 50%. A second texture keeps, for each point, the highest height near it: a particle higher than that reads one number and stops.

## What we take away

- A grid of heights turns "what is under me?" into a `floor` and a few reads: nothing to search, each particle alone.
- Putting a thing where it should be and giving it a speed are two acts. Our particles make the second from the first, so every correction of a place must say whether it is also a way travelled.
- A number read for one reason, the lowest particle of a heap we were timing, showed a fault we were not looking for. And that another pass had been hiding the same fault on the level floor.
- On a busy machine, time two things in turns and keep the least of each: the difference holds where the numbers do not.

## Open questions

- The cost on a quiet machine and on a phone, and where it goes: the reads of the texture, or the test of each triangle.
- A ground whose squares are narrower than a particle's radius is refused: finer grounds need more squares tried, or a coarser copy of the ground.
- Where the ground ends things fall: should it have walls of its own?
- Rigid bodies fall through a ground with hills. Balls and capsules next, then boxes.

## Sources

- Christer Ericson, *Real-Time Collision Detection*, 2005, 5.1.5: the nearest point of a triangle. From memory of the method, written our way; the book was not opened in this step.
- [WebGPU Shading Language, `textureLoad`](https://www.w3.org/TR/WGSL/#textureload), and [WebGPU, limits](https://www.w3.org/TR/webgpu/#limits).
- The guide: [How does a compute shader read a texture?](../guides/textures-in-compute.md)

## Next step

Balls and capsules on a ground with hills.
