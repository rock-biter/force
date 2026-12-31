# Joint

*Theory · 14 min read · Updated December 31, 2026 · [Topic map](./README.md)*

**In short:** a joint takes away some of the six ways one body can move beside another: a hinge leaves one, a ball joint three. So all joints are one thing with different settings, and the hard part is not their number but heavy things on long chains. This page says which joints exist, which are worth building, how engines hold them, and how FORCE does.

## The idea

In three.js a door is a mesh inside a `Group` placed at the hinges: you turn the group, and the door follows. In a physics engine the door is a body as free as any other, with nothing above it, and the hinge is a *rule* the solver must make true at every step: "this point of the door and this point of the frame are the same point, and these two axes are the same axis". What is left free, turning about that axis, is up to gravity, to hits, to who pushes.

A body beside another can move in six ways: along x, y, z and around x, y, z. They are called *degrees of freedom*. A joint says for each of the six:

- **locked:** no movement at all;
- **limited:** free between two ends, as a door that opens to 90°;
- **driven:** pushed toward a speed or a place, with a largest force: a *motor*;
- **free.**

A spring and the friction of a rusty hinge are the same thing again. A spring is a direction that is held softly. Friction is a motor whose speed is 0 and whose largest force is small.

## Every joint we found

Read in more than a dozen engines ([notes on four CPU engines](./joint-engines-notes.md), [on GPU and game engines](./joint-gpu-engines-notes.md)), with what they are used for ([notes](./joint-uses-notes.md)). The last column says what FORCE has.

| Joint | What it leaves free | Used for | In FORCE |
| --- | --- | --- | --- |
| **Point** (ball, spherical, pin) | the 3 turns | chains, wrecking balls, a thing held by the mouse | `ball` |
| **Distance** (rope, rod, spring) | all but coming apart past a length, or coming near | leashes, grappling hooks, elastic links | `distance` |
| **Hinge** (revolute) | 1 turn | doors, wheels, mills, levers | `hinge` |
| **Slider** (prismatic) | 1 move | drawers, lifts, pistons, buttons | `slider` |
| **Fixed** (weld) | nothing | what must break, or be carried for a while; for good, one body of several parts is better | `fixed` |
| **Ball with a cone and a twist** | the 3 turns, within limits | shoulders, hips, necks: ragdolls | `ball`, with `cone` and `twist` |
| Drive toward a pose (motor joint) | all, but pulled back | a hand, a powered ragdoll | later |
| Wheel with suspension | 1 move on a spring, 1 turn, steering | cars; many games use rays instead of wheels | later: slider and hinge |
| Generic, six directions to set | what you choose | the odd case | inside from the start, public later |
| Universal, cylindrical, "keep upright" | 2 turns; 1 move and 1 turn; a lean locked | shafts, characters | cases of the generic |
| Gear, rack, pulley | two joints tied to each other | machines | no: one request in all we read |
| Path, tendon, one joint that copies another | a curve; a cable; a ratio | rails, robot hands | no |
| "Do not collide" | everything | two bodies that overlap | an option, not a joint |

Counted in public code on GitHub, for Rapier in JavaScript: hinge 1022 files, point 736, fixed 482, slider 307, rope 244, spring 236, generic 96. In the objects saved with Unity projects the ragdoll joint comes first, the hinge third. In the issues of Rapier people ask first for motors that work and for joints made and removed while the world runs, then for joints that do not come loose and for types that are missing. In Godot, first for a motor toward a pose and for the fixed joint, which it lacks; gears, only as part of "all of Jolt's joints".

## How it works

**One way of writing them all, or one for each?** Both exist and both work. Box3D has 13 types and a solver for each. Rapier had types and threw them away for one generic joint with a yes or no for each direction, a *mask*. PhysX has several, and on the GPU prepares only the generic one. Newton, the open engine nearest to us, uses one function for all: it takes the whole error and removes from it the directions that are free.

