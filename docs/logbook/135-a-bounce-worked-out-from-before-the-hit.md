# 135 · A Bounce Worked Out from Before the Hit

*December 14, 2026 · 5 min read*

**In short:** Nothing in FORCE bounces, and every material rubs the same. We read how eight engines give a bounce and mix the friction of two materials, then measured the ways open to us on the CPU. For rigid bodies one way holds: a pass on speeds that works the bounce out from the speeds before the hit. For materials, a small table with a number for each pair.

## The story

**The question.** The user wants things that bounce, by a number they can set, and a friction of its own for each pair of materials. How do engines do both, and what fits FORCE, which moves rigid bodies with one method and particles with another?

**What a bounce is.** A number e, the *restitution*: the share of the speed of meeting that comes back. A ball dropped from 1 m with e = 0.5 leaves the floor at half its speed and rises to e² × 1 m, 25 cm.

**How FORCE moves things.** A step of 1/60 s is cut into *substeps*. In each, things first go where their speed takes them, then a *solver* moves them, a few rounds over, until nothing overlaps; their new speed is how far they ended from where they began. Speed is a result, never a thing the solver sets: so nothing bounces. A thing that hits the floor is moved onto it, and its speed is what is left.

**What engines do.** We read the source of Box2D, Jolt, Rapier, PhysX, Bullet, cannon-es, Godot and NVIDIA FleX. All give the bounce as a speed of parting to reach, and none below a *threshold*, a speed of meeting under which nothing bounces, or a thing at rest would hop for ever: 1 m/s in Box2D and Jolt. Müller and others, whose solver also works on positions, add a pass over the contacts after each substep that corrects the speeds, with a threshold of twice the speed gravity adds in a substep: 0.11 m/s for our bodies, 0.16 for our particles, whose substeps are longer. FleX bounces particles off shapes only, never off each other. three-avbd, an engine on WebGPU with the same solver for bodies as ours, tried another way: its contacts ask the solver to leave the two a little apart, by e × their speed. It wrote down that the height came 7 to 9% short.

**Bodies: six ways, one left.** [Our script](../topics/restitution.mjs) is a small copy of our solver for bodies, with each way on the same scenes. In all but the first, a pass after the substep gives each contact that hit a *kick*: a sudden change of speed, equal and opposite on the two bodies.

| way | a ball from 1 m, e 0.5: its top (0.25 m asked) | a box dropped flat from 1 m, e 0.5 (0.25 m and no spin asked) | a tower of 5 boxes built 1 cm apart, e 0.8 (to land and rest) | 200 cubes thrown at random, e 1: the cube that gained most energy (none asked) |
| --- | --- | --- | --- | --- |
| the contact asks the solver for a gap | 0.178 m | 0.275 m | flies off, 38 m/s | not run |
| a kick for a contact at a time | 0.242 m | 0.225 m, spins at 6 rad/s | never rests, 97 mm/s | +53% |
| all kicks at once, a body takes their average | 0.242 m | 0.003 m | rests | +53% |
| all at once, a body takes their sum | 0.242 m | 0.254 m | flies off, 54 m/s | +116% |
| their sum, each made smaller by the others | 0.242 m | 0.254 m | rests | +53% |
| **that, from the speeds before the hit** | **0.242 m** | **0.254 m** | **rests** | **+2%** |

A box that lands flat has four contacts, one at each corner, all asking for the same change of speed. Their sum is right for the box only because its corners are placed evenly: two contacts at the same point would give twice too much, and that is what throws the tower. Their average gives the box a quarter. So each kick is first made smaller by how much the others, kicking as hard, would move its own point. That is our own rule; it also brought a ball dropped into a groove, touching both sides at once, to 0.246 m.

**Two mistakes of ours, found by following one substep.** A ball with e = 0.2 came back 61% too high: the contact still remembered the force of the hit, as our contacts do from substep to substep, and pushed again. A contact that bounces now forgets it. And every ball came back 5% short: we took its speed when the substep began, and it falls a little more before it touches. With that counted it is 3% short, most of it lost in the flight and not in the hit.

**The surprise.** Thrown at random with a perfect bounce and no friction, where energy should stay as it is, half the cubes gained some, and the worst a half more than it had. The solver, in its three rounds, does not leave a body that has just hit in a clean state: it turns it oddly, and a kick added on top of that makes energy. So in the last way the pass forgets what the solver made of the hit: the body goes back to the speed it had before, and takes from there a kick for the whole hit. What the solver's friction did in that substep is forgotten with it, so the pass gives friction too: a ball thrown level at 3 m/s then leaves its first bounce rolling, at 2.14 m/s and 21.4 rad/s, as a ball that rolls without sliding must. Not all is well: long boxes, unlike cubes, still gain when they spin fast, up to 27% with e = 1; with e = 0.8 none gained over 1%.

