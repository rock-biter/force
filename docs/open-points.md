# Open points

*Updated December 31, 2026 · chapter 207*

Everything we left behind on the way: faults found and not understood, things asked for and not
built, questions a decision left open. One list, so that nothing is lost between two sessions.

How it is kept: at the end of every step, what the step closed leaves the list, with a line under
**Closed** that links its chapter, and what the step opened enters it. A point says where it comes
from, a chapter or a decision, where the whole story is. *(read)* marks what was read in the code
and never run.

## Faults found and not understood

- **A cloth that slides too well.** On a floor it slides as with half its friction, and the rule
  of rest can hold one that should slide ([chapter 138](./logbook/138-sand-and-silk.md), [decision 101](./decisions/101-materials-for-particles.md)).
- **A crate on particles stops too soon,** about 30% sooner than its friction asks ([chapter 139](./logbook/139-sand-on-a-crate.md)).
- **Large rigid bodies.** A board 12 m long did not work as a body ([chapter 141](./logbook/141-eight-cubes-eight-balls.md)). One cause is
  found: a body that touches more bodies than it has places for neighbours, 20 unless the
  world says more ([chapter 167](./logbook/167-how-many-neighbours.md)). The other stands: a body looks for neighbours only 6.6 m
  around its center. Particles do not find a body past 9.6 m along an axis.
- **Neighbours a body can have** ([decision 118](./decisions/118-how-many-neighbours-a-body-has.md)): the default stays 20, and of 23 demos only the
  slope to roll down needed more, 32; nothing says when a body has no place left; with 48 and 64 the slab rested right while still short of
  places, by chance; run in Safari with 32, not with more; the 10 colors with many neighbours.
- **A body of several parts** is built ([chapters 168](./logbook/168-a-body-of-several-parts.md) and [169](./logbook/169-parts-that-touch.md), [decision 119](./decisions/119-a-body-of-several-parts.md)): against walls, every other
  body and particles. Its choices made on the way were confirmed by the user (December 19, 2026), and two of them measured ([chapter 188](./logbook/188-two-shortcuts-weighed.md)): a particle pushed out of one part only is at most 3 mm in a part in the corner of a cup, and a push from each part, tried, costs no more; on a ground with hills a ridge goes 18 cm through a table and the legs of a beam sink 8 cm into bumps, the push from each part and the points chosen by the ground are built ([chapter 189](./logbook/189-two-cures-built.md), [decision 129](./decisions/129-a-compound-met-part-by-part.md)), the ridges under each box part, 8 to 13 ms for 3200 parts, are built too ([chapter 191](./logbook/191-a-table-on-a-ridge.md), [decision 130](./decisions/130-ridges-under-the-box-parts-of-a-compound.md)), as tried, since no cheaper form was found ([chapter 190](./logbook/190-what-a-ridge-costs-a-compound.md)): 200 beams of 16 parts on squares of 6 cm pay 5 ms a step in Chrome and 9 in Safari, 50 tables on squares of 20 cm nothing that can be told; a part wider than 8 squares still lets a ridge through, and only 16 parts are named in the keys of the contacts; on a mesh the points are chosen by how near the mesh they are too ([chapter 192](./logbook/192-legs-on-a-mesh.md), [decision 131](./decisions/131-the-points-of-a-compound-on-a-mesh.md)), and the beam rests; open there: one beam of 200 is 46 mm under the surface in Safari and 4 in Chrome, the beam slides 38 cm on the mesh and not on the hills, and one compound of 16 parts on a mesh of triangles of 6 cm costs 4.7 ms a step, most of it the edges of the mesh; not tried: round parts that overlap with particles, a phone; not understood: why the fuller ways timed faster. On a ground with hills it stands on 8 points of its parts, and one that rolls is braked
  ([chapter 170](./logbook/170-a-dumbbell-that-stops.md)). A compound that rolled sped up by itself: cured, a round part keeps a point of its core
  ([chapter 171](./logbook/171-a-lever-under-a-ball.md)). It costs two to three times boxes, mostly in solving. Not done: the ridges of
  the ground under it; places for a compound neighbour only when needed, not four each time;
  its cost with 16 parts; more than 4 directions a pair, or 24 points a direction; a contact
  that keeps the points that held; a phone.
- **Found while weighing compounds** ([chapter 188](./logbook/188-two-shortcuts-weighed.md)), none of them about compounds: particles far heavier than a light body they lie on, 1500 kg on a plate of 15 kg and 6 cm, end inside it and under it, a box as a compound; a cup filled to the brim with 1500 particles does not come to rest, 550 to 600 of them over 5 cm/s after 30 s; a table top 1 m wide over a ridge fell through on fine squares: it is the 8 squares each way a box is tried against, and a plain box 1 m wide on squares of 5 cm ends on the floor under a ridge ([chapter 190](./logbook/190-what-a-ridge-costs-a-compound.md)); 60 of 200 beams of 16 parts on bumps never come to rest, with ridges or without.
- **A heap of 4096 crates with a bounce of 0.8** still moves after 25 to 60 s in some runs ([decision 099](./decisions/099-a-bounce-only-if-it-parts-fast-enough.md)).
- **Crates that touch and share a color** are solved at once, each reading what the other writes;
  nothing counts them. Proposed, not accepted: a counter first ([chapter 104](./logbook/104-a-wall-and-a-ball.md)). Counted once, by reading the buffers
  ([chapter 204](./logbook/204-a-wheel-a-door-a-doll.md)): of 700 crates 403 pairs of 2593 near each other share a color while they fall, 81 of 2054 at rest. The way worlds
  with joints choose colors leaves 61 to 68, and 29 of about 2250: not tried in the others, nor what it would change.