**1. The error.** Each body has an *anchor*, the point where the joint holds it: the edge of the door, the hole of a link. For a point joint the error is the place of one anchor minus the place of the other, three numbers. Where turns are locked too, it is how far one body is turned beside the other, three more. For a hinge the turn about its own axis must not count: the cross product of the two axes, `cross(axisA, axisB)`, is zero when they agree and does not care how far the wheel has gone round. The same error taken from the whole rotation changes sign at half a turn, by our calculation: fine for a door, wrong for a wheel.

**2. The force.** FORCE solves bodies by a method called AVBD ([decision 053](../decisions/053-rigid-bodies-as-blocks-after-the-particles.md)). It cuts a step of 1/60 s into a few *substeps*, and in each goes over the bodies a few times, in *rounds*. In a round a body asks: with all that pulls me now, where would I balance? That is 6 equations in 6 unknowns, three for where it goes and three for how it turns, and it moves there. A joint enters them as a contact does, with a pull made of two parts: stiffness × error, as a spring, plus the force it remembers from the round before. A spring alone holds a weight only by being stretched. The memory takes over the weight, and the gap closes. A contact only pushes; a joint also pulls.

**3. The lever.** The force acts at the anchor, not at the middle of the body, so it also turns it: `cross(arm, force)`.

**4. The pull that turns.** A term our contacts leave out. When a link that carries a weight leans by a little, its anchor moves sideways, and the weight now turns it back: a plumb line returns to vertical for this reason. This is a stiffness too, though no spring makes it: the *geometric stiffness*, which grows with the pull. A solver that leaves it out thinks the link is free to swing as far as it likes, and goes past the mark each time. In our trial (below) it changed nothing up to 10 times a link's weight, a quarter at 100, and at 1000 the chain blew up without it. Tournier (2015) could take steps 6 to 67 times longer with it. With a tether, below too, we could not tell the difference: it is there for who hangs a car on a chain and nothing else.

**Limits, motors, friction, breaking.** A limit is a rule on one number, the angle or the distance, that pushes one way only; take the nearer of the two ends. A motor is a rule on the same number with a force that cannot pass a maximum. For breaking, compare the remembered force with a threshold. In Box3D, Jolt and Rapier no joint breaks by itself: they tell you the force, and you remove it.

## What goes wrong: heavy on light, and long chains

A car on a crane's chain is an obvious thing to build, and the docs of Box2D, PhysX, Unity and Obi all warn about it: keep joined bodies within about 10 to 1. Two causes. **News is slow:** in a round a body hears only its neighbours, so the top of a long chain learns many rounds later of the weight at the bottom. **The light ones go to the heavy:** a link of 1 kg between the ceiling and a car settles where its two neighbours balance it, and the car does not come up to meet it, so the link goes down.

We built the point joint as FORCE would solve it, on the CPU ([`joint.mjs`](./joint.mjs)): a chain of 20 links of 10 cm and 1 kg, let go from level, with a last body as heavy as a link, or 10, 100 or 1000 times that. All its gaps added up, in mm, at the worst moment in 5 seconds, with 3 substeps of 3 rounds, as a world of bodies has:

| | ×1 | ×10 | ×100 | ×1000 |
| --- | --- | --- | --- | --- |
| AVBD, as our contacts | 65 | 127 | 386 | 1525 |
| the same, twice the rounds | 26 | 65 | 180 | 786 |
| XPBD, the method of our ropes: move both ends to close the gap, remember nothing | 230 | 536 | 1701 | 21,104 |
| one stiffness for all, as Newton does, at its 1e5 N/m | 119 | 212 | 831 | 5151 |
| the same at 1e6 N/m, but with energy made from nothing in the first two | 78 | 85 | 105 | 763 |
| AVBD and a *tether* | 56 | 60 | 62 | 139 |
| the same, closing 10% of a gap a substep and not 1% | 41 | 50 | 54 | 65 |

The **tether** is one more joint: a distance joint from the first anchor to the last body, "never farther than the chain is long". The weight then pulls straight on the ceiling, with no one in between. The idea is of Kim, Chentanez and Müller for cloth (2012); for chains of bodies, in 2017, it held 10,000 to 1 in 10 rounds where 1000 rounds without it failed. FORCE has it, as a trial, for cloths that hang ([chapter 097](../logbook/097-a-cloth-that-holds-a-crate.md)). It measures a straight line, so a chain that goes round a pole can still open.

