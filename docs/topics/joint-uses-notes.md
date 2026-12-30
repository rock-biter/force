# Joining things of different kinds, and which joints are used

*Reading notes behind [Joint](./joint.md) · December 30, 2026 · collected by an agent of Claude's. The formulas and defaults the page rests on were read again in the code; the rest was not.*

Written 2026-12-30. Marks: [read in code], [read in docs], [counted], [guess].
Commits read:
- PhysX `f87feb8a`, Bullet `d3afe761`, Jolt `89f6709a`, Box3D `804557eb`, MuJoCo `77a9c14b`, Godot `b729a56c`, godot-docs `c8f23328`, Rapier `475caa3f`
- FleX `b1ea0f87`, cannon-es `dd971c4a`, crashcat `e6c03296`, three.js `7b4ee9e1`, three-avbd `0015d4d4`

# Question 1: joining different kinds

## Obi 7.1 (docs only, the code is not public)
https://obi.virtualmethodstudio.com/manual/7.1/attachments.html and /pinconstraints.html
- **Static**: particle dynamics off, driven by the target's transform. "one-way coupling"; "perfect attachments that do not drift". [read in docs]
- **Dynamic**: pin constraints, impulses exchanged both ways. Parameters: compliance (m/N), break threshold (N), projection (moves only the *drawn* position onto the anchor at the end of the frame, hiding the gap between the two simulations). [read in docs]
- Attaching keeps each particle where it is relative to the target, so nothing jumps. [read in docs]
- Orientation: oriented particles (rod, soft body) can be held in position and orientation. For a rope or cloth: attach two nearby points (rope) or two rows (cloth) instead of one. [read in docs]
- Light on heavy: "Don't pin 1 gram particles to a 100 kg rigidbody, the result will be unstable ... unless your timestep size is very small". Substeps help more than iterations; rough guideline 1:10. (convergence.html) [read in docs]
- Collisions between the pinned particle and its collider must be filtered, or the two fight; with a dynamic attachment this is a feedback loop. [read in docs]
- A character chained to a post needs a dynamic attachment, and must be moved by force or velocity, not by setting its position. [read in docs]
- Obi solves its particles outside Unity's rigid solver, and says attachments to rigid bodies "may be unstable" for that reason. [read in docs]
- Not found: a word on torque. That an off-centre pin turns the body follows from "impulses at the pin". [guess]

## NVIDIA FleX (header, manual, demo scenes; the solver is binary)
- Rigid bodies are particles plus a shape-matching constraint, so tying is a plain distance spring between a particle of the body and one of the cloth. Manual: "Connecting rigid bodies to clothing through distance constraints, e.g.: cloth hanging from the sides of a rigid body". Two ways, one solver. [read in docs: doc/manual.html]
- `demo/scenes/parachutingbunnies.h` L47-85: four ropes, tied with `CreateSpring` to one heavy particle that is added to the bunny's rigid group. [read in code]
- `NvFlexExtSoftJoint` (include/NvFlexExt.h L371): a shape-matching group over particles of different objects, with a stiffness. It holds orientation. [read in code]
- No breaking parameter on springs or soft joints in the headers; springs are user buffers that can be rewritten. [read in code]

## PhysX 5 (GPU, the closest to our case)
- `PxDeformableAttachment`: "a collection of one or more positional constraints between a point on one actor and a point on another actor". Targets: vertex, triangle, tetrahedron, rigid, world. Rigid to rigid is refused: "use joints instead". [read in code] https://github.com/NVIDIA-Omniverse/PhysX/blob/f87feb8a733d81fe168e427656bdcc11be104187/physx/include/PxDeformableAttachment.h
- No stiffness, no break force, no orientation in that API; the pose on the rigid side can be updated. Orientation comes from several points. [read in code; the last sentence is a guess]
- Two ways. **Solved in the deformable solver, inside the rigid solver's iteration loop**: each iteration does the rigid constraint partitions, then particles, cloth, soft bodies; each reads the rigid velocities and writes deltas back. [read in code] `physx/source/gpusolver/src/PxgCudaSolverCore.cpp` L1287-1334
- The effective mass has both sides, with the rigid body's angular part: `resp = |I^-1/2 (r x n)|^2 + invMassRigid + invMassDeformable`, one row an axis. [read in code] `gpusimulationcontroller/src/CUDA/deformableUtils.cuh` L219-350
- Light on heavy, many on one: **mass splitting**. A body with N attachments is solved as N copies of mass m/N (`denom' = N*R + D_split`), and the N deltas are averaged back (`accumulateRigidDeltas`). [read in code] `deformableAndParticleUtils.cuh` L369-387, L1361-1442
- Velocity iterations drop the position bias, so the correction adds no speed. [read in code]
- Kinematic targets for soft bodies are one way (docs, DeformableVolume.html). [read in docs]