- **Towers.** One of 30 still rises 6 cm, one of 120 does not stand ([decision 061](./decisions/061-a-contact-that-parts-forgets-its-force.md)).
- **A net with balls, crates and particles together:** "something breaks", never looked into.
- **Half a millisecond in fifteen** with materials on a heap of 4096, not explained ([chapter 137](./logbook/137-rubber-wood-and-ice.md)).
- **Ropes, a cloth and a soft cube with loose particles in one world:** some particle still moved at about 2 m/s after 40 s, whichever one of them was left out; with none of the three, nothing does. Not looked into ([chapter 162](./logbook/162-all-together.md)).
- **A pile of particles wanders,** and some still jump at 80 cm/s ([decision 064](./decisions/064-a-particle-that-hardly-moved-stays.md)).
- **The hash of decision 050 is slower in the engine** on scenes spread wide with few particles:
  a cloth of 9800 particles 53% longer a step, a heap of 20 000 on a floor 30%. Not built
  ([chapter 143](./logbook/143-ten-oddities.md)). A block sized by the table, tried the same day
  on six scenes, is better than blocks of 32 everywhere and still loses to the rows of decision
  024 on four of six: the numbers are in [decision 050](./decisions/050-blocks-of-32-in-the-table.md).
  The user marked decision 050 as not confirmed in the engine. Not known: why the benchmark page had the blocks
  ahead on this same Mac, and what other devices would say of the engine's own step.
- **Sized blocks for small worlds, rows for large ones:** the user's idea. On the Mac the gain is
  where a step is already short, 2.4 to 1.8 ms on a heap of 10 000, and a cloth of 9800 is faster
  with rows: so rows alone for now. To measure on the iPhone, where 10 000 particles can be the
  whole budget: the heap of 10 000 and the cloth. If sized blocks win there, the engine chooses
  the hash at `init`, when it knows the size of the table.

## Particles

- **Sleep for particles:** first on the user's road ([decision 064](./decisions/064-a-particle-that-hardly-moved-stays.md)). Studied in
  [chapter 144](./logbook/144-asleep-in-name-only.md): no engine we read skips the work of single particles; here it could take a
  heap of 100 000 at rest from 15 ms a step to 2. **Put off by the user, December 15, 2026:** not
  to try now, to take up again later. What there is to try then: a count of calm steps in the
  upper half of the level, threads that stop at once, a mark for each cell to wake.
  Open: what waking costs, a pile half asleep, a particle asleep under a crate, ropes and cloths.
- **A held particle still works out its level,** reading its neighbours: all held, 100 000 take
  3.9 ms a step, 1.9 with the levels off ([chapter 144](./logbook/144-asleep-in-name-only.md)). Whether it needs one.
- **Thresholds by size,** not absolute speeds ([decisions 060](./decisions/060-what-is-at-rest-sleeps.md), [062](./decisions/062-a-particle-that-moves-wakes-a-crate.md)).
- **Friction, again:** particles do not roll; a rolling resistance for each material ([decisions 063](./decisions/063-friction-between-a-particle-and-a-block.md), [067](./decisions/067-a-ball-resists-rolling.md)).
- **Bounce:** never between two particles; of ropes and cloths off walls, not measured; what share
  the body that is hit takes ([decisions 096](./decisions/096-particles-bounce-off-walls-and-bodies-only.md), [103](./decisions/103-how-particles-bounce.md)).
- **Costs never measured:** friction of a particle on a body, the bounce, reading the table of materials.
- **Room and `world.tryAdd`,** step C of [decision 081](./decisions/081-a-world-is-filled-then-started.md): postponed. Many copies of one prepared set. The user's idea of *scenes*.
- **The grid where particles find bodies:** the engine choosing the side of a cell, lists of no fixed length ([decision 090](./decisions/090-the-grid-where-particles-find-bodies.md)).
- **Numbers changed after `new Particles`,** in the array that a set starts from, are not checked: one that is not a number would spoil what
  it touches ([chapter 205](./logbook/205-the-fourth-number.md)).
- **The stale second grid** after `clear`: cured from the code, never seen in a scene *(read)* ([chapter 143](./logbook/143-ten-oddities.md)).

## Soft bodies that hold their shape

From chapters [196](./logbook/196-a-material-not-a-pull.md) to [199](./logbook/199-never-out-of-the-far-side.md) and [decision 132](./decisions/132-a-soft-body-is-a-material-on-a-lattice.md), accepted.

- **Two soft bodies between their points:** each meets the other at points of its surface, about one a cell, and between two points nothing holds them: round toys that lie on each other are 10 to 15 mm one in the other, with cells of 9 to 14 cm. Points twice as close did not change it. Not tried: the cubes of one against the surface of the other.
- **Hard hits between soft bodies:** at 4.4 m/s they go 6 to 37 mm into each other for a moment, and come out. Two that met at 7 m/s in a heap of 60 stayed one in the other once, before the last fault was cured; not seen in 16 heaps since.
- **Hits too fast for the material:** two soft bodies stay one in the other at 30 kPa and 14 m/s, or at 100 kPa and 28. A guess, not proven: above two or three times the speed of sound in the material, √(stiffness / density).
- **Small rigid bodies that go fast:** one that goes farther than its own thickness in a substep can still get inside a soft one: a crate of 10 cm at 20 m/s 34 times of 36, one of 20 cm at 30 m/s 10 of 36. With 4 substeps none. Not tried: to look along the way it goes, or a way out for the body as a whole.
- **The speed limit of soft bodies,** one cube a substep: a finer lattice falls slower, 7.2 m/s with cells of 6 cm. At two cubes a substep they go through thin plates and into each other.
- **A heavy rigid body on a soft one:** a crate of 700 kg stays on a cube of 216 kg at 100 kPa, one of 1000 slides off, one of 3000 went into it. At 1000 kPa one of 2000 stays.
- **A grain caught** between a heavy soft body and the floor stays partly in the body: the grain gives way, being light, and the floor holds it after.
- **The limit of stiffness:** a body asked to be stiffer than its cells and steps allow is not told.
- **The points of a body of several parts** do not look for the soft ones, as those of a box, a ball, a capsule or a hull do, and a hull has eight of them at most: a small one can sink between two points of a soft surface.
- **Spin is lost:** 3% a second at 3 radians a second, 21% at 10.
- **What such a body cannot do yet:** no `spring`, no tie, not prepared to come in later, not torn.
- **A part held** (decisions [134](./decisions/134-a-soft-body-is-held-by-a-region.md) and [135](./decisions/135-a-rigid-body-can-hold-a-soft-one.md)): it cannot be let go while the world runs. A ball at 20 m/s goes on past a held post, over it or through it: [chapter 201](./logbook/201-a-foot-in-the-ground.md).
- **A soft body held by a rigid one** ([chapter 202](./logbook/202-a-jelly-on-a-crate.md)): two crates in the air joined by a bridge of jelly lose a tenth of their momentum in the first second, and no more after, and a jelly on one crate 2 or 3%: not explained. What is held weighs at the center of its holder, not where it is: a board does not tip under a cube held whole at its end. Our idea, not tried: the turning force of that weight, given to the holder from how fast it speeds up. A load that twists its holder, and pulls it no harder, does not wake it if it sleeps. A holder is one thread's work, so one that holds thousands of nodes would be slow *(read)*. On the user's iPhone 16 Pro the live example of the manual "works well" (December 30, 2026); not timed there.
- **A soft ball rolls** slower and slower, from 1 to 0.45 m/s in 7 s at 100 kPa; a stiff one hardly slows.
- **The damping** acts on each cube, so a finer lattice wobbles longer *(read)*: not measured.
- **Cost:** bodies that lie still are solved as the others. A shape from a mesh takes 30 to 150 ms on the CPU for its distances, on the page's own thread.
- **On a phone, two demos only:** the user opened `jelly` and `soft-toys` on their iPhone 16 Pro, on the website, December 29, 2026: "it works well". 420 steps at once, with no drawing, took 1227 and 631 ms there, 2.9 and 1.5 ms a step, against 1819 and 1013 in Chrome on the Mac M1. Not tried there: a heap of hundreds of bodies (512 take 23 ms a step in Safari 26.3.1 on the Mac, while they fall), and an Android phone.
- **The floor under a rigid body** now holds particles in a world with ropes and cloths too, where it did not: the demos of ropes and cloths ran with no error, and were not compared number by number. Not where a cloth has a thickness: in `cloth-cover` a particle of the cloth ends up to 25 mm under the floor, at the last commit as now (three runs each).