A world with particles has 2 substeps, not 3: there ×100 and ×1000 are 492 and 1702 mm, and 94 and 111 with a tether.

Other cures, not chosen. Solve a whole chain at once: exact, but only for chains and trees. Keep of each body only the angle at its joint, as robot simulators do, so that no gap can exist: a second engine beside ours. Make light bodies heavier in secret, as Jolt does for ragdolls.

## Between things of different kinds

FORCE has three solvers: one for rigid bodies, one for particles with ropes, cloths and soft bodies made of particles, one for soft bodies given as a shape. The paper that says best how to tie across them (Chen, 2022) does not tie *things* but **attachment points**. A point knows three things: where it is, how hard it is to move, and how to pass a push to what it is on. On a particle it is the particle. On a rigid body it is an arm from the middle, so a push there also turns the body. On a soft body it is a share of the nodes around it. A joint between two points never asks what is behind them.

Who solves it? Jolt, Godot and Unreal's cable go one way only: the cloak follows the shoulders, and pulls nothing. That is not enough to hang a load. The two-way ones either solve everything together (three-avbd, MuJoCo), or solve the tie **where the finer thing is solved** and give the body its push (PhysX, Bullet). A rope is many light pieces, and the pull climbs one piece a pass, so it needs many short passes; a crate is one body, and can wait for the sum. In our trial ([`joint-rope.mjs`](./joint-rope.mjs)) giving the box the sum once a substep was as good as sharing at every pass. FORCE already gives it once a substep for soft bodies ([decision 135](../decisions/135-a-rigid-body-can-hold-a-soft-one.md)).

| | the world | a rigid body | a rope, a cloth | a soft body given as a shape |
| --- | --- | --- | --- | --- |
| **a rigid body** | `Joint` | `Joint` | `pinEnd(body)`, `pinRow(0, body)` | `pin(part, body)` |
| **a rope, a cloth**, a soft body of particles | `pin` | as above | `world.tie` | through a small rigid body: not tried |
| **a soft body given as a shape** | `pin(part)` | `pin(part, body)` | as above | through a small rigid body: tried, works |

So the rigid body can join any two others, at worst as a small one that both hold: two jellies joined by a crate of 5 kg came to rest.

Two rules most engines repeat. What is tied does not collide with what it is tied to, or the two rules fight. And a light rope under a heavy box is the chain again: in our trial a rope of 2 m and 1 kg with 100 kg on it did not hold at all. With a tether the box stayed where it should, and the rope was up to 12 cm too long.

## On the GPU

- **Turns.** Bodies that touch are solved one group at a time, no two of a group touching: each group is a *color*. Two joined bodies need different colors too, also when they do not collide. A body that finds no free color takes the last, and can share it with a neighbour, a fault [still open](../open-points.md) for contacts. A joint would feel it more: each of the two closes the whole gap, and it opens on the other side. So in a world with joints a body keeps its color, unless one near it or joined to it has the same, and then takes one that none of them has; if all are taken, rather that of a body it only touches than that of one it is joined to. Two that look at the same moment can both see the same color free, and take it: parts of falling dolls flew off that way, up to 4 km/s. So a body first *asks* for another color, and changes in the round after, only if no body it is joined to asked too and goes before it, by lot. In the step after joints came in there are 16 rounds of this in place of 6, since new bodies all start with one color ([chapter 206](../logbook/206-ask-then-change.md)).
- **No writing to the other.** Each body works out the joint for itself, so it is computed twice, and nothing is written in a shared place. After all colors, one pass over the joints updates what they remember.
- **Cost:** 3 to 8 rules a joint, where one point of contact has 3, and no search for where things touch. 4000 joints between 4400 parts, 6 ms a step on a Mac M1, against 4.8 for as many loose boxes.
- **Room.** The pass that solves bodies had 7 storage buffers of the 8 a device gives, and one of the 7, where new colors are written, it never used. The joints took that place ([decision 052](../decisions/052-room-to-spare-in-every-shader.md) asks for room to spare).
- **Code that is not run costs too.** The rules of the joints in the same shader as the contacts made it twice as slow also for bodies with no joint. They are two shaders now, launched one after the other for each color.