**Particles.** [The same on our step for particles](../topics/restitution-particles.mjs): one particle comes back about 5% short, 11% with e = 0.2, and when one hits another the two leave at the speeds the formula of two balls gives. A pile we could not judge. In the engine a pile rests thanks to its *levels*, which make a particle lower in a pile count as heavier; our copy has none, and half its piles never rest even with no bounce. What it does show: with that low threshold, bounces between particles go on firing in a pile that has landed, hundreds of times in two seconds.

**Friction of a pair.** Engines make one number of two: the root of their product (Box2D, Jolt, three-avbd), their average (PhysX, Rapier), their product (Bullet, cannon-es), the smaller (Godot). [We fitted each rule](../topics/friction-mixing.mjs), and the larger too, to 31 measured pairs of 15 real materials, looking for the number of each material that suits the rule best. The smaller is off by 0.06 on average, the root and the product by 0.10, the average by 0.13, the larger by 0.17, on frictions of about 0.5. None is right: copper on glass is 0.68, and the rules answer 1.0 at best. Box2D and Jolt let a function of the user decide for each pair, and cannon-es keeps a list of pairs. A GPU cannot call a function, but it can read a table that a function filled.

## What we take away

- A bounce is given on speeds, after the substep, from the speeds before the hit: what a solver on positions leaves after a hit is no ground to build on.
- Contacts that ask the same thing must share it; neither a sum nor an average does.
- Friction belongs to a pair of materials, not to one: a rule is only a way to fill a table.
- A CPU copy that lacks a part of the engine cannot judge what that part does: its piles did not rest with no bounce either, and that is how we knew.

## Open questions

- All of this ran on the CPU, with numbers of 64 bits where the GPU has 32. On the GPU the pass, its cost and its buffers are not measured.
- Whether particles bounce off each other, or only off walls and bodies as in FleX, and with which threshold: to measure in the engine.
- A row of three balls that touch, hit at one end at 2 m/s with e = 1: the last leaves at 2 m/s, as it should, but the one before it moves too, and that is 7% more energy than there was.
- The page we took the real frictions from does not say who measured them.

## Sources

- [Box2D, contact_solver.c](https://github.com/erincatto/box2d/blob/main/src/contact_solver.c) and [contact.h](https://github.com/erincatto/box2d/blob/main/src/contact.h); [Jolt, ContactConstraintManager](https://github.com/jrouwe/JoltPhysics/blob/master/Jolt/Physics/Constraints/ContactConstraintManager.cpp); [Rapier, coefficient_combine_rule.rs](https://github.com/dimforge/rapier/blob/master/src/dynamics/coefficient_combine_rule.rs); [PhysX, PxMaterial.h](https://github.com/NVIDIA-Omniverse/PhysX/blob/main/physx/include/PxMaterial.h); [Bullet, btManifoldResult.cpp](https://github.com/bulletphysics/bullet3/blob/master/src/BulletCollision/CollisionDispatch/btManifoldResult.cpp); [cannon-es, Narrowphase.ts](https://github.com/pmndrs/cannon-es/blob/master/src/world/Narrowphase.ts); [Godot, godot_body_pair_3d.cpp](https://github.com/godotengine/godot/blob/master/modules/godot_physics_3d/godot_body_pair_3d.cpp); [FleX, NvFlex.h](https://github.com/NVIDIAGameWorks/FleX/blob/master/include/NvFlex.h).
- Müller, Macklin, Chentanez, Jeschke and Kim, [Detailed Rigid Body Simulation with Extended Position Based Dynamics](https://diglib.eg.org/items/114b20b0-8543-4c54-bd04-42ee60c71946), 2020, section 3.6.
- three-avbd, [RESTITUTION_DESIGN.md](https://github.com/sbobyn/three-avbd/blob/main/docs/RESTITUTION_DESIGN.md) and [MATERIALS_DESIGN.md](https://github.com/sbobyn/three-avbd/blob/main/docs/MATERIALS_DESIGN.md).
- The Engineering ToolBox, [Friction - Coefficients for Common Materials and Surfaces](https://www.engineeringtoolbox.com/friction-coefficients-d_778.html).

## Decisions

The user accepted all four the same day: bodies bounce in a pass on speeds, from before the hit ([095](../decisions/095-bodies-bounce-in-a-pass-on-speeds.md)); particles bounce off walls and bodies only, for now ([096](../decisions/096-particles-bounce-off-walls-and-bodies-only.md)); a table for pairs of materials ([097](../decisions/097-a-table-for-pairs-of-materials.md)), filled by default with the root of the product of two frictions and the larger of two bounces ([098](../decisions/098-how-two-materials-mix-by-default.md)).

## Next step

The bounce of bodies on the GPU.