## Cloths (paused by the user)

- **Where cloths are solved,** with the particles or in AVBD: no decision, and no chapter for the
  trials `?meet`, `?tether`, `?landing` ([decisions 065](./decisions/065-a-cloth-stays-in-the-particles.md), [073](./decisions/073-a-soft-landing-as-an-option.md)).
- **Crates on a net:** of 20, 12 to 15 still leave it. The demos of cloths with crates wait.
- **Cloth on cloth and on itself:** 12 thin cloths tangle, piles fail from 16 cloths, two cloths
  with a thickness never measured ([chapters 078](./logbook/078-a-surface-for-each-cloth.md), [099](./logbook/099-their-fold-on-our-page.md)).
- **The limits the T-shirt showed:** speeds too low, layers through each other, drift ([chapter 081](./logbook/081-a-t-shirt-shows-the-limits.md)).
- **The comparison with three-avbd,** to do again with real fixed shapes.
- **Demos still on `heap-lab`:** curtains, nets, piles of cloths, the floating cloth, the T-shirt.
- **Not built:** a cloth from a 3D model, a stiffness for each
  spring, a rope that twists ([decisions 080](./decisions/080-ropes-and-cloths-as-one-description-with-builders.md), [082](./decisions/082-a-cloth-and-a-rope-placed-like-a-mesh.md)).
- **Two tied things, one body or two:** to try on a carpet that falls on its fringes ([decision 089](./decisions/089-a-soft-body-of-ones-own-and-ties.md)).

## Rigid bodies and shapes

- **Convex hulls** are built against walls, boxes and other hulls ([chapters 158](./logbook/158-a-hull-from-points.md) to [160](./logbook/160-hull-against-hull.md)).
  [Decision 116](./decisions/116-how-a-hull-meets-things.md), how a hull's contacts are chosen, is accepted by the user. Every pair with a hull
  is built since [chapter 161](./logbook/161-a-hull-against-the-rest.md).
- **What a hull costs,** by the GPU's clock ([chapter 163](./logbook/163-where-the-time-of-a-hull-goes.md)): finding the contacts of 120 cylinders of
  16 sides takes 5.5 ms a step ([chapter 165](./logbook/165-only-the-edges-that-are-near.md)), of 120 boxes 0.4; the rest of a step is alike. Done: a capsule
  against a hull four times cheaper, pairs with a hull gathered. Inside a pair ([chapter 164](./logbook/164-inside-a-pair.md)): pairs of edges more than half, cutting
  faces a fifth, reading the texture a tenth. Done: only the edges near the other solid. By number
  ([chapter 166](./logbook/166-how-many-hulls.md)): 1920 cylinders 19 ms a whole step, 7680 64 ms. Not found: what in the trimming
  of faces costs 1.8 ms of 5.2; the bits set while trying the faces cost 1.4. Not done: a pass
  of their own, one thread a pair; a phone.
- **[Decision 117](./decisions/117-a-hull-against-the-rest.md), accepted:** a hull against balls and capsules by the nearest
  point, against particles by its planes, on a ground with hills by 8 vertices ([chapter 161](./logbook/161-a-hull-against-the-rest.md)).
  The ridges of the ground are not tried against a hull. A particle of a cloth with a thickness
  leaves a hull along the hull's face.
- **Hulls, not done or not tried:** a phone; a hull thin as a splinter; a scale for each body;
  `Hull.cylinder`, `Hull.cone`; a simplification that loses less than a fifth of a ball; a hull
  given to a world started with none; a live example in the manual; the sifting of edges, which
  changes the answer in deep overlaps; the names of points made by a cut, which change from step
  to step; one pyramid of 200 asleep 2 mm in the floor, one 4 mm in a ground of heights.
- **A check that should change nothing made crates fall through a ground that moves,** in the
  code boxes and hulls share on a ground with hills: found by the user in the demos, cured by
  moving it, not understood ([chapter 161](./logbook/161-a-hull-against-the-rest.md)). After a change to a shader that old shapes run,
  the old demos are run again with no screen and their bodies counted under the ground.
- **Deep heaps of round things creep and do not sleep:** 120 capsules, cones or cylinders still
  move at a few cm/s after 20 s; up to 32 cylinders sleep ([chapter 160](./logbook/160-hull-against-hull.md)).
- **Chrome lets a function hold more than 8192 bytes of variables, Safari does not:** a shader
  with large arrays is to be opened in Safari before anything is built on it.