## Bullet
- `appendAnchor(node, body, pivot, disableCollision, influence)`: two ways. `PSolve_Anchors` computes one impulse from the full effective mass, moves the node and calls `body->applyImpulse(-impulse, r)`, so the body turns. Hardness `kAHR` 0.7, plus `influence`. [read in code] https://github.com/bulletphysics/bullet3/blob/d3afe76132fc76b0f9b2359cbaef47a3766e7fbb/src/BulletSoftBody/btSoftBody.cpp#L3873
- It runs in the soft body's position loop, after the whole rigid step (`btSoftRigidDynamicsWorld::internalSingleStepSimulation`: rigid step first, then `solveSoftBodiesConstraints`). The rigid solver never sees the anchor: staggered. [read in code]
- `appendDeformableAnchor` (newer FEM world): a velocity constraint solved together with contacts, both ways; at the end the node is **set exactly** on the anchor. [read in code] `btDeformableContactConstraint.cpp` L80-132, `btDeformableBodySolver.cpp` L539-546
- One point, no orientation, no breaking (only `removeAnchor`, and it removes deformable anchors only). [read in code]
- three.js `physics_ammo_rope.html` L317-318: `appendAnchor(0, ball, true, 1)` and the other end on a crane arm turned by a hinge motor. Rope 3 kg, ball 1.2 kg, arm 2 kg. [read in code]

## Jolt
- Docs/Architecture.md L464: "Constraints cannot operate on soft bodies, set the inverse mass of a particle to zero and move it by setting a velocity to constrain a soft body to something else." **One way only.** [read in docs]
- Skinned constraints: a vertex may move within a sphere (MaxDistance) round its animated position, with a backstop sphere to keep cloth out of the body. One way. L447-455 [read in docs]
- A rope between bodies in Jolt is a chain of rigid capsules, or a Distance or Pulley constraint. [guess, from the constraint list]

