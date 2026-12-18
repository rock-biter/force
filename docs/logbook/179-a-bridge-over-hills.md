# 179 · A Bridge Over Hills

*December 18, 2026 · 2 min read*

**In short:** A world can now have a ground with hills and a mesh together: a bridge over a valley, a house on a slope. The mesh had taken the hills' place in the shaders, by having their names; now each has its own, and a particle asks both. Checked in Chrome and in Safari, with two materials.

## The story

**The shortcut, and the question.** FORCE's particles meet a *mesh*, the triangles of a level, since [the last chapter](./178-sand-on-a-knot.md). To get there without opening the passes that move particles, the code of the mesh was given the names of the code of the ground with hills, and put in its place. The price was one line in the summary: a world has hills or a mesh, not both. The user read it and asked: so I cannot use them together? A terrain with a bridge on it is the first thing anyone builds.

**Each its own name.** Three things were written twice, in the hills' code and in the mesh's: what a touch is, how the touches of a sphere are kept, at most four and the deepest, and the nearest point of a triangle. They moved to one file. The mesh's function now adds its touches to a list it is handed, and a small function asks the hills, then the mesh. The passes call that one.

**Whose touch.** A ground can be of ice and a bridge of rubber, and friction is worked out for each touch. So each of the four places of the list has a bit: set, the touch is with the mesh. It has to be kept right when a deeper touch takes the place of another.

**Checked**, in Chrome 160 and Safari 26.3.1, with particles of 10 cm:

| The scene | Should be | Both browsers |
| --- | --- | --- |
| a level ground of heights, and a mesh 1 m over half of it; 100 particles over each | 1.1 m and 0.1 m | 1.1 and 0.1 |
| the ground of a material with no friction, the mesh of one with a friction of 1; particles thrown at 1 m/s | on the ground they go on, on the mesh they stop | 1 m/s and 0 |
| the scenes of the last chapter, a mesh alone | as before | as before |

And since the shader of every world with particles changed, twelve demos were run for 90 steps each in Chrome, four in Safari: hills, waves, cloths, ropes, particles of several sizes. All ran, with no error.

## What we take away

- A shortcut is a debt with a date: this one was called in by the first question.
- Giving new code the names of old code plugs it in fast, and makes the two exclude each other.
- Paying it back removed the code written twice.

## Open questions

- Rigid bodies meet the hills and not the mesh: the next step.

## Next step

Balls and capsules on a mesh.