- **Meshes that do not move,** the next shape of [decision 091](./decisions/091-the-order-of-new-shapes.md): studied ([chapter 176](./logbook/176-a-surface-with-no-inside.md), [theory](./topics/static-mesh.md)), with a hypothesis the user has not yet gone through: triangles of one side in textures, found by a grid of lists made once, touched as the hills are. The user chose to start with a tree of boxes, as the other engines, and to compare a grid later (December 18, 2026). The grid was tried against the tree on the Mac and not built ([chapter 184](./logbook/184-the-grid-against-the-tree.md), [decision 126](./decisions/126-the-tree-stays-and-no-grid.md)): not on a phone. Where the time goes is known pass by pass ([chapter 185](./logbook/185-five-questions-a-substep.md)): a particle asked the mesh five times a substep. It now asks once and keeps the answer as planes ([chapter 187](./logbook/187-asked-once.md), [decision 128](./decisions/128-what-is-under-a-particle-is-asked-once-a-substep.md)), for a quarter to a half less a step in Chrome and a seventh to a third in Safari; left by that: a touch that begins in the middle of a substep waits for the next, and how much farther than its radius a particle asks, 10 hundredths, was the second value tried; planes kept for a ground with hills alone cost 2 ms more than they spared, and why is not understood; not timed on a phone. Built: the class `Mesh` on the CPU, with its tree ([chapter 177](./logbook/177-a-tree-walked-with-no-memory.md), [decision 121](./decisions/121-how-a-mesh-that-does-not-move-is-kept.md), accepted); and particles on it, ropes, cloths and soft bodies with them ([chapter 178](./logbook/178-sand-on-a-knot.md), [decision 122](./decisions/122-how-particles-meet-a-mesh.md), accepted), with a demo, `examples/mesh`, and a page of the manual. Rigid bodies meet it too ([chapter 180](./logbook/180-a-ball-on-a-knot.md), [decision 123](./decisions/123-how-rigid-bodies-meet-a-mesh.md), accepted): balls and capsules fully, boxes, hulls and compounds by their points. The edges of a mesh against the faces of a box and a hull are built ([chapter 182](./logbook/182-a-crate-on-the-edge-of-a-table.md), [decision 124](./decisions/124-the-edges-of-a-mesh-under-a-box-and-a-hull.md), accepted), and a mesh has a `thickness`. Left by that step, and done since for boxes and for the parts of a compound ([chapter 186](./logbook/186-a-crate-on-its-edge.md), [decision 127](./decisions/127-an-edge-of-a-box-against-an-edge-of-a-mesh.md)): compounds on edges; an edge of a body against an edge of the mesh. Still left: a hull on one of its edges across an edge of the mesh; an edge of a mesh under the seam between two parts of a compound; a thickness larger than the thinnest solid thing of a mesh throws things through it; the cost of the edges on a rough fine mesh, a fifth to a quarter over a wall for 1000 crates ([chapter 183](./logbook/183-a-thickness-that-costs-nothing.md)); a mesh with no thickness loses bodies under a very deep heap, 7 of 400, and a corner more than 10 cm into a face; a thickness pulls up what stands under a part of the mesh, is not for a mesh of both sides, and is in the boxes of the mesh's tree ([decision 125](./decisions/125-the-thickness-of-a-mesh-is-in-its-tree.md)), which grow sideways for a face that leans: not timed on a level of steep faces; 100 000 particles of 5 cm on a fine mesh took two to three times as long a step as on a wall, and after chapter 187 a third more to twice; the ridges of the hills may stop a box sliding off a plateau, as a table's edge stopped a crate before its cure. Also left: a slope of the ground and a face of the mesh within 5 degrees are one place, with one material; a body at rest on a mesh does not see a material that changes until it moves; the bodies of a world with a mesh and no hills compile the hills' code, with a ground far away; a body shares 4 places between hills and mesh; fast bodies on a mesh not tried. Left on the way: one mesh a world, beside hills or not ([chapter 179](./logbook/179-a-bridge-over-hills.md)); every particle walks the tree, also far from the mesh; a particle more than a radius behind a face is lost, on a mesh with no thickness; nothing bounces off a mesh, and a particle put back in front of a face keeps the speed of that push; ropes and cloths on a mesh not tried by themselves; the cost timed once, by the page's clock, not on a phone. Not measured: a tree made by weighing each cut; the walk with no memory against one with a list.
- **Shapes as classes:** `Box`, `Sphere`, `Capsule`, asked by the user.
- **Parts of a heap of dolls that jump.** 60 dolls dropped from up to 6 m land at 11 m/s, and in 16 falls of 120 some part passes 20 m/s, 53 the fastest in over 500 falls
  ([chapter 206](./logbook/206-ask-then-change.md)). Loose parts, with no joints, jump to 16. Not looked into: two that touch and are not joined can still take one color at the same moment. If bodies joined to one held all ten colors, it would keep one of theirs: no scene of ours gets there.
