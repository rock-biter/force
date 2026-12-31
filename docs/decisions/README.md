# Decisions

The choices that shape FORCE, one per page: what we decided, why, what we left out, and what is still open. The format follows Michael Nygard's [architecture decision records](https://www.cognitect.com/blog/2011/11/15/documenting-architecture-decisions).

| Status | What it means |
| --- | --- |
| Proposed | Suggested, waiting for the user's answer |
| Accepted | The user said yes |
| Superseded | Replaced by a later decision, kept as history |
| Withdrawn | Proposed and not taken, kept as history |

## The log

| # | Decision | Status | Date |
| --- | --- | --- | --- |
| 001 | [Physics on the GPU, with WebGPU](./001-gpu-with-webgpu.md) | Accepted | November 4, 2026 |
| 002 | [Real-time physics for games and immersive 3D](./002-real-time-for-games.md) | Accepted | Before November 11, 2026 |
| 003 | [Desktop and mobile from the start](./003-desktop-and-mobile.md) | Accepted | Before November 11, 2026 |
| 004 | [Rigid bodies and particles first](./004-rigid-bodies-and-particles-first.md) | Accepted | Before November 11, 2026 |
| 005 | [A fixed timestep](./005-fixed-timestep.md) | Accepted | November 11, 2026 |
| 006 | [Semi-implicit Euler, with substeps](./006-semi-implicit-euler.md) | Accepted | November 11, 2026 |
| 007 | [A step of 1/60 s, at most 4 per frame](./007-step-length-and-limit.md) | Accepted | November 11, 2026 |
| 008 | [Particles in two vec4 buffers](./008-particles-in-two-vec4-buffers.md) | Accepted | November 11, 2026 |
| 009 | [Meters, seconds, and Y up](./009-meters-seconds-y-up.md) | Accepted | November 11, 2026 |
| 010 | [The device comes from outside](./010-device-from-outside.md) | Accepted | November 11, 2026 |
| 011 | [Substeps, chosen when the world is created](./011-substeps-per-world.md) | Accepted | November 11, 2026 |
| 012 | [Renderers draw from the world's GPU buffer](./012-renderers-read-the-gpu-buffer.md) | Accepted | November 11, 2026 |
| 013 | [A flat ground, the simplest way](./013-a-flat-ground.md) | Accepted | November 11, 2026 |
| 014 | [Damping as a knob, off by default](./014-damping-off-by-default.md) | Accepted | November 19, 2026 |
| 015 | [Particles pushed apart by moving positions, half and half](./015-half-and-half-on-positions.md) | Accepted, rounds superseded by 022, level strength by 028 | November 20, 2026 |
| 016 | [Neighbours: a grid, and a list made when needed](./016-a-list-made-when-needed.md) | Superseded: cell width by 023, grid with 4 places by 024, lists by 034 | November 20, 2026 |
| 017 | [A speed limit of one radius per substep](./017-a-speed-limit-per-substep.md) | Superseded by 019 | November 20, 2026 |
| 018 | [The speed limit, set in m/s](./018-max-speed-in-meters-per-second.md) | Accepted | November 20, 2026 |
| 019 | [A default speed limit of 1.5 radii per substep](./019-default-speed-limit.md) | Superseded by 027 | November 20, 2026 |
| 020 | [Friction on positions, measured after the pushes](./020-friction-after-the-pushes.md) | Accepted, "after the pushes" superseded by 025 | November 20, 2026 |
| 021 | [A grid fixed in the world](./021-a-grid-fixed-in-the-world.md) | Accepted | November 20, 2026 |
| 022 | [Six rounds per substep](./022-six-rounds.md) | Superseded by 026, then 029 | November 20, 2026 |
| 023 | [Cells as wide as the lists reach](./023-cells-as-wide-as-the-reach.md) | Accepted | November 23, 2026 |
| 024 | [Cells kept in a hashed table](./024-cells-in-a-hashed-table.md) | Accepted; its hash is the engine's, 050 not confirmed; 4 places kept as an option by 051 | November 23, 2026 |
| 025 | [Friction in the same pass as the pushes](./025-friction-in-one-pass.md) | Accepted | November 23, 2026 |
| 026 | [Two rounds, in each of two substeps](./026-two-rounds-two-substeps.md) | Superseded by 029 | November 23, 2026 |
| 027 | [The safe speed limit by default](./027-the-safe-speed-limit-by-default.md) | Accepted, changed by 045 from 3 substeps on | November 23, 2026 |
| 028 | [A level strength of 1.5](./028-level-strength.md) | Accepted | November 23, 2026 |
| 029 | [Three rounds, in each of two substeps](./029-three-rounds-two-substeps.md) | Accepted | November 23, 2026 |
| 030 | [Shadows in the debug viewer, shaded once per pixel](./030-viewer-shadows-shaded-once-per-pixel.md) | Accepted | November 25, 2026 |
| 031 | [Particles of different sizes, up to 2 to 1](./031-particles-of-different-sizes.md) | Accepted, limit of 2 to 1 superseded by 035 | November 25, 2026 |
| 032 | [One buffer for the properties of a particle](./032-a-buffer-of-particle-properties.md) | Accepted | November 25, 2026 |
| 033 | [Particles in the order of their cells, by default](./033-particles-in-order-by-default.md) | Accepted | November 25, 2026 |
| 034 | [No lists of neighbours: every round reads the cells](./034-no-lists-of-neighbours.md) | Accepted | November 25, 2026 |
| 035 | [Sizes up to 4 to 1](./035-sizes-up-to-four-to-one.md) | Accepted | November 25, 2026 |
| 036 | [A spring names its particles, and a register says where they are](./036-names-and-a-register.md) | Accepted | November 25, 2026 |
| 037 | [Springs in one list, solved one by one in groups](./037-springs-one-by-one-in-groups.md) | Accepted | November 25, 2026 |
| 038 | [A particle's name is its second property](./038-the-name-is-a-property.md) | Accepted | November 25, 2026 |
| 039 | [A spring's softness is its compliance, with a running total](./039-a-running-total-for-each-spring.md) | Accepted | November 25, 2026 |
| 040 | [Damping in each spring, drag on every particle](./040-damping-and-drag.md) | Accepted | November 25, 2026 |
| 041 | [Bend links by distance, with a softness of their own](./041-bend-by-distance.md) | Accepted | November 25, 2026 |
| 042 | [Short chains of && and \|\| in our shaders](./042-short-chains-in-shaders.md) | Accepted | November 26, 2026 |
| 043 | [Three substeps for cloths, at least](./043-three-substeps-for-cloths.md) | Accepted | November 27, 2026 |
| 044 | [A hand that gives way](./044-a-hand-that-gives-way.md) | Accepted | November 27, 2026 |
| 045 | [A tighter speed limit from 3 substeps on](./045-a-tighter-limit-from-three-substeps.md) | Accepted | November 27, 2026 |
| 046 | [The side kept](./046-the-side-kept.md) | Accepted | November 27, 2026 |
| 047 | [Pushed by the surface of a cloth](./047-pushed-by-the-surface.md) | Accepted | November 28, 2026 |
| 048 | [Spheres between cloths, the normal under grains](./048-spheres-between-cloths.md) | Accepted | November 30, 2026 |
| 049 | [The user of the engine sets the scale](./049-the-user-sets-the-scale.md) | Accepted | December 3, 2026 |
| 050 | [Blocks of 32 cells in the table](./050-blocks-of-32-in-the-table.md) | Accepted, not confirmed in the engine | December 3, 2026 |
| 051 | [Four places per cell: possible, not advised](./051-four-places-possible-not-advised.md) | Accepted | December 3, 2026 |
| 052 | [Room to spare in every shader](./052-room-to-spare-in-every-shader.md) | Accepted | December 3, 2026 |
| 053 | [Rigid bodies as blocks, solved after the particles](./053-rigid-bodies-as-blocks-after-the-particles.md) | Accepted | December 4, 2026 |
| 054 | [The user chooses how each body is solved](./054-the-user-chooses-how-each-body-is-solved.md) | Accepted | December 4, 2026 |
| 055 | [A row for each material](./055-a-row-for-each-material.md) | Accepted | December 4, 2026 |
| 056 | [A cap on the force a contact remembers](./056-a-cap-on-the-force-a-contact-remembers.md) | Withdrawn | December 4, 2026 |
| 057 | [Short threads](./057-short-threads.md) | Accepted | December 4, 2026 |
| 058 | [Contacts of blocks begin stiff, and give back slowly](./058-contacts-of-blocks-begin-stiff.md) | Accepted | December 4, 2026 |
| 059 | [Blocks are solved three times in each of three substeps](./059-blocks-are-solved-three-times-in-each-substep.md) | Accepted | December 4, 2026 |
| 060 | [What is at rest sleeps](./060-what-is-at-rest-sleeps.md) | Accepted | December 4, 2026 |
| 061 | [A contact that parts forgets its force](./061-a-contact-that-parts-forgets-its-force.md) | Accepted | December 4, 2026 |
| 062 | [A particle that moves wakes a crate](./062-a-particle-that-moves-wakes-a-crate.md) | Accepted | December 5, 2026 |
| 063 | [Friction between a particle and a block](./063-friction-between-a-particle-and-a-block.md) | Accepted | December 5, 2026 |
| 064 | [A particle that hardly moved stays where it was](./064-a-particle-that-hardly-moved-stays.md) | Accepted | December 5, 2026 |
| 065 | [A cloth stays in the particles, also under a crate](./065-a-cloth-stays-in-the-particles.md) | Accepted | December 5, 2026 |
| 066 | [A body says its shape](./066-a-body-says-its-shape.md) | Accepted | December 5, 2026 |
| 067 | [A ball resists rolling](./067-a-ball-resists-rolling.md) | Accepted | December 5, 2026 |
| 068 | [A gentler level strength for heaps](./068-a-gentler-level-strength-for-heaps.md) | Accepted | December 5, 2026 |
| 069 | [Three kinds of bodies, and a kinematic one is a row](./069-three-kinds-of-bodies.md) | Accepted | December 6, 2026 |
| 070 | [A body as who uses the engine says it](./070-a-body-as-who-uses-the-engine-says-it.md) | Accepted | December 6, 2026 |
| 071 | [A world for the bodies](./071-a-world-for-the-bodies.md) | Accepted | December 6, 2026 |
| 072 | [No three.js where we simulate](./072-no-three-js-where-we-simulate.md) | Accepted | December 6, 2026 |
| 073 | [A soft landing, as an option](./073-a-soft-landing-as-an-option.md) | Accepted | December 6, 2026 |
| 074 | [Nothing in a simulation outside the engine](./074-nothing-in-a-simulation-outside-the-engine.md) | Accepted | December 6, 2026 |
| 075 | [One radius unless sizes are asked for](./075-one-radius-unless-sizes-are-asked-for.md) | Accepted | December 6, 2026 |
| 076 | [One world](./076-one-world.md) | Accepted | December 6, 2026 |
| 077 | [Demos as a user would write them](./077-demos-as-a-user-would-write-them.md) | Accepted | December 6, 2026 |
| 078 | [Gravity as sources that add up](./078-gravity-as-sources-that-add-up.md) | Accepted | December 6, 2026 |
| 079 | [A ground one adds](./079-a-ground-one-adds.md) | Accepted; hills by 104 | December 6, 2026 |
| 080 | [Ropes and cloths as one description, with builders on top](./080-ropes-and-cloths-as-one-description-with-builders.md) | Withdrawn | December 7, 2026 |
| 081 | [A world is filled, then started](./081-a-world-is-filled-then-started.md) | Accepted | December 7, 2026 |
| 082 | [A cloth and a rope, placed like a mesh](./082-a-cloth-and-a-rope-placed-like-a-mesh.md) | Accepted | December 7, 2026 |
| 083 | [Starting again, and room that only grows](./083-starting-again-and-the-room-that-grows.md) | Accepted | December 7, 2026 |
| 084 | [Walls as things, met by bodies and particles](./084-walls-as-things-met-by-bodies-and-particles.md) | Accepted | December 7, 2026 |
| 085 | [A wall travels where it is told](./085-a-wall-travels-where-it-is-told.md) | Withdrawn | December 7, 2026 |
| 086 | [Walls stay where they are](./086-walls-stay-where-they-are.md) | Accepted | December 7, 2026 |
| 087 | [Present particles first, and holes for bodies](./087-present-particles-first.md) | Accepted | December 7, 2026 |
| 088 | [Ropes and cloths choose the shaders for sizes](./088-ropes-and-cloths-choose-the-shaders-for-sizes.md) | Accepted | December 7, 2026 |
| 089 | [A soft body of one's own, and ties between two](./089-a-soft-body-of-ones-own-and-ties.md) | Accepted | December 7, 2026 |
| 090 | [The grid where particles find bodies](./090-the-grid-where-particles-find-bodies.md) | Accepted | December 7, 2026 |
| 091 | [The order of new shapes](./091-the-order-of-new-shapes.md) | Accepted; heightfields taken ahead by 104 | December 7, 2026 |
| 092 | [A capsule as three.js draws it](./092-a-capsule-as-three-js-draws-it.md) | Accepted | December 7, 2026 |
| 093 | [A hand that grabs a cloth](./093-a-hand-that-grabs-a-cloth.md) | Accepted | December 7, 2026 |
| 094 | [A cloth with a thickness](./094-a-cloth-with-a-thickness.md) | Accepted | December 7, 2026 |
| 095 | [Bodies bounce in a pass on speeds, from before the hit](./095-bodies-bounce-in-a-pass-on-speeds.md) | Accepted | December 14, 2026 |
| 096 | [Particles bounce off walls and bodies only](./096-particles-bounce-off-walls-and-bodies-only.md) | Accepted | December 14, 2026 |
| 097 | [A table for pairs of materials](./097-a-table-for-pairs-of-materials.md) | Accepted | December 14, 2026 |
| 098 | [How two materials mix by default](./098-how-two-materials-mix-by-default.md) | Accepted | December 14, 2026 |
| 099 | [A bounce only if it parts fast enough](./099-a-bounce-only-if-it-parts-fast-enough.md) | Accepted | December 14, 2026 |
| 100 | [Thirty-two materials, and how they are given](./100-thirty-two-materials-and-how-they-are-given.md) | Accepted | December 14, 2026 |
| 101 | [Materials for particles](./101-materials-for-particles.md) | Accepted | December 14, 2026 |
| 102 | [A particle and a body, by their two materials](./102-a-particle-and-a-body-by-their-two-materials.md) | Accepted | December 14, 2026 |
| 103 | [How particles bounce off walls and bodies](./103-how-particles-bounce.md) | Accepted | December 14, 2026 |
| 104 | [A ground with hills, as a grid of heights](./104-a-ground-with-hills-as-a-grid-of-heights.md) | Accepted; its heights can change by 108 | December 15, 2026 |
| 105 | [The heights of the ground in a texture](./105-heights-in-a-texture.md) | Accepted | December 15, 2026 |
| 106 | [How things meet a ground with hills](./106-how-things-meet-a-ground-with-hills.md) | Accepted; where the contacts are kept by 107 | December 15, 2026 |
| 107 | [The slopes of the ground are walls to a body](./107-the-slopes-of-the-ground-are-walls-to-a-body.md) | Accepted | December 15, 2026 |
| 108 | [A ground given other heights while the world runs](./108-a-ground-given-other-heights.md) | Accepted | December 15, 2026 |
| 109 | [A ground written by a shader](./109-a-ground-written-by-a-shader.md) | Accepted | December 15, 2026 |
| 110 | [A ground that moves carries what lies on it](./110-a-ground-that-moves-carries.md) | Accepted | December 15, 2026 |
| 111 | [Passes of one's own for the ground](./111-passes-of-ones-own-for-the-ground.md) | Accepted | December 15, 2026 |
| 112 | [A plane only where it is the ground, and a place for each slope](./112-a-plane-only-where-it-is-the-ground.md) | Accepted | December 15, 2026 |
| 113 | [One way to write the ground with passes](./113-one-way-to-write-the-ground-with-passes.md) | Accepted | December 17, 2026 |
| 114 | [How a hull is kept](./114-how-a-hull-is-kept.md) | Accepted | December 17, 2026 |
| 115 | [A hull from points](./115-a-hull-from-points.md) | Accepted | December 17, 2026 |
| 116 | [How a hull meets things](./116-how-a-hull-meets-things.md) | Accepted | December 17, 2026 |
| 117 | [A hull against the rest](./117-a-hull-against-the-rest.md) | Accepted | December 17, 2026 |
| 118 | [How many neighbours a body has](./118-how-many-neighbours-a-body-has.md) | Accepted | December 17, 2026 |
| 119 | [A body of several parts](./119-a-body-of-several-parts.md) | Accepted | December 17, 2026 |
| 120 | [What a renderer is given](./120-what-a-renderer-is-given.md) | Accepted | December 18, 2026 |
| 121 | [How a mesh that does not move is kept](./121-how-a-mesh-that-does-not-move-is-kept.md) | Accepted | December 18, 2026 |
| 122 | [How particles meet a mesh](./122-how-particles-meet-a-mesh.md) | Accepted | December 18, 2026 |
| 123 | [How rigid bodies meet a mesh](./123-how-rigid-bodies-meet-a-mesh.md) | Accepted | December 18, 2026 |
| 124 | [The edges of a mesh under a box and a hull](./124-the-edges-of-a-mesh-under-a-box-and-a-hull.md) | Accepted | December 18, 2026 |
| 125 | [The thickness of a mesh is in the boxes of its tree](./125-the-thickness-of-a-mesh-is-in-its-tree.md) | Accepted | December 18, 2026 |
| 126 | [The tree stays, and a mesh gets no grid](./126-the-tree-stays-and-no-grid.md) | Accepted | December 19, 2026 |
| 127 | [An edge of a box against an edge of a mesh, and the parts of a compound](./127-an-edge-of-a-box-against-an-edge-of-a-mesh.md) | Accepted | December 19, 2026 |
| 128 | [On a mesh, what is under a particle is asked once a substep](./128-what-is-under-a-particle-is-asked-once-a-substep.md) | Accepted | December 19, 2026 |
| 129 | [A particle meets each part of a compound, and a compound on hills chooses its points by the ground](./129-a-compound-met-part-by-part.md) | Accepted | December 19, 2026 |
| 130 | [The ridges of the hills are tried under each box part of a compound](./130-ridges-under-the-box-parts-of-a-compound.md) | Accepted | December 19, 2026 |
| 131 | [On a mesh a compound chooses its points by how near the mesh they are](./131-the-points-of-a-compound-on-a-mesh.md) | Accepted | December 19, 2026 |
| 132 | [A soft body is a material on a lattice, met on its true surface](./132-a-soft-body-is-a-material-on-a-lattice.md) | Accepted | December 29, 2026 |
| 133 | [The time left over is public, and the renderer draws ahead](./133-the-time-left-over-is-public.md) | Accepted | December 29, 2026 |
| 134 | [A soft body is held by a region](./134-a-soft-body-is-held-by-a-region.md) | Accepted | December 30, 2026 |
| 135 | [A rigid body can hold a part of a soft one](./135-a-rigid-body-can-hold-a-soft-one.md) | Accepted | December 30, 2026 |
| 136 | [One joint with six directions, and ties solved where the finer thing is](./136-one-joint-with-six-directions.md) | Accepted | December 30, 2026 |
| 137 | [The words of a joint, and ropes pinned to a body](./137-the-words-of-a-joint.md) | Accepted | December 30, 2026 |
| 138 | [A kinematic body turns, and goes at one speed](./138-a-kinematic-body-turns.md) | Accepted | December 31, 2026 |

## Rules

- Claude proposes, the user decides. Only the user turns a decision into "Accepted".
- An accepted decision is never edited away: a new decision supersedes it, and both stay.
- Numbers are never reused, and the order is the order in which we decided.