## In FORCE

Built ([chapter 204](../logbook/204-a-wheel-a-door-a-doll.md)): one joint of six directions, solved in the block of each body ([decision 136](../decisions/136-one-joint-with-six-directions.md)), with five names on top and the words of [decision 137](../decisions/137-the-words-of-a-joint.md). The code is [`src/joint.ts`](../../src/joint.ts), [`src/joint-table.ts`](../../src/joint-table.ts) and [`bodies-joints.wgsl`](../../src/shaders/bodies-joints.wgsl); how to use it, in [the manual](../manual/joints.md).

What the trial did not say, and building did:

- **The memory must fade as the gap does.** A joint leaves 90% of a gap for the next substep, a contact 99%. With the gap at 90 and the remembered force still at 99, a chain with 100 times the load swung higher than it was let go from, with 47 to 57% more energy. With both at 90, none is made.
- **A hinge is a point and an axis,** not two points: a door of 20 kg with 100 on it stays within 0.8 mm and 0.06°. The turns had to start as stiff as the door is hard to turn *about its hinges*, not about its middle: at first they were too soft.
- **A spring is told by its swings a second.** Its stiffness comes out of the mass the joint moves, as things are then, and both spring and damping are taken where the substep ends, so none is too stiff for the step.
- **An open contact is in the way.** A contact is made up to 10 cm before two things touch. It pushes nothing yet, but the solver counted how stiff it would be, so the body's moves came out too small, and a joint, that pulls harder each time it is still wrong, read up to two thirds more than it held. A body with joints leaves out a contact that is open by more than 1 mm and does not push, now or in the round before.
- **A rope tied to a body** is solved with the springs of the rope, and the body takes the sum of the pulls once a substep, as from a soft body: a move and a turn of the two as one stiff thing. The tether is a `distance` that the engine makes.

The demo runs well on the user's iPhone 16 Pro (December 30, 2026), not timed there. Not tried: an Android phone.

## Check yourself

- What do a hinge, a drawer and a weld have in common, and what is a motor in the same words?
- Why does a chain open when what hangs from it is much heavier than a link, and what does a tether change?
- A rope holds a crate. Why is the tie solved with the rope, and what must the crate receive?

## Sources

What each one says, page by page, is in the [notes on the papers](./joint-papers-notes.md); the engines, with links to the lines of code, in the other notes.

- Box3D, Box2D, Jolt, Rapier: their code at commits of October to December 2026. PhysX, Newton, MuJoCo, Bullet, Godot: code and docs. Unity, Unreal, Havok's web version: docs.
- three-avbd at `0015d4d` and avbd-demo3d: joints solved by AVBD, in WebGPU and in the authors' own code.
- Giles, Diaz, Yuksel, [Augmented Vertex Block Descent](https://graphics.cs.utah.edu/research/projects/avbd/) (2025): 50 links with a load of 50,000 to 1; joint limits named and not measured.
- Kim, Chentanez, Müller, [Long Range Attachments](https://matthias-research.github.io/pages/publications/sca2012cloth.pdf) (2012): the tether, for cloth.
- Tournier and others, [Stable Constrained Dynamics](https://www.lirmm.fr/~gilles/papers/tournier_TOG15.pdf) (2015): the pull that turns.
- Andrews, Teichmann, Kry, [Geometric Stiffness](https://www.cs.mcgill.ca/~kry/pubs/eg17/eg17.pdf) (2017): the same for each type of joint. Its adaptive damping is under a patent, by what Google Patents lists: we do not use it.
- Müller and others, [Long Range Constraints for Rigid Body Simulations](https://matthias-research.github.io/pages/publications/LongRangeConstraintsSCA.pdf) (2017): the tether, for chains of bodies.
- Müller and others, Detailed Rigid Body Simulation with XPBD (2020): joints on positions, limits and motors.
- Chen and others, A Unified Newton Barrier Method for Multibody Dynamics (2022): joints between points, whatever carries them.