- **Joints** are built ([chapter 204](./logbook/204-a-wheel-a-door-a-doll.md), [theory](./topics/joint.md)). Left by that step: a drive toward a whole pose, for a hand or a doll that stands; which body is under the pointer, found by the page in the demos (`examples/kit/hold.ts`), and `world.grab` that holds no rigid body; `place` moves one body and not what is joined to it, which is then pulled after it at 30 m/s; the pass that gives bounces knows nothing of joints *(read)*, and six bouncy balls in a chain bounced and came to rest with gaps of 5 mm at the hit, 4 with no bounce; a spring with no damping still dies, all of it in a second at 10 swings a second; one joint in a world of 4400 loose boxes costs 1.4 ms a step, most of it in launches. On the user's iPhone 16 Pro the demo `joints` "works well" (December 30, 2026), not timed there; not tried: an Android phone.
- **Ropes and cloths on a rigid body** are built (same chapter). Left: a cloth has no tether, and one of 1 m stretches 30 cm under a box of 50 kg; a rope is 12 cm longer than its 2 m while it swings; over a pulley its tether, a straight line, does not hold a heavy load; none can be tied or let go while the world runs. **Two soft bodies** can be joined by a small rigid body that holds both: tried once in a copy of the engine ([chapter 203](./logbook/203-six-ways-to-move.md)), with no example in the manual.
- **The pull that turns** (*geometric stiffness*, [theory](./topics/joint.md)) is left out of our contacts *(read)*: whether heavy crates on light ones would gain from it was not tried.
- **The hand that grabs:** several hands, a hand on rigid bodies ([decision 093](./decisions/093-a-hand-that-grabs-a-cloth.md)).
- **Kinematic bodies** ([chapter 207](./logbook/207-a-table-that-turns.md), [decision 138](./decisions/138-a-kinematic-body-turns.md)): a turn about a point that is not the center, as a door's hinges, is for the page to work out; on a platform slower than 3 cm/s a tower of more than about seven crates leans back, since the top ones sleep.
- **A ground given other heights at every frame,** with `ground.update`, goes to them in the first step of the frame *(read)*: where frames and steps do not keep one pace it may go by jerks, as `moveTo` did until chapter 207. `ground.animate` does not: it writes at every step.
- **A character with soft parts:** tried in a demo, with nothing new in the engine ([chapter 208](./logbook/208-drawn-with-the-weight-in-it.md)). Open:
  - **The demo is in the works:** only its chapter links it, not the page of the demos nor the home page. The recipe for the manual is written, and waits with it on the branch `bulldog`.
  - **The shape with no weight** is found once by a script and kept in a file, and by the page, in seconds, only for another stiffness ([chapter 209](./logbook/209-find-it-once.md)): should the engine do it?
  - **Two soft parts that stay caught in each other:** seen by the user, at times, with a damping above 0.5, which is where the page starts again. Not seen in 36 shakes by a script, 12 each at 0.5, 0.7 and 0.9 ([chapter 209](./logbook/209-find-it-once.md)): the way to make it happen is still to be found.
  - **How long the page takes to open on a phone** was not measured.
  - **One stiffness in a body,** and no skin that pulls when it is taut ([theory](./topics/soft-body.md)).
  - **A whole skeleton,** with an animation from a file: what we tried has one or two bones.
- **A body that grows is another body to its contacts:** they start again soft, as for a body made
  inside another. A growth that is felt as a speed is still open ([decision 069](./decisions/069-three-kinds-of-bodies.md), [chapter 143](./logbook/143-ten-oddities.md)).
- **A body added in the row of one that left in the same turn** takes its neighbours for a step *(read)*.
- **`reset` with no position** puts a body back where it was last told to be, not where it is: by
  design, since nothing is read back from the GPU. Reading where a dynamic body is ([decision 070](./decisions/070-a-body-as-who-uses-the-engine-says-it.md)).
- **A body kept awake sinks:** 2 mm into the floor in 40 s, if it never sleeps. **One made thicker with
  `reshape` on the floor** falls asleep about 1 cm in it. Both alone, with nothing soft near
  ([chapter 202](./logbook/202-a-jelly-on-a-crate.md)).
- **How the bounce sits** with sleep, kinematic bodies and a soft landing ([decision 095](./decisions/095-bodies-bounce-in-a-pass-on-speeds.md)).
- **The order of `add`** decides who holds a contact: a large body under many is added last ([decision 071](./decisions/071-a-world-for-the-bodies.md)).

## World, walls, gravity

- **A box on a ground with hills:** an edge of it across a ridge is pushed by its nearest face,
  not along the way between the two edges; ridges are tried under 8 squares each way at most.
- **A crate slides 6% farther than its friction asks** on a slope of 20°, 3.20 m in 2 s for
  3.02, on a wall that leans as on a ground of heights; and one that should stay creeps 1.6 cm
  in 2 s ([chapter 148](./logbook/148-a-crate-on-a-ridge.md)).
- **A long capsule on rough ground:** its points are farther apart than it is wide past 8 radii of
  length. **A body pushed up from under the ground** ends 9 mm low. **What the ground costs for
  bodies:** not measured.
- **What a ground with hills costs:** 5 to 15% more a step under a deep heap, 30 to 50% under one
  layer, measured on a busy Mac. To measure on a quiet one and on a phone, and to find where it
  goes ([chapter 146](./logbook/146-sand-on-hills.md)).
- **A ground finer than a particle** is refused: a particle is tried against 3 squares each way.
  **Where the ground ends** things fall: walls of its own? Left open by the
  three: the names of the options, holes, a material for each square, the cap on triangles for
  a body, where the contacts with the ground are kept.
- **What the user wants of a ground with hills, later** (December 15, 2026; "only ideas"): a
  ground changed in real time, with bulges and digs, also by the bodies that move on it; a ground
  moved at every frame by a noise; very large places, as a ground in chunks, or one that moves
  with what is looked at, its texture written again. A shader
  that writes the heights is built ([chapter 150](./logbook/150-a-ground-that-waves.md)), and a ground that moves carries the rigid
  bodies on it ([chapter 151](./logbook/151-a-ground-that-carries.md)); passes of one's own read what they wrote a step before and dig
  ([chapters 152](./logbook/152-passes-of-ones-own.md) to [155](./logbook/155-one-way-to-write-the-ground.md)). What is still missing: a part of the grid given alone, as
  numbers; the same function for the shader that draws.
- **Particles on a ground that moves** follow it within 2 to 8 mm, with a speed 5% short: they
  are not given how far it goes. **A ground that moves sideways,** as a belt: not built.
- **A step in which passes of one's own write the ground wakes every rigid body,** also those
  far from what was written; and what such a step costs on a full scene is not measured: two
  bodies only, one run ([decision 113](./decisions/113-one-way-to-write-the-ground-with-passes.md)). **A helper** that makes the pipeline and the bind
  group of such a pass from a shader.
- **The ridges under a box** still take the places for slopes that its corners leave, in the
  order found ([chapter 154](./logbook/154-a-ground-that-gives-way.md)).
- **The cost of the ground for rigid bodies** after decision 112, one more read for each sphere
  and the touches found before they are placed: not measured.
- **The demo of the ground that gives way:** a crate presses as the cylinder around it; other
  things "to be understood" with passes of one's own, as the user said, are still to find.
- **A ball or a capsule wider than about two squares of the ground** is tried against 6 squares
  each way, a box against the ridges of 8: past that a bump can be missed, and nothing refuses
  it.
