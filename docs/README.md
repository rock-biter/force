# FORCE documentation

This is where we tell how FORCE gets built, one step at a time. If you are new here, start with the logbook.

## Logbook

| # | Chapter | In one line |
| --- | --- | --- |
| 000 | [The Launch](./logbook/000-the-launch.md) | From an empty folder to the first 1000 particles on the GPU |
| 001 | [The Flip Book](./logbook/001-the-flip-book.md) | What a physics engine does, in five questions |
| 002 | [The Toolbox](./logbook/002-the-toolbox.md) | The rules and skills for working with Claude |
| 003 | [The Map](./logbook/003-the-map.md) | Keeping track of what we studied and what we only heard of |
| 004 | [The Detour](./logbook/004-the-detour.md) | A few days of study with ChatGPT, brought home and checked |
| 005 | [The First Pages](./logbook/005-the-first-pages.md) | What "studied" means, and our first two theory pages |
| 006 | [The Decision Log](./logbook/006-the-decision-log.md) | Writing down what we chose for the engine, and why |
| 007 | [The Open Door](./logbook/007-the-open-door.md) | How anyone can suggest what to study, and how we check it |
| 008 | [The First Loop](./logbook/008-the-first-loop.md) | The fixed-step loop and semi-implicit Euler, running on the GPU |
| 009 | [The First Picture](./logbook/009-the-first-picture.md) | A debug viewer on three.js, drawing straight from the engine's GPU buffer |
| 010 | [The Ground](./logbook/010-the-ground.md) | Particles bounce on a flat ground, the simplest way |
| 011 | [The Living Map](./logbook/011-the-living-map.md) | The topic map as a graph in 3D, with its dates and a timeline to replay it |
| 012 | [The Family Tree](./logbook/012-the-family-tree.md) | The papers behind particles and rigid bodies: two branches, a newcomer, and a warning about floats |
| 013 | [The Hidden Brake](./logbook/013-the-hidden-brake.md) | Our first paper read in full: Jakobsen's Verlet is our integrator, and projection hides a brake |
| 014 | [The Mirror](./logbook/014-the-mirror.md) | Catto's paper of 2005: the same loop on velocities, a memory to build, and a smaller brake |
| 015 | [The Stiff Spring](./logbook/015-the-stiff-spring.md) | Box2D's Soft Step: small steps instead of rounds, rules as stiff springs, and a chain that sags |
| 016 | [The Same Road](./logbook/016-the-same-road.md) | Jolt, PhysX and Rapier: the many rounds of 2005, a move to small steps, and Soft Step taken whole |
| 017 | [Taking Turns](./logbook/017-taking-turns.md) | PhysX on the GPU: rules take turns picked on the CPU, copies past a ceiling, and an explanation left halfway |
| 018 | [Half a Box](./logbook/018-half-a-box.md) | The copies again, one idea at a time: an average, one box per round, and a share of the mass so no push is lost |
| 019 | [The Price of Copies](./logbook/019-the-price-of-copies.md) | Turns and copies on a hanging chain: copies need four times the rounds, and springs sag twice as much |
| 020 | [A Cheap Launch](./logbook/020-a-cheap-launch.md) | What one more dispatch costs in WebGPU: almost nothing to launch, the work inside, and twenty times more when sent alone |
| 021 | [A Short Trip](./logbook/021-a-short-trip.md) | Data read back from the GPU to JavaScript: a quarter of a millisecond on our Mac, back before the next frame, and a step that becomes asynchronous |
| 022 | [The Bell That Rang Early](./logbook/022-the-bell-that-rang-early.md) | The same measures on an iPhone 16 Pro: launches and trips stay cheap, and a stopwatch that rang before the work was over |
| 023 | [The First Free Turn](./logbook/023-the-first-free-turn.md) | Sorting contacts into turns in JavaScript, the way Box2D does: cheap up to 100 000, cheaper with memory, and a ceiling |
| 024 | [Twenty-Seven Cells](./logbook/024-twenty-seven-cells.md) | How particles find the ones they touch on a GPU: a grid, two ways to fill it, and the test between two spheres |
| 025 | [The Pillow](./logbook/025-the-pillow.md) | Pushing particles apart with a spring: no turns on a GPU, but too soft it sinks and too stiff it blows up |
| 026 | [The Marble in the Pocket](./logbook/026-the-marble-in-the-pocket.md) | Pushing particles apart by moving them: the sum goes too far, the average sinks, and eight ideas of the user tried in 3D |
| 027 | [The Stored Nudge](./logbook/027-the-stored-nudge.md) | Pushing particles apart by changing velocities: Catto's two pieces, a nudge that keeps coming back, and Box2D's relax rounds at twice the price |
| 028 | [The Ranking](./logbook/028-the-ranking.md) | Every way at the same low price: a tuned spring first, half and half on positions next, velocities out |
| 029 | [Heavy on Light](./logbook/029-heavy-on-light.md) | Particles of different masses: a light one under a heavy one sinks, and two ideas of the user fix it, compressed masses and levels in the pile |
| 030 | [The Lazy List](./logbook/030-the-lazy-list.md) | Both finalists on the GPU: the same cost, a list of neighbours made only when needed, and half and half chosen |
| 031 | [The Yellow Ball](./logbook/031-the-yellow-ball.md) | FORCE+ live on the GPU: up to 100 000 particles, a ball under the pointer, and bounces left to fix |
| 032 | [Two Kinds of Bounce](./logbook/032-two-kinds-of-bounce.md) | Why landing particles bounce: too far in one step, or skating with no friction, and not the pop we suspected |
| 033 | [The Speed Limit](./logbook/033-the-speed-limit.md) | No particle faster than one radius per substep: 2 substeps and 12 m/s stop the splashes at almost no cost |
| 034 | [The Box on the Ramp](./logbook/034-the-box-on-the-ramp.md) | Friction by moving positions: exact on a slope, piles stand and the skating stops, but the slope of a pile changes with the substeps |
| 035 | [The Grid Stays Still](./logbook/035-the-grid-stays-still.md) | A box that tilts: turning gravity instead made the corners explode, so the grid stays fixed and the box turns inside it |
| 036 | [The Address Book](./logbook/036-the-address-book.md) | Four places per cell lose particles under pressure; a list sorted by cell loses none, and a hashed table gives it 1 MB instead of 78, read slower |
| 037 | [The Lonely Thread](./logbook/037-the-lonely-thread.md) | The first suggestion from a reader, on how GPU threads share a running sum: ours costs 0.2 ms with the table and 9 ms with a slot per cell, and not where we expected |
| 038 | [One Hundred Twenty-Five Cells](./logbook/038-one-hundred-twenty-five-cells.md) | A clock for every shader of a step: the lists of neighbours read 125 cells, not 27, and cells as wide as the lists look halve a step |
| 039 | [Far Apart in Memory](./logbook/039-far-apart-in-memory.md) | Why the hashed table was the slowest: its neighbouring cells are scattered in memory. With wide cells the gap almost closes, and 4 places per cell lose particles |
| 040 | [The Table](./logbook/040-the-table.md) | A hash that keeps rows of cells together makes the hashed table as fast as the grid at 100 000 particles: chosen for the engine, and now what the pages run |
| 041 | [Next to Each Other](./logbook/041-next-to-each-other.md) | Particles moved into the order of their cells, as Green and FleX do: the lists take a third of the time, and on a grid the pushes take half, which the table does not get |
| 042 | [No Best Way](./logbook/042-no-best-way.md) | The Z-order curve, then a study: what in a project makes one way to keep the cells better than another, measured on fixed scenes and drawn as charts |
| 043 | [Other People's Devices](./logbook/043-other-peoples-devices.md) | A public page runs the benchmark in anyone's browser, a phone too, and prepares a GitHub issue with the numbers; a second clock for devices whose GPU has none |
| 044 | [The First Devices](./logbook/044-the-first-devices.md) | Rules for reading strangers' results as data, a check that flags whatever is not the page's own format, and the first five devices: on an NVIDIA card memory order hardly matters |
| 045 | [A Million, and One Pass](./logbook/045-a-million-and-one-pass.md) | A million particles in a box that grows, friction that read every neighbour twice and now reads it once, and 3 rounds in each of 2 substeps in place of 6 rounds in one |
| 046 | [A Promise Not Yet Kept](./logbook/046-a-promise-not-yet-kept.md) | Soft shadows for the debug viewer: the depth promise that browsers do not take yet, and the choice to shade once per pixel |
| 047 | [Once per Pixel](./logbook/047-once-per-pixel.md) | The shadows built and every way of drawing timed, up to a million particles: with shadows, light worked out once per pixel always wins |
| 048 | [Big and Small](./logbook/048-big-and-small.md) | Particles of different sizes, tried by script in 3D: fine up to 2 to 1, then the lists of neighbours overflow and a heavy sphere on light ones is too much |
| 049 | [A Radius Each](./logbook/049-a-radius-each.md) | A page with particles of different sizes, of one material or several: one more buffer on the GPU, and the limit of 8 storage buffers per shader |
| 050 | [The Price of Remembering](./logbook/050-the-price-of-remembering.md) | Are the lists of neighbours still worth their buffers? In random order yes; with the particles in the order of their cells, a step without lists takes about the same |
| 051 | [Read Once](./logbook/051-read-once.md) | A step with no lists in the hashed table too: read each shared slot once, and check the rare case first. In order, faster than with the lists |
| 052 | [What Follows a Particle](./logbook/052-what-follows-a-particle.md) | The properties move with the particles kept in order: sizes and order go together, and a step with sizes takes half the time |
| 053 | [In Order by Default](./logbook/053-in-order-by-default.md) | Particles kept in the order of their cells on every page, and a step with no lists for particles of different sizes too |
| 054 | [Without the Lists](./logbook/054-without-the-lists.md) | The lists of neighbours leave the live pages: every round reads the cells, two buffers are free, and a step takes about the same |
| 055 | [Further Apart](./logbook/055-further-apart.md) | Sizes beyond 2 to 1 on the GPU: cheap and clean enough when spread evenly, slow and deep with two sizes only. The limit goes to 4 to 1 |
| 056 | [What a Spring Is](./logbook/056-what-a-spring-is.md) | The first stop of a study on springs: force and stretch, the pace of a swing, the damper, and the damping ratio |
| 057 | [Three Ways Around](./logbook/057-three-ways-around.md) | The second stop on springs: why a stiff one blows up, and the three ways around it, on one hanging chain simulated in four ways |
| 058 | [How Engines Set a Spring](./logbook/058-how-engines-set-a-spring.md) | The third stop on springs: six engines read in their code. Joints and links, four ways to say how stiff, and the same four numbers in memory |
| 059 | [A Name, or a Corrected List](./logbook/059-a-name-or-a-corrected-list.md) | Particles change row at every substep: two ways for a spring to find its ends, timed. Neither wins everywhere |
| 060 | [One by One, or All at Once](./logbook/060-one-by-one-or-all-at-once.md) | How several springs on a particle combine, by script in 3D: half and half blows up on a cloth, the average is soft, one by one is far tighter |
| 061 | [A Dispatch per Group](./logbook/061-a-dispatch-per-group.md) | Springs solved one by one on the GPU, a dispatch per group that shares no particle: a round costs the same, the same tightness ten times less |
| 062 | [The First Ropes](./logbook/062-the-first-ropes.md) | Springs on a live page: 100 ropes of 30 particles hang and swing while their particles change row, with the stretch the script foretold |
| 063 | [A Cloth](./logbook/063-a-cloth.md) | The ropes' springs joined into a net: a cloth hangs, swings and gives way to the ball, with eight groups of springs made by hand |
| 064 | [As Soft as Asked](./logbook/064-as-soft-as-asked.md) | A soft spring got stiffer with every pass: a running total for each spring fixes it. And a wrong sum of ours, found and told |
| 065 | [Two Kinds of Brake](./logbook/065-two-kinds-of-brake.md) | What stops a spring's bounce does not stop a rope's swing: a damping ratio inside each spring, and a drag on every particle |
| 066 | [Against the Fold](./logbook/066-against-the-fold.md) | A spring from each particle to the one two places further resists a cloth's folding: it rounds a sharp corner, and its give sets the crease |
| 067 | [A Hand on the Cloth](./logbook/067-a-hand-on-the-cloth.md) | Curtains, a pile of cloths and a cloth with no gravity, and a pointer that takes hold of a cloth and drags it, firmly in the middle and less around it |
| 068 | [One Page for the Demos](./logbook/068-one-page-for-the-demos.md) | The demos in one page, a card with a picture for each and the one chosen running beside them, with an address that says which |
| 069 | [Three Walls](./logbook/069-three-walls.md) | Why Safari stopped our shader: a bug in WebKit that doubled the work at every `||`, fixed nine days ago; Metal's limit of 256; and https. None is about the device |
| 070 | [A Shape Around a Rope](./logbook/070-a-shape-around-a-rope.md) | Ropes drawn as boxes, cylinders or ribbons: a ring of vertices per particle, and a sideways direction carried down the rope so the shape never twists on its own |
| 071 | [The Gate](./logbook/071-the-gate.md) | Why cloths pass through each other: a cloth of spheres is thin between its particles and has no side. What engines and papers do about it besides more substeps |
| 072 | [Read to the End](./logbook/072-read-to-the-end.md) | The sources of the last study read in full: four things we had wrong, steps per second that are not frames, and two ideas to try, a side kept for a substep and a cap per particle |
| 073 | [Eight Ways to Close a Net](./logbook/073-eight-ways-to-close-a-net.md) | The cloth sources gone through together, one way at a time: triangles close the holes better than squares but rigid ones lock, and three ways need contacts made before two spheres touch |
| 074 | [A Particle in Every Square](./logbook/074-a-particle-in-every-square.md) | A particle that only collides at the middle of every square of a cloth: it wins in a script and is dropped on the GPU. What stays: 3 substeps for cloths, and a hand that gives way |
| 075 | [Which Side You Came From](./logbook/075-which-side-you-came-from.md) | A cap on stretch does not stop a cloth pulled through another; a push along the line two particles had when the substep began does, and is on between two bodies |
| 076 | [Cloths and Loose Particles Together](./logbook/076-cloths-and-loose-particles.md) | Two demos where cloths and loose particles share a scene, a net that catches them and curtains over a heap: the first use of the body a particle is part of |
| 077 | [The Surface of a Cloth](./logbook/077-the-surface-of-a-cloth.md) | Why grains lodge on a cloth of spheres, and a push along the cloth's normal that lets them slide, with a thickness and a rounded edge (decision 047) |
| 078 | [A Surface for Each Cloth](./logbook/078-a-surface-for-each-cloth.md) | A net that catches a pile of cloths: a surface on every cloth is not stable, so cloths push each other with their spheres and the normal stays for a cloth that holds up loose particles (decision 048) |
| 079 | [Engines Made by One Person](./logbook/079-engines-made-by-one-person.md) | Eight game engines made by one developer each: which are open, what they do with physics, and Jolt's hair on the GPU and compute shaders on WebGPU |
| 080 | [From a Model to a Cloth](./logbook/080-from-a-model-to-a-cloth.md) | What a 3D model of a garment needs before it can be a cloth of particles, measured on five meshes, one a T-shirt we made: weld, one layer, even edges, and the flat pattern as the rest shape |
| 081 | [A T-Shirt Shows the Limits](./logbook/081-a-t-shirt-shows-the-limits.md) | The T-shirt made into particles and springs at its real size and dropped in the engine: a first try that shows the limits, too slow for a real world, thin layers that pass through each other, a cloth that moves by itself |
| 082 | [Forty-Three Devices](./logbook/082-forty-three-devices.md) | The rules of chapter 042 read again against 43 devices: they hold, the grid only in a really small world, blocks of 32 in the table (decision 050), and 4 places per cell possible but not advised (decision 051) |
| 083 | [A Die on the Table](./logbook/083-a-die-on-the-table.md) | How engines hold a rigid body, spheres or a shape in math, and how they solve its contacts on a GPU: colors on contacts or on bodies, an overflow, a memory for each contact. The choice is still open |
| 084 | [A Particle That Jumps to Balance](./logbook/084-a-particle-that-jumps-to-balance.md) | AVBD tried on our particles and cloths by script: piles still, springs tighter, the floating T-shirt in its place, 1 to 3 cm of drift where ours had 126 cm. Its cost on a GPU is not known yet |
| 085 | [Two Engines on WebGPU](./logbook/085-two-engines-on-webgpu.md) | How webphysics and three-avbd run AVBD on a GPU: 8 storage buffers or 10, each color launched for all bodies or for its own, contacts remembered at a price. Neither makes particles touch each other |
| 086 | [Who Moves Whom](./logbook/086-who-moves-whom.md) | Our particles touching rigid crates, by script in eight ways on twelve scenes: under a load, rigid bodies solved last, fixing at once the overlap the substep made, held best; a crate of particles locks into what it lies on, and slides when pushed out along its true shape |
| 087 | [A Row for Each Material](./logbook/087-a-row-for-each-material.md) | A particle's last free number becomes the number of a row in a small table of materials, kept in a uniform: friction, how its body is solved, and room for what we do not know yet |
| 088 | [Crates on the GPU](./logbook/088-crates-on-the-gpu.md) | The first rigid bodies on the GPU: crates on a floor and on each other, solved by AVBD with friction. A remembered force that threw crates away, capped; a step that waited for long threads, from 10.3 to 2.8 ms; a grid of cells for the neighbours |
| 089 | [Crates That Hold](./logbook/089-crates-that-hold.md) | Piles where no crate ends more than 1 cm into another, and towers that stand still from the first step: more places for neighbours, contacts that begin stiff, an old overlap pushed out slowly, a rehearsal before a scene starts; and the cost, from three-avbd's ways |
| 090 | [What a Step Costs](./logbook/090-what-a-step-costs.md) | A clock on every pass of the crates: contacts in 64 bytes, nothing found again for what did not move, sleep for what is at rest; a pile of 20 000 at rest from 36 to 5 ms a step. How to cut a step, and a measure of ours that was wrong |
| 091 | [A Column on a Spring](./logbook/091-a-column-on-a-spring.md) | A tower of crates that landed and rose again by 17 cm: each contact kept pushing with the force that had stopped the crates above. A contact whose points move apart now forgets it: 6 cm |
| 092 | [A Hand on the Pile](./logbook/092-a-hand-on-the-pile.md) | A ball under the pointer that pushes the crates it meets, at a point, so that it also turns them, and wakes those asleep |
| 093 | [Grains and Crates](./logbook/093-grains-and-crates.md) | Our particles and the crates in one page, each pushing the other; a page that broke one start in two, and how the cause was found by counting starts; particles that wake a crate |
| 094 | [Grains That Stay on a Slope](./logbook/094-grains-that-stay-on-a-slope.md) | Friction between a particle and a crate, by the rule two particles use; on a slab at 20° the grains stay with µ 0.45 and slide off with 0.3 |
| 095 | [Crates on the Demos Page](./logbook/095-crates-on-the-demos-page.md) | Four demos of the crates, each with a small panel; crates dropped one by one, at different times; a cloth that does not hold a crate yet |
| 096 | [A Pile That Never Rests](./logbook/096-a-pile-that-never-rests.md) | A pile left alone still moved after two minutes; no single cause found; a particle that moved less than a part of what gravity alone moves it now stays where it was |
| 097 | [A Cloth That Holds a Crate](./logbook/097-a-cloth-that-holds-a-crate.md) | A crate went through a net: four faults and a remedy for each, the cloth's normal, tethers, a push that only stops, a particle that gives way little by little; switches of a panel for now |
| 098 | [A Contact Made in Advance](./logbook/098-a-contact-made-in-advance.md) | How three-avbd lets particles hit particles and stops fast bodies: a contact made before the two touch, that pushes only if the step would make them overlap; what it gained and what it broke |
| 099 | [Their Fold, on Our Page](./logbook/099-their-fold-on-our-page.md) | The fold that three-avbd's cloth passes through at 60 steps a second, run on our page: ours holds with one substep, and breaks only with a cloth three times as tall and no speed limit |
| 100 | [A Net in No Wind](./logbook/100-a-net-in-no-wind.md) | A net under crates at rest kept moving: more friction inside the cloth made it worse, a rest threshold of its own for a cloth's particles stopped it; a crate lies on the cloth at half its thickness |
| 101 | [Their Pile, on Our Page](./logbook/101-their-pile-on-our-page.md) | The pile of cloths three-avbd drops on a ball and a cube, run on our page: level up to 8 cloths, then ours pass through each other where theirs hold 64; a ball and a cube made of held particles, since we have no fixed shapes |
| 102 | [A Ball That Rolls](./logbook/102-a-ball-that-rolls.md) | A body says its shape, in 96 bytes; a rigid ball, one point of contact that does not turn with it; it rolls down a slope as the book says, by friction alone; and a rolling resistance, so that it stops |
| 103 | [Gravity Toward a Point](./logbook/103-gravity-toward-a-point.md) | Balls among particles and on a net, six new demos, and one where gravity pulls toward a point: where "down" was written, and what followed the change by itself |
| 104 | [A Wall and a Ball](./logbook/104-a-wall-and-a-ball.md) | Walls of bricks and balls to shoot at them; a wall asleep that woke one step too late, a list of contacts that ran out without a word, and a fast blow that makes energy; heaps start with a gentler level strength |
| 105 | [A Hand That Is a Body](./logbook/105-a-hand-that-is-a-body.md) | The first step toward the engine's own code: what the examples hold, three kinds of bodies as other engines have, and the ball of the pointer as a kinematic body, one the user moves, with three small changes in the shaders |
| 106 | [A Table of Bodies](./logbook/106-a-table-of-bodies.md) | The first code of the engine in the package: a table that says what a body is to who uses FORCE, sizes as in three.js, three commands that act before the next steps; the crates' demos build their scenes with it |
| 107 | [A World of Bodies](./logbook/107-a-world-of-bodies.md) | The rigid bodies run from the package: their shader, their passes and a world made in three lines; a page that uses nothing else; a slab added first let the crates through, for a contact is kept by the lower row of two bodies |
| 108 | [The Particles Move In](./logbook/108-the-particles-move-in.md) | Particles, ropes and cloths run from the package: 27 shaders, who compiles them and who runs them, moved in two cuts and compared page by page; the scene is given from outside, and the simulation knows nothing of three.js |
| 109 | [One Hand](./logbook/109-one-hand.md) | The shader of the bodies cleaned: every crate is a body, and the old ball of the pointer is gone, its place taken by a kinematic body on every page; a soft landing stays as an option; a cut too wide, found by the first run |
| 110 | [Nothing Outside the Engine](./logbook/110-nothing-outside-the-engine.md) | The ball of the pointer is gone as a thing of its own: a kinematic body on every page, which the particles meet as they meet a crate; a grid that takes a large, fast body; the GPU clock read in sends of its own, after a fault that lost the device |
| 111 | [What the Trials Left](./logbook/111-what-the-trials-left.md) | The particles' shaders cleaned of eight switches that only an address turned on; three shaders and a pass of every substep gone; the benchmark keeps its own copies; a radius for each particle costs 5% more than one for all, on a heap of 50 000 |
| 112 | [A Table That Moved the Cost](./logbook/112-a-table-that-moved-the-cost.md) | A table of sizes, each particle pointing to a row, tried on the heap of 50 000: it saves the moving and loses as much in the pushes; two copies of the shaders stay, one radius is the default, and sizes are asked for at the start |
| 113 | [One World](./logbook/113-one-world.md) | One `World` in the package for rigid bodies and particles, the two older ones out; a page made with it alone, crates and 20 000 particles; the page of the heaps not moved yet; particles thrown 18 m up when a heap falls on crates, found and not solved |
| 114 | [As a User Would](./logbook/114-as-a-user-would.md) | The seven demos of rigid bodies written with the world alone: clear, rehearse, set and reset added to it; a tower and a slope the same to the last digit; the tools that measure left the page |
| 115 | [A File for Each Demo](./logbook/115-a-file-for-each-demo.md) | Each demo of rigid bodies in a file of its own, about a hundred lines, with its scene and its panel; what is not physics shared in examples/kit; one world with room for the most, at 5 to 10% |
| 116 | [Gravity and Ground in Other Engines](./logbook/116-gravity-and-ground-in-other-engines.md) | How six engines let one say gravity and the ground: one vector almost everywhere, gravity toward a point only in Godot's regions, a change of gravity that does not wake what sleeps, and no ground unless one adds it: a plane, a grid of heights, a mesh |
| 117 | [More Than One Gravity](./logbook/117-more-than-one-gravity.md) | Gravity as up to 8 sources that add up: a vector, and pulls toward points that move, with a range and three ways to fall with the distance; a gravity scale for each rigid body; bodies woken when a source changes; a ground only if one adds it; 8 sources cost about 1% of a step |
| 118 | [Loose Particles, a File Each](./logbook/118-loose-particles-a-file-each.md) | Six demos of loose particles in a file each, on the world: settings of the solver, walls that turn, the speeds; small particles that hung in the air; and particles thrown away by crates, which were particles of 1 kg under bodies of 30 |
| 119 | [Ropes and Cloths in Other Engines](./logbook/119-ropes-and-cloths-in-other-engines.md) | How Jolt, PhysX, Bullet, Godot, Unity, MuJoCo and three-avbd let one say a rope or a cloth: a general list of points, springs and triangles with builders on top in five of them, groups of springs made by the engine, points held still or tied to a moving body, and a surface always made of triangles |
| 120 | [A Cloth Like a Mesh](./logbook/120-a-cloth-like-a-mesh.md) | How a rope and a cloth are said to the world: things added one by one and placed like a three.js mesh, the world started when it is full, every thing known to the engine before it starts, added or announced to enter later, and a margin with `tryAdd` for what the developer cannot foresee (decisions 081 and 082) |
| 121 | [A World That Fills, Then Starts](./logbook/121-a-world-that-fills-then-starts.md) | The world of decision 081 built for rigid bodies and loose particles: `new Body`, `new Particles`, `world.add`, `world.prepare`, `await world.init()`; sixteen demo pages written again, five of them the same as before to the last digit |
| 122 | [Walls That Bodies Meet](./logbook/122-walls-that-bodies-meet.md) | Walls as things written as three.js writes a plane, the ground one of them, met by rigid bodies too: 3 mm at most in a box of walls, the same numbers as before to the last digit; and a wall that moves, which sinks into what it presses since it has no speed |
| 123 | [Walls That Stay](./logbook/123-walls-that-stay.md) | Walls never move: they bound a scene, and what moves is a body; the code for moving walls and the demo of the box that tilts go |
| 124 | [A Solar System](./logbook/124-a-solar-system.md) | The demo of two points that pull made into a solar system: a sun and seven planets as red points on a black sky, each pull falling with the square of the distance, and a disk of particles and small bodies that starts turning; particles given a speed at the start |
| 125 | [Particles That Come and Go](./logbook/125-particles-that-come-and-go.md) | Sets of particles let in and out of a world that runs, the absent ones kept after the others where no pass goes, and bodies that leave holes; the same particles to the last bit, no time for empty room; a uniform read at another place than written, and WebGPU's errors that our test did not see |
| 126 | [Two Pages Move Over](./logbook/126-two-pages-move-over.md) | The page about drawing particles and the fountain on the package: the first as it looked, the fountain made again as a jet of grains in sets that come and go, since particles now meet and do not bounce; a speed limit raised for a thin jet |

## For reference

- [Decisions](./decisions/README.md): the choices that shape the engine, and why we made them
- [Topic map](./topics/README.md): every concept and source we have met, and how far we went with each one
- [WebGPU mini guides](./guides/README.md): one concept each, built from our code
- [How to contribute](../CONTRIBUTING.md): suggest something to study, or report a mistake

## Study route

- [x] 1. What a physics engine is
- [x] 2. The foundational papers: which ones matter and why
- [ ] 3. The engines used in video games and what they can do
- [ ] 4. Web projects, on CPU and on GPU
- [ ] 5. How FORCE's features are built: rigid bodies, springs, cloth, fluids and farts