## Godot
- `SoftBody3D.set_point_pinned(point, pinned, attachment_path)`: each frame the node's transform moves the point (`_update_physics_server`), and Jolt gives it `mInvMass = 0`. **One way.** [read in code] `scene/3d/physics/soft_body_3d.cpp` L419-433, `modules/jolt_physics/objects/jolt_soft_body_3d.cpp` L50-62
- Official use: a cloak pinned to a BoneAttachment3D at the neck, with the player's collider excluded (tutorials/physics/soft_body.rst). [read in docs]
- Issues: pinned soft body jitters with interpolation (#105440), free vertices lag behind pinned ones (#107061). [read]

## Unreal (docs only)
- Cable Component: end particles are "fixed, moving with whatever they are attached to". One way. To pull a body, users add a constraint beside it [last sentence: guess]. [read in docs]
- Chaos Flesh: "kinematic constraints to bind the tetrahedral geometry to the Skeletal Mesh", plus weak constraints with a stiffness. The overview speaks of "one-way environmental collisions". [read in docs]
- Chaos Cloth: a particle with max distance 0 becomes kinematic and follows its animated position; long-range attachment ties the others to it. [read through search results only, not on the page]

## MuJoCo
- A flex is a collection of bodies: each vertex is a body with three slide joints. So `connect` (3 rows) and `weld` (6 rows) between a vertex body and any other body are ordinary equality constraints, in the one global solver, both ways. [read in docs; that this is how people tie them: guess]
- Pinning a flexcomp point to its parent makes it a point *of* that body: exact, both ways, nothing to solve. For a rod: pin id="0" is a ball end, id="0 1" clamps the first edge and its frame. [read in docs] XMLreference.rst, flexcomp-pin
- `weld` has `torquescale` (a length: how much rotation counts against translation); at 0 it is a `connect`. [read in docs]
- Tendons: a massless shortest path through sites and round spheres and cylinders, no particles. Pulls through its moment arms; can drive a winch. [read in docs]
- No breaking; `eq_active` switches a constraint at run time. [read in docs]

## three-avbd (0.5.0-rc.1)
- `world.attach(set, index, target | body | point | skin, { local, stiffness })`. To a body: "a ball joint at the particle"; hard (default) or with a stiffness. [read in code] https://github.com/sbobyn/three-avbd/blob/0015d4d4e76d30e6de0b60280fc7a92cd8872340/src/lib/world.ts#L4548
- **Both solvers.** Particles and rigid bodies are blocks of one AVBD solve: the same record adds rows to the particle's 3x3 system and the body's 6x6 (docs/DEFORMABLES_DESIGN.md, table of elements). Two ways. [read in docs]
- `'pin'`: mass 0, lands exactly on its target at the end of each step. Only on a kinematic target, not on a dynamic body: one way. A hard attachment to a moving target lags about 1 cm at pi m/s, so collars use pins. [read in code]
- Trap they record: a ball joint with an offset on a *particle* holds a fixed world offset, because a particle never turns. Use offset 0, or a distance. [read in docs]
- Rope and crate: rope tied to a crate 10, 100 or 1,000 times its mass, dt 1/120, **30 particle iterations against 10 rigid**. The extra particle iterations update only rows with a particle. Test bounds at 100x: stretch at most 6% (drag) and 8% (round a post); at 1,000x printed, not bounded. [read in code] examples/rope-scene.ts, tests-gpu/rope-scene.gpu.test.ts
- Rigid joints: fixed, ball, hinge with limits and motor, slider, swing-twist, spring. `breakForce`, `breakBend`, `yieldForce` on rigid joints; `attach` has no breaking option. [read in code]
- For light on heavy: a `loadPenalty` that starts the penalty of a joint row at the load it carried in the last step. [read in docs]
- Cape: skinned pins at the collar, soft follow at the hem. [read in docs]

## Web engines without particles
- cannon-es: point, distance, hinge, lock, cone-twist. No soft body; cloth is many bodies with DistanceConstraint (examples/threejs_cloth.html). `tear.html` breaks a constraint by reading its multiplier. [read in code]
- Rapier: `RopeJoint` is a maximum distance between two anchors, "a hard maximum distance"; a generic joint with its three linear axes coupled. No particles. [read in code] src/dynamics/joint/rope_joint.rs
- crashcat: hinge, slider, distance, point, fixed, cone, swing-twist, six-dof, following Jolt. No soft body found in its README or sources. [read in code]

## What this says for an engine that solves particles before bodies [guess]
- Everyone who is one way only (Jolt, Godot, Unreal) covers cloaks, flags, tails; nobody can hang a load that way.
- Two-way engines either put the row in one shared solve (three-avbd, MuJoCo, FleX), or solve it in the particle solver and hand a delta to the body **every iteration** (PhysX). Bullet and Obi hand it over once a step, and Obi documents the jitter.
- With one pass of particles and then one of bodies, small substeps play the part of PhysX's iterations. What to copy: effective mass with both sides and the body's inertia, body mass split among its N ties, no speed from the position correction, no collision between a tied particle and its body.

# Question 2: which joints are used

## Counts [counted], 2026-12-30
`gh api search/code`, 40 queries. Unit: files, not joints and not projects.
Caveats:
- GitHub's docs: default branch only, files under 384 KB only. `incomplete_results` was false in every answer.
- Forks and copies: one popular demo can make a count. I looked at the first 100 results of each (best match, not a random sample).
- Compiled copies of a library in a repo also count. Quotes match words, not punctuation.
- Numbers compare within an engine, not between engines.

| Rapier JS, `"JointData.X" rapier` | files |
|---|---:|
| revolute | 1,022 |
| spherical | 736 (27 of the first 100 are copies of three.js's rapier joints demo) |
| fixed | 482 |
| prismatic | 307 |
| rope | 244 |
| spring | 236 |
| generic | 96 |

| @react-three/rapier, `useXJoint "@react-three/rapier"` | files | without the badge demo |
|---|---:|---:|
| revolute | 188 | 188 |
| fixed | 106 | 106 |
| spring | 103 | 103 |
| spherical | 1,800 | 90 (`NOT useRopeJoint`) |
| prismatic | 72 | 72 |
| rope | 1,720 | 47 (`NOT useSphericalJoint`) |

1,670 files use both spherical and rope; 65 of the first 100 are named badge, lanyard, band or card: one hanging-badge demo, copied. It is also the most copied rope in the React world: three rope joints, a ball joint and a card that is dragged [read in code, one copy].

| cannon, `"CANNON.X"` | files |
|---|---:|
| PointToPointConstraint | 737 |
| RaycastVehicle (not a joint) | 632 |
| DistanceConstraint | 578 |
| HingeConstraint | 561 |
| LockConstraint | 441 |
| ConeTwistConstraint | 176 |

| Unity | scripts, `"AddComponent<X>" language:"C#"` | prefabs, `"X:" extension:prefab` |
|---|---:|---:|
| CharacterJoint | 1,058 | 11,872 |
| ConfigurableJoint | 4,824 | 9,984 |
| HingeJoint | 2,752 | 9,792 |
| FixedJoint | 7,392 | 5,752 |
| SpringJoint | 5,456 | 2,008 |

Scripts make joints at run time (grab, grapple); prefabs hold what was built in the editor (ragdolls, doors, chains). 23 of the first 100 FixedJoint scripts are one SteamVR sample (`SteamVR_TestThrow.cs`); 44 of the first 100 SpringJoint scripts are `DragRigidbody` (22) and grappling guns (22).

| Godot, `"type=\"X\"" extension:tscn` | files |
|---|---:|
| HingeJoint3D | 458 |
| Generic6DOFJoint3D | 311 (15 of the first 100 are one brick building game) |
| PinJoint3D | 182 (15 of the first 100 are copies of the truck_town tow truck) |
| ConeTwistJoint3D | 116 |
| SliderJoint3D | 95 |

Rapier's `createVehicleController`: 689 files, against 1,022 for all revolute joints.

### What the file and repo names say (repos among the first 100 results, by regex)
- can-cone: ragdoll 37 of 74. CharacterJoint in scripts: ragdoll 34 of 91; in prefabs 17 of 74.
- FixedJoint scripts: grab or throw 47 of 84. can-lock: grab 18 of 67.
- SpringJoint scripts: grab, drag, grapple 48 of 93.
- HingeJoint3D: doors, levers, lids 25 of 69. SliderJoint3D: doors, levers, drawers, buttons 18 of 60.
- HingeJoint prefabs: door 11, rope or chain 11, crane or robot 7 of 73.
- useRevoluteJoint: vehicles 20 of 77.
- RopeJoint: rope or chain 24 of 41 (React, badge left out).

## What the docs say each joint is for [read in docs]
| Joint | Unity 6 | Godot | Rapier | others |
|---|---|---|---|---|
| Hinge | "perfect for doors", chains, pendulums | door hinge | wheels, fans | PhysX: door hinge |
| Ball / cone | ragdoll (Character Joint) | pendulum, seesaw (pin); shoulders, hips, hanging lamps (cone) | ragdoll arms, pendulums | Jolt: shoulder |
| Fixed | things to "easily break apart" | does not exist | only to read a force and break; else one body with many colliders | Box3D warns against breakable structures made of welds |
| Slider | through Configurable | piston | limits | |
| Spring | elastic | (6DOF) | | |
| Rope / distance | | | ropes, leashes, grappling hooks | |
| Wheel | WheelCollider | VehicleWheel3D | raycast vehicle | Box3D: wheel joint and tire joint |
| 6DOF | powered ragdoll | custom | generic | PhysX D6 |
Unreal presets: ball and socket, hinge, prismatic, "they only differ in their settings"; uses named: chandelier, water wheel.

## Issues and requests [counted by title, by me]
58 distinct joint issues seen in Rapier (40 of its 52 with "joint" in the title) and rapier.js (20, two repeats left out):
motors 11, create/remove/wake/crash 11, loose or unstable 8, a type that is missing 8, read or change after creation 6, limits 5, breaking 1, collision of joined bodies 1, other 7.
Most reactions: breaking joints (#348, 6), motor broken past 90 degrees (#378, 6), stiffness for each joint (#676, 6), read angle and set torque (#457, 5).
Godot proposals by reactions: motor to a target rotation 31 (#3891), fixed joint 31 (#86), Jolt's other joints 17 (#11338), read force and torque 10 (#860), rest position 9 (#313), reaction force and breaking 7 (#7672).
Godot bugs most discussed: 6DOF motors and springs not working (#66335, 20 comments), hinge limits inverted (#112362).
Jolt, answers by its author:
- light body fixed to a heavy one is wobbly (#151); "You cannot have heavy objects attached to light objects"; keep masses within a factor of about 10 (#1392).
- a tower of fixed joints explodes (#170): disable collisions between joined parts, or build it static and free pieces when hit. Per-constraint iterations came from this.
- collisions between joined bodies: asked in #76, solved with a group filter.
Vehicle on revolute joints glitches at few substeps (Rapier #432).
cannon.js: breaking (#229), motor power (#64), limits on hinge (#370).

## Famous uses
- **Ragdoll**: ball joint with swing and twist limits, on every part. 10 joints in cannon-es and crashcat (neck, spine, 2 shoulders, 2 elbows, 2 hips, 2 knees), 11 in Jolt. [read in code]
  Jolt's sample, half angles in degrees (twist / swing normal / swing plane): spine 5/10/10, head 90/45/45, shoulder 45/90/45, elbow 45/0/90, hip 45/45/45, knee 45/0/60. An elbow or knee is a hinge made from a swing-twist. RagdollLoader.cpp L225-268.
  Jolt and crashcat also keep child and parent masses within 0.8-1.2 and raise the parents' inertia.
  Powered ragdoll: a motor to a target rotation (the most asked for in Godot).
- **Car**: raycast wheels first (cannon 632 files, Rapier 689). Jointed, in Rapier's example: a 6DOF from chassis to axle (vertical slide with spring and limit, steering angle on the front) plus a revolute from axle to wheel with a motor. Box3D has one wheel joint (suspension, spin motor, steering) and a tire joint with no wheel body. [read in code and docs]
- **Door, lid, lever**: hinge with limits, often a spring or motor. **Drawer, button, piston, lift**: slider with limits, motor.
- **Chain, rope bridge**: ball or hinge joints in a row, plus a maximum distance; or a particle rope tied both ways at its ends.
- **Crane, wrecking ball, flail, tow truck**: a tie from rope to body, both ways, with a heavy load; a hinge motor for the arm (three.js ammo demo; Godot's tow truck uses PinJoint3D).
- **Mouse grab**: point joint or spring to a kinematic body. cannon-es uses PointToPoint (threejs_mousepick.html), Unity a SpringJoint, crashcat a distance constraint. VR hand: fixed joint.
- **Weld that breaks**: fixed joint with a force and a torque threshold.
- **Cloak, tail, flag**: one-way pins to a moving frame are enough (Godot, Unreal, Jolt).
- **Gears, rack, pulley**: Jolt has them; no engine issue in my lists asks for them. MuJoCo ties two joints with a polynomial. PhysX has gear and rack joints.
- **Robot arm**: hinges and sliders with position motors and force limits; MuJoCo and PhysX use reduced coordinates. [guess for the last part, from general knowledge]

# Not verified
- Obi's and FleX's solver code (closed or binary); Unreal's source; Chaos Cloth's page itself.
- The Unity and Unreal manuals do not say how the solver treats the joints; only their parameters are read.
- Nothing was run: no stability figure here is mine; those of three-avbd are its own test bounds.
- Counts are files with copies in them. I removed only the badge demo by a query; the others are noted from the first 100 results.
- Names classify a repo only roughly: many files are called physics.ts.