- **A ground is centered on the origin,** one for a world, and cannot be taken away ([decision 079](./decisions/079-a-ground-one-adds.md)).
- **Walls:** more than 6, that move, that carry what lies on them ([decisions 084](./decisions/084-walls-as-things-met-by-bodies-and-particles.md), [085](./decisions/085-a-wall-travels-where-it-is-told.md)).
- **Gravity:** toward a plane, by other rules; sleep when it changes ([decision 078](./decisions/078-gravity-as-sources-that-add-up.md)). The user has an idea of how a scene says its gravity, not yet told.
- **Whether the low-level exports stay public** ([decisions 071](./decisions/071-a-world-for-the-bodies.md), [076](./decisions/076-one-world.md)).
- **Drawing between two steps** ([chapter 200](./logbook/200-the-half-step-that-waits.md), [decision 133](./decisions/133-the-time-left-over-is-public.md)): `world.softBuffer` has no speeds, so soft bodies given as a shape cannot be drawn ahead; the demos do not use `world.alpha` yet; not looked at on a screen at 120 Hz, nor in Safari.
- **The row of a body is all zeros until the first step runs,** seen in Chrome 160 ([chapter 200](./logbook/200-the-half-step-that-waits.md)): on a screen at 120 Hz the first frame draws no body. Not looked into.

## Around the engine

- **Hulls and bodies of several parts on a phone:** the user opened the website as put online after chapter 170 on the phone, December 17, 2026: "it works". Not timed there; the cure of chapter 171 went online with 0.21.0, and was not opened on the phone.
- **Safari and a phone:** the ground with hills is checked on both: every scene of chapters 146 to 149 in Safari on the Mac, and the demo of the hills, with its image loaded as ground, on the user's iPhone (December 15, 2026: "it all runs"). The demos of the waves and of the ground that gives way too, after the site was published with chapters 150 to 154 (December 15, 2026: "it all runs"). Not timed there. The steps before those, 143 and 144, were not opened on a phone.
- **A new series of benchmarks,** with the limits of each device; one day, side by side with three-avbd on the same demos.
- **The manual:** the pages on drawing with other renderers are all written, PixiJS 3D the last ([chapter 175](./logbook/175-a-copy-that-stays-on-the-gpu.md)): it reads a copy of the world's rows made on the GPU at every frame, not timed, through one field `@pixi/3d` 0.1.0 marks as internal; to ask its authors whether a batch could take a buffer from outside; not tried with it: the device given to PixiJS, shadows, ropes and cloths as surfaces, compounds. Those for WebGPU with no library, Babylon.js and vgpu ([chapter 172](./logbook/172-three-other-renderers.md)) and for TypeGPU ([chapter 174](./logbook/174-shaders-in-typescript.md)) are written: each longer than the page of three.js; none opened on a phone; ropes, hulls and compounds not drawn with Babylon.js or vgpu, ropes and cloths not with TypeGPU, compounds with none; with TypeGPU, `tsover`, its TypeScript with `*` between vectors, is not tried; the live examples have no picture.
- **What renderers asked of the engine:** three things are built ([chapter 173](./logbook/173-a-struct-a-label-a-buffer-that-lasts.md), [decision 120](./decisions/120-what-a-renderer-is-given.md)). Left: the buffers of the particles are still destroyed at once by `clear()`; `world.bodyBuffer` throws before `init` where `world.particles.buffer` is undefined; triangles for a compound, as a hull has; what the world needs of a device as a constant; the page of Babylon.js still counts the offsets of a row by hand. From TypeGPU ([chapter 174](./logbook/174-shaders-in-typescript.md)): the row of a body as data too, names, types and offsets, since a library that wants a schema cannot use `BODY_WGSL` and types the 13 fields again; `SHAPE_HULL` is not exported by the package, where the three other shapes are.
- **From reading the manual against the code** ([chapter 181](./logbook/181-the-manual-read-by-a-stranger.md)): the cloth recipes of the pages for WebGPU,
  Babylon.js and vgpu never run; drawing only the loose particles as spheres, next to a cloth
  drawn as a surface, has no recipe (the spheres hide the cloth); `test/tshirt-convert.test.ts`
  timed out at 5 s twice in a full `npm test` on December 18, and passed alone; the study route
  of `docs/README.md` leaves items 3 and 4 unchecked, though chapters studied engines and web
  projects; whether the Mac of the measures is named rightly as "a Mac with an Apple M1".
- **WebGPU mini guides** for what the page with no library uses for the first time: the render pipeline, the depth texture, the canvas context, vertex buffers, constants given to a pipeline. Not written.
- **A block of particles that flies up:** layers of the block of the first program of the manual rose to 4.7 m in the first second, read from the buffer by an agent ([chapter 172](./logbook/172-three-other-renderers.md)). *(not run again)*
- **Renderers:** helpers for three.js, as a second package or as examples ([decision 072](./decisions/072-no-three-js-where-we-simulate.md)); a pull request to three.js for buffers it did not make ([decision 012](./decisions/012-renderers-read-the-gpu-buffer.md)).
- **The destruction library** of the author of three-avbd: to look at when it is out.
- **Two notes of the linter** that are not ours to this step: `docs/topics/friction-mixing.mjs`, `examples/bounce/measure-particles.ts`.

## Closed

- **January 2, 2027, [chapter 209](./logbook/209-find-it-once.md).** The seconds that the mannequin took at every start to find the shape with no weight: 3.9 of 4.6 on our Mac. A script finds it once for each size, and the page opens in about one second.
- **January 2, 2027, [chapter 208](./logbook/208-drawn-with-the-weight-in-it.md).** What was missing for a character with soft parts, but for more than one stiffness: bones as bodies that the page moves, one skin over what is soft and what is not, and a soft part that starts already hanging, by a shape at rest found in a few rounds.
- **December 31, 2026, [chapter 207](./logbook/207-a-table-that-turns.md).** A kinematic body that turns, open since [decision 069](./decisions/069-three-kinds-of-bodies.md), and among particles: `turnTo`, checked against a pencil and in sand (decision 138, accepted). Found and cured on the way: what `moveTo` moved went by jerks on most screens, at 1.3 or 2.7 m/s in place of 2 at 90 Hz, and what lay on it slid off, at 90 Hz the back and at 50 the front; and a platform slower than 3 cm/s left a sleeping crate behind.
- **December 31, 2026, [chapter 206](./logbook/206-ask-then-change.md).** Two faults of the joints of 0.24.0. A joint read up to two thirds more force than it held where its body was within 10 cm of something it did not touch, so a `breakForce` could go off at once: a body with joints now leaves out the contacts that are open and do not push. And in a heap of falling dolls two joined bodies could take the same color at once and fly off, up to 4254 m/s, in 10 falls of 120: now one asks, and changes in the round after, one of two at a time; none of 120. Also where joints come in while the world runs: a net of 420 balls had 10 joined pairs of one color in its first step, now none.
- **December 30, 2026, [chapter 205](./logbook/205-the-fourth-number.md).** A ball thrown away at 300 km/s among particles, which stood here for a few hours as a fault of the engine, also on npm: it was our scene, with three numbers a particle in place of four, so that coordinates were read as 1 / mass, some below 0. `Particles` now refuses a 1 / mass below 0 and what is not a number.
- **December 30, 2026, [chapter 204](./logbook/204-a-wheel-a-door-a-doll.md).** Joints between bodies, five types with motors, springs, ends and breaking, and ropes and cloths tied to a rigid body, both ways, with one demo of all. Two joined bodies could share a color when both changed it at once, which this page called never seen: cured in chapter 206. Decided on the way, and accepted by the user: the words, how fast a gap closes, who makes the tether (decision 137).
- **December 30, 2026, [chapter 202](./logbook/202-a-jelly-on-a-crate.md).** What `pin` holds could not go with a body that moves: a rigid body can hold it, and feels it (decision 135). A post hit by a ball that stayed up to 5 cm off its place: the rule that stops what hardly moves is off for a body with a part held. Found and cured on the way, for every soft body: hits between soft and rigid ones that lost up to 40% of their momentum, and a crate on a jelly that jumped each time it fell asleep.
- **December 30, 2026, [chapter 201](./logbook/201-a-foot-in-the-ground.md).** Marbles that fell through a ground with hills for the first two seconds of a world with hundreds of fixed bodies side by side: those had contacts with each other and with the ground, and left no place in the list *(from the code: how full it was, nobody read)*. And a soft body given as a shape can now be held, by a region (decision 134).
- **December 29, 2026, [chapter 200](./logbook/200-the-half-step-that-waits.md).** Who makes motion smooth between two steps, open since [decision 005](./decisions/005-fixed-timestep.md): the world gives `world.alpha`, and the renderer draws ahead (decision 133).
- **December 29, 2026, [chapter 199](./logbook/199-never-out-of-the-far-side.md).** A rigid body that ended inside a soft one and stayed, thrown fast or with a soft body falling on it, and a soft body left hanging on a thin plate: a point of the surface now leaves a rigid body on the side its own body is on. In the demo `jelly` 26 starts of 80 before, none now.
- **December 29, 2026, [chapter 198](./logbook/198-the-surface-it-is-drawn-with.md).** Soft bodies made of the world's particles: as many as the grains are small, touched as an egg tray, cut by a taut rope, thinner parts left out, no stiffer than 460 kPa, not grabbed. A soft body is now a lattice of its own, met on its true surface.
- **December 29, 2026, [chapter 197](./logbook/197-a-doughnut-through-itself.md).** A soft body that does not meet itself: a doughnut hit by the ball under the pointer went through itself and stayed folded, 3 to 6 of 12 at each hit. Two of its particles that were not neighbours now push each other, and a rigid body moves its particles a radius at most in a substep: none of 12, at 8 and at 30 m/s.
- **December 29, 2026, [chapter 196](./logbook/196-a-material-not-a-pull.md).** A soft body that folds flat and has no volume of its own, as the manual said: one given as a shape is now a material that holds its shape and its volume. And a particle under a rigid body went through the floor in a world with a rope, a cloth or a soft body: it is held, where every particle has the world's radius.
- **December 19, 2026, [chapter 192](./logbook/192-legs-on-a-mesh.md).** The points of a compound on a mesh, chosen by height: now by how
  near the mesh they are.
- **December 19, 2026, [chapter 191](./logbook/191-a-table-on-a-ridge.md).** The ridges of a ground with hills under a compound: tried under
  each of its box parts.
- **December 19, 2026, [chapter 189](./logbook/189-two-cures-built.md).** A particle pushed out of one part only of a compound, and the
  points of a compound on hills chosen by height: both cured, also with box parts that overlap, and checked in Safari.
- **December 19, 2026, [chapter 187](./logbook/187-asked-once.md).** What is under a particle on a mesh asked once a substep and kept
  as planes, as proposed in chapter 185.
- **December 18, 2026, [chapter 186](./logbook/186-a-crate-on-its-edge.md).** Compounds on the edges of a mesh, and an edge of a box against an edge of
  a mesh.
- **December 18, 2026, [chapter 184](./logbook/184-the-grid-against-the-tree.md).** The grid against the tree, for particles on a mesh.
- **December 18, 2026, [chapter 183](./logbook/183-a-thickness-that-costs-nothing.md).** The cost of crates on a fine mesh, which was the thickness and not the
  edges, and the cost of a thickness for particles, timed and cured.
- **December 18, 2026, [chapter 182](./logbook/182-a-crate-on-the-edge-of-a-table.md).** The edges of a mesh under boxes and hulls, and a thickness for a
  mesh.
- **December 18, 2026, [chapters 179](./logbook/179-a-bridge-over-hills.md) and [180](./logbook/180-a-ball-on-a-knot.md).** A mesh beside a ground with hills, and rigid
  bodies on a mesh.
- **December 18, 2026, [chapters 177](./logbook/177-a-tree-walked-with-no-memory.md) and [178](./logbook/178-sand-on-a-knot.md).** A mesh that does not move, prepared on the CPU, and
  particles that meet it.
- **December 18, 2026, [chapter 176](./logbook/176-a-surface-with-no-inside.md).** Meshes that do not move, studied: how engines find triangles, cure
  the seams and deal with no thickness, and a hypothesis for FORCE.
- **December 18, 2026, [chapter 181](./logbook/181-the-manual-read-by-a-stranger.md).** The manual, the skill, the guides and the README
  read against the code: the pages that had fallen behind fixed, an API page for hulls and
  compounds, three pages on walls and the ground, ropes and cloths, materials and gravity, and a
  live example that runs the three.js page's code.
- **December 18, 2026.** `HullFace` and `HullEdge` taken out of the package's exports: they typed
  fields of a hull that are internal. Chosen by the user.
- **December 18, 2026, [chapter 175](./logbook/175-a-copy-that-stays-on-the-gpu.md).** A page of the manual on drawing with PixiJS 3D, the last renderer
  asked for, with an example that runs in Chrome and in Safari.
- **December 18, 2026, [chapter 174](./logbook/174-shaders-in-typescript.md).** A page of the manual on drawing with TypeGPU, with an example that
  runs in Chrome and in Safari.
- **December 18, 2026.** The website did not build on GitHub after `vgpu` came in: pnpm 11 there does not read the `pnpm` field of
  `package.json` and stops at a dependency with a script to run. `pnpm-workspace.yaml` says it for pnpm 11.
- **December 18, 2026, [chapter 173](./logbook/173-a-struct-a-label-a-buffer-that-lasts.md).** The row of a body as WGSL text, labels on the buffers, a buffer of the
  bodies that lasts through `init`; `skipLibCheck` and `vgpu` installed with its scripts off, kept by the user.
- **December 18, 2026, [chapter 172](./logbook/172-three-other-renderers.md).** Pages of the manual on drawing with WebGPU and no library,
  Babylon.js and vgpu.
- **December 17, 2026, [chapter 171](./logbook/171-a-lever-under-a-ball.md).** Why a dumbbell rolled farther than a ball, and what a body
  of several parts costs.
- **December 17, 2026, [chapters 168](./logbook/168-a-body-of-several-parts.md) and [169](./logbook/169-parts-that-touch.md).** Bodies made of several parts, the next shape of
  [decision 091](./decisions/091-the-order-of-new-shapes.md), with a demo.
- **December 17, 2026, [chapter 167](./logbook/167-how-many-neighbours.md).** How many neighbours a body can have is set when a world is
  made.
- **December 17, 2026, [chapter 163](./logbook/163-where-the-time-of-a-hull-goes.md).** Where the time of a hull goes, measured; a capsule against a
  hull no longer the costliest pair.
- **December 17, 2026, [chapter 162](./logbook/162-all-together.md).** A demo with every rigid body and loose particles in one world, asked by the user.
- **December 17, 2026, [chapter 161](./logbook/161-a-hull-against-the-rest.md).** A hull against balls, capsules, particles and a ground
  with hills: no longer the box around it.
- **December 17, 2026, [chapters 159](./logbook/159-a-hull-on-the-floor.md) and [160](./logbook/160-hull-against-hull.md).** A body with a convex hull, against walls, boxes and
  other hulls; a demo of hulls.
- **December 17, 2026, [chapter 158](./logbook/158-a-hull-from-points.md).** How a hull is written by who uses the engine: [decision 115](./decisions/115-a-hull-from-points.md)
  accepted by the user.
- **December 17, 2026, [chapter 157](./logbook/157-four-numbers-a-texel.md).** Whether a compute shader reads a texture of four 32-bit
  numbers a texel beside 8 storage buffers, on the iPhone too: it does.
- **December 17, 2026, [chapter 156](./logbook/156-a-film-around-points.md).** Convex hulls studied together in chat, and how a hull is
  kept: [decision 114](./decisions/114-how-a-hull-is-kept.md) accepted by the user.
- **December 17, 2026, [chapter 155](./logbook/155-one-way-to-write-the-ground.md).** Which of the two ways to write the ground with passes
  of one's own to keep: `ground.compute`, whose function may say it wrote nothing; `ground.texture`
  and `wrote` taken away. [Decision 113](./decisions/113-one-way-to-write-the-ground-with-passes.md) accepted by the user.
- **December 15, 2026, [chapter 154](./logbook/154-a-ground-that-gives-way.md).** The third demo of the ground, with passes of one's own: a
  ground that gives way. The four slopes a body keeps, filled by depth for a capsule and the
  corners of a box; bodies no longer float over narrow pits. [Decision 112](./decisions/112-a-plane-only-where-it-is-the-ground.md) accepted by the user.
- **December 15, 2026, [chapter 153](./logbook/153-two-demos.md).** The demo of the hills made into two, a ground that stays and a
  ground that waves, each with a small panel.
- **December 15, 2026, [chapter 152](./logbook/152-passes-of-ones-own.md).** Passes of one's own for the ground; a ball that sank into
  the sides of a bowl.
- **December 15, 2026, [chapter 151](./logbook/151-a-ground-that-carries.md).** The speed of the ground: rigid bodies no longer sink into a
  ground that rises. [Decision 110](./decisions/110-a-ground-that-moves-carries.md) accepted by the user.
- **December 15, 2026, [chapter 150](./logbook/150-a-ground-that-waves.md).** A ground written by a shader on the GPU, at every frame, and read
  back; waves in the demo. [Decision 109](./decisions/109-a-ground-written-by-a-shader.md) accepted by the user.
- **December 15, 2026.** [Decision 107](./decisions/107-the-slopes-of-the-ground-are-walls-to-a-body.md) accepted by the user: the slopes of the ground are walls to a body,
  4 sets of contacts, a capsule tried at points along its core.
- **December 15, 2026, [chapter 149](./logbook/149-a-ground-given-again.md).** A ground whose size and fineness are set freely and whose
  heights are given again while the world runs; an image loaded as the ground in the demo; a
  rigid body wider than a square, tried against 6 squares in place of 3.
- **December 15, 2026, [chapter 148](./logbook/148-a-crate-on-a-ridge.md).** Boxes on a ground with hills: the three steps of decisions 104
  to 106 are built.
- **December 15, 2026, [chapter 147](./logbook/147-a-ball-down-a-hill.md).** Rigid balls and capsules on a ground with hills, the second
  of the three steps.
- **December 15, 2026, [chapter 146](./logbook/146-sand-on-hills.md).** Particles on a ground with hills, the first of the
  three steps of decisions 104 to 106; the texture of heights read on the iPhone.
- **December 15, 2026, [chapter 143](./logbook/143-ten-oddities.md).** Nine of the ten oddities
  found writing the manual: `reshape` that jumped back; errors that came late; a body moved or
  added asleep; substeps of bodies after particles; the second grid after `clear`; rounds said 1
  to 8; `WovenThing` and the internal methods in the types; a particle larger than the world's
  radius; two comments in `bodies.wgsl`. The tenth, the hash of decision 050, moved up to the faults.
  And sizes beyond 4 to 1 ([decision 035](./decisions/035-sizes-up-to-four-to-one.md)): the user
  chose that they stay advice, not refused.
