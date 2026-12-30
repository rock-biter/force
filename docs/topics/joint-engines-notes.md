# Joints in CPU engines, read in their source

*Reading notes behind [Joint](./joint.md) · December 30, 2026 · collected by an agent of Claude's. The formulas and defaults the page rests on were read again in the code; the rest was not.*

Read on 2026-12-30. Nothing from the repos was built or run. Marks: **[code]** = read in code, **[docs]** = read in the project's docs, release notes or posts, **[guess]** = my inference, **[checked]** = my own finite-difference check of a formula retyped from the code (no repo code run; the script is not kept).

| engine | commit | date |
|---|---|---|
| Box3D (main) | `804557eb957ae77454c33f09b34a23bd4ffb0708` | 2026-12-15 |
| Box2D v3 (main, 3.2) | `3fb7f9d72d4c0ac653cce9f184add2610074ebe3` | 2026-12-28 |
| Jolt (master) | `89f6709ac5f0b6fdcde58a0adab966ca74ed3fda` | 2026-12-29 |
| Rapier (master, after 0.35.3) | `475caa3ff4646fd9a796b67d14116256f4962bc7` | 2026-10-10 |

Links go to these commits. Notation: `Meff` = effective mass = 1/(J M⁻¹ Jᵀ), `h` = substep, `ζ` = damping ratio, `[v]×` = cross-product matrix.

Contents: 1 Box3D · 2 Box2D · 3 Jolt · 4 Rapier · 5 Tables · 6 Formulas for a 6x6 block solver · 7 What surprised me · 8 Not verified

---

## 1. Box3D

### 1.1 The list

13 types, one solver by type, chosen by a `switch`; **no generic 6-DOF joint** [code] ([types.h#L678](https://github.com/erincatto/box3d/blob/804557eb957ae77454c33f09b34a23bd4ffb0708/include/box3d/types.h#L678), [joint.c#L1803](https://github.com/erincatto/box3d/blob/804557eb957ae77454c33f09b34a23bd4ffb0708/src/joint.c#L1803)).

Settings shared by all ([types.h#L700](https://github.com/erincatto/box3d/blob/804557eb957ae77454c33f09b34a23bd4ffb0708/include/box3d/types.h#L700), defaults [joint.c#L23](https://github.com/erincatto/box3d/blob/804557eb957ae77454c33f09b34a23bd4ffb0708/src/joint.c#L23)) [code]: two bodies, `localFrameA/B` (from the body ORIGIN, not the centre of mass: the user may not know the centre of mass, and adding or removing shapes would break the joints), `forceThreshold` (N) and `torqueThreshold` (N·m) for events, `constraintHertz` = 60, `constraintDampingRatio` = 2, `collideConnected` = false.

| type | locks | limits | spring | motor | rows |
|---|---|---|---|---|---|
| revolute ([revolute_joint.c#L405](https://github.com/erincatto/box3d/blob/804557eb957ae77454c33f09b34a23bd4ffb0708/src/revolute_joint.c#L405)) | 3 lin + 2 ang | angle about z, inside ±0.99π rad | to `targetAngle`: Hz, ζ, max N·m | rad/s, max N·m | 3 + 2 + up to 4 axial |
| spherical ([spherical_joint.c#L437](https://github.com/erincatto/box3d/blob/804557eb957ae77454c33f09b34a23bd4ffb0708/src/spherical_joint.c#L437)) | 3 lin | circular cone [0,π] + twist, rad | 3D to `targetRotation`: Hz, ζ | 3D velocity rad/s, max N·m | 3 + 3 + 3 + 1 cone + 2 twist |
| prismatic ([prismatic_joint.c#L427](https://github.com/erincatto/box3d/blob/804557eb957ae77454c33f09b34a23bd4ffb0708/src/prismatic_joint.c#L427)) | 2 lin + 3 ang | translation on x of A, m | to `targetTranslation`: Hz, ζ (no max force) | m/s, max N | 2 + 3 + up to 4 |
| weld ([weld_joint.c#L202](https://github.com/erincatto/box3d/blob/804557eb957ae77454c33f09b34a23bd4ffb0708/src/weld_joint.c#L202)) | 6 | none | `linearHertz`, `angularHertz` + ratios; 0 = rigid | none | 3 + 3 |
| distance ([distance_joint.c#L386](https://github.com/erincatto/box3d/blob/804557eb957ae77454c33f09b34a23bd4ffb0708/src/distance_joint.c#L386)) | 1 (length), if the spring is off | min/max length, m | Hz, ζ, separate max tension and compression (N) | m/s, max N | 1 to 4 on one axis |
| wheel ([wheel_joint.c#L650](https://github.com/erincatto/box3d/blob/804557eb957ae77454c33f09b34a23bd4ffb0708/src/wheel_joint.c#L650)) | 2 lin + 1 or 2 ang | suspension m, steering rad | suspension Hz, ζ; steering Hz, ζ, max N·m | spin rad/s, max N·m | 2 + (1 or 2) + suspension 3 + steering 3 + spin 1 |
| parallel ([parallel_joint.c#L167](https://github.com/erincatto/box3d/blob/804557eb957ae77454c33f09b34a23bd4ffb0708/src/parallel_joint.c#L167)) | none hard | none | 2 ang: keeps the z axes parallel, 1 Hz, ζ 1, max N·m | none | 2 |
| motor ([motor_joint.c#L321](https://github.com/erincatto/box3d/blob/804557eb957ae77454c33f09b34a23bd4ffb0708/src/motor_joint.c#L321)) | none hard | none | 3 lin + 3 ang, each with its max | 3 lin + 3 ang velocity, each with its max | 4 blocks of 3 |
| motion lock ([motion_lock_joint.c#L210](https://github.com/erincatto/box3d/blob/804557eb957ae77454c33f09b34a23bd4ffb0708/src/motion_lock_joint.c#L210)) | any of the 3 lin axes (flags) + the 2 ang that keep z parallel | none | none | none | 1 to 3 + 2 |
| mover, pogo, tire | character and tire helpers: velocity in the xz plane with a max force; one spring row along the contact normal; suspension + bump stop + lateral + rolling friction without a wheel body | | | | 2, 1, 4 |
| filter | nothing; only turns collision off | | | | 0 |

### 1.2 Softness, order, warm starting

- **Every "rigid" joint is a soft one** [code] ([joint.c#L1805](https://github.com/erincatto/box3d/blob/804557eb957ae77454c33f09b34a23bd4ffb0708/src/joint.c#L1805)): `hertz = min(constraintHertz, 0.25 / h)`, "to reduce jitter". With 4 substeps at 60 Hz, h = 1/240 and the limit is 60 Hz.
- `b3MakeSoft` ([solver.h#L349](https://github.com/erincatto/box3d/blob/804557eb957ae77454c33f09b34a23bd4ffb0708/src/solver.h#L349)) [code]: ω = 2π·hertz, a1 = 2ζ + hω, a2 = hω·a1, a3 = 1/(1+a2); `biasRate = ω/a1`, `massScale = a2·a3`, `impulseScale = a3`. A row is
  `Δλ = −massScale · Meff · (Ċ + biasRate · C) − impulseScale · λ`.
  Hertz to infinity gives bias 1/h, massScale 1, impulseScale 0 (a hard row).
- Contacts are clamped lower, 0.125/h, and static contacts get 2× hertz and half the damping ([physics_world.c#L1131](https://github.com/erincatto/box3d/blob/804557eb957ae77454c33f09b34a23bd4ffb0708/src/physics_world.c#L1131)) [code].
- **Order of one substep** ([solver.c#L1236](https://github.com/erincatto/box3d/blob/804557eb957ae77454c33f09b34a23bd4ffb0708/src/solver.c#L1236), stages [solver.h#L100](https://github.com/erincatto/box3d/blob/804557eb957ae77454c33f09b34a23bd4ffb0708/src/solver.h#L100), one iteration and one relax [solver.c#L29](https://github.com/erincatto/box3d/blob/804557eb957ae77454c33f09b34a23bd4ffb0708/src/solver.c#L29)) [code]: integrate velocities → warm start → solve WITH bias → integrate positions → relax (solve WITHOUT bias) . Restitution once at the end. Each pass goes colour by colour; a colour holds joints AND contacts, and since none of them share a body their order inside it does not matter ([solver.c#L1804](https://github.com/erincatto/box3d/blob/804557eb957ae77454c33f09b34a23bd4ffb0708/src/solver.c#L1804)). So joints and contacts are mixed: only pairs with a static body are put last on purpose.
- Springs stay soft in the relax pass; rigid rows drop their bias ("This is a real spring and should be applied even during relax", wheel_joint.c) [code].
- Warm starting: accumulated impulses are kept in the joint, applied every substep at full strength, copied along when the joint sleeps, cleared when a limit, motor or lock is switched [code].
- Inside a joint, the point constraint is solved LAST, so its error is the smallest ([revolute_joint.c#L594](https://github.com/erincatto/box3d/blob/804557eb957ae77454c33f09b34a23bd4ffb0708/src/revolute_joint.c#L594)) [code]; the reason is [guess].

### 1.3 Angular errors, exactly

All use `relQ = conj(qA)·qB` with qA, qB the world rotations of the two joint frames, and flip qB if `dot(qA,qB) < 0` [code].

- **Hinge, 2 rows** ([revolute_joint.c#L569](https://github.com/erincatto/box3d/blob/804557eb957ae77454c33f09b34a23bd4ffb0708/src/revolute_joint.c#L569)): `C = (relQ.x, relQ.y)`. Derivative of component i for the rotation of B: `J_i = ½ · rotate(qA, relQ.s·e_i + relQ.v × e_i)`; for A it is −J_i. The mass uses the same J, so the ½ cancels. **Exact at any angle [checked, error 2e-11]**.
- **Twist angle** ([math_functions.h#L604](https://github.com/erincatto/box3d/blob/804557eb957ae77454c33f09b34a23bd4ffb0708/include/box3d/math_functions.h#L604)): `2·atan2(z, s)`, both signs flipped if s < 0, so it lies in [−π, π].
- **Swing angle** ([math_functions.h#L615](https://github.com/erincatto/box3d/blob/804557eb957ae77454c33f09b34a23bd4ffb0708/include/box3d/math_functions.h#L615)): `2·atan2(√(x²+y²), √(z²+s²))` in [0, π].
- **Cone limit**: `C = coneAngle − swing`, `J = normalize(cross(zA, zB))`; the axis "may be zero" and then the row does nothing ([spherical_joint.c#L336](https://github.com/erincatto/box3d/blob/804557eb957ae77454c33f09b34a23bd4ffb0708/src/spherical_joint.c#L336)). **Exact [checked]**.
- **Twist limit** ([spherical_joint.c#L345](https://github.com/erincatto/box3d/blob/804557eb957ae77454c33f09b34a23bd4ffb0708/src/spherical_joint.c#L345)): `J = zA + tan(swing/2) · cross(swingAxis, zA)`, with `tan(swing/2) = √((x²+y²)/(z²+s²))`. The code says "todo verify this Jacobian using a finite difference". **I did: it is exact [checked, error 4e-10]**. It blows up as swing → 180°.
- **Weld**: `c = 2·relQ.v` rotated to world by qA, J = identity: an approximation, exact only at zero error (the derivative is 4% off at 5°, 26% at 30°) [code + checked].
- **3D spring** of the spherical joint: `2·((target − q)·conj(q)).v` with the sign fixed ([math_internal.h#L220](https://github.com/erincatto/box3d/blob/804557eb957ae77454c33f09b34a23bd4ffb0708/src/math_internal.h#L220)).

### 1.4 Limits and motors

- Each limit is **two rows**, lower and upper, with impulse ≥ 0 [code]. They are **speculative**: if the joint is still inside (C > 0) the row is `Ċ + C/h ≥ 0`, hard; if outside it is soft with the joint's softness. Two rows because Ċ can change sign during the iterations [docs] (box2d.org/posts/2020/04/predictive-joint-limits).
- The prismatic limit looks ahead only when within a quarter of the range; its axial mass is recomputed at every substep: "must be fresh to avoid divergence when the joint is stressed" ([prismatic_joint.c#L460](https://github.com/erincatto/box3d/blob/804557eb957ae77454c33f09b34a23bd4ffb0708/src/prismatic_joint.c#L460)) [code].
- Motor: `Δλ = −Meff·(Ċ − speed)`, sum clamped to ±h·max. 3-row motors clamp the LENGTH of the impulse [code].
- **Joint friction is a motor with speed 0 and a small max torque** [docs [simulation.md#L1302](https://github.com/erincatto/box3d/blob/804557eb957ae77454c33f09b34a23bd4ffb0708/docs/simulation.md#L1302), and code: the sample ragdoll, [human.c#L375](https://github.com/erincatto/box3d/blob/804557eb957ae77454c33f09b34a23bd4ffb0708/shared/human.c#L375)].
- Docs: a spring target outside the limits makes the two rows fight; do not do it [docs].

### 1.5 Parallelism, sleep, breaking, collision

- **Colours** ([constraint_graph.c#L216](https://github.com/erincatto/box3d/blob/804557eb957ae77454c33f09b34a23bd4ffb0708/src/constraint_graph.c#L216), [constraint_graph.h#L20](https://github.com/erincatto/box3d/blob/804557eb957ae77454c33f09b34a23bd4ffb0708/src/constraint_graph.h#L20)) [code]: joints and contacts share the same 24 colours, assigned one by one when a constraint is created or wakes, with a bitset of bodies per colour. Dynamic-dynamic takes the first free of the low 20; dynamic-static takes from the top, "This reduces tunneling due to push through", since the last solved wins. The 24th is the overflow, solved serially and FIRST ("lower priority").
- Joints join islands; a joint with a non-dynamic body does not ([island.c#L282](https://github.com/erincatto/box3d/blob/804557eb957ae77454c33f09b34a23bd4ffb0708/src/island.c#L282)). A joint between two non-dynamic bodies is not simulated ([joint.c#L338](https://github.com/erincatto/box3d/blob/804557eb957ae77454c33f09b34a23bd4ffb0708/src/joint.c#L338)) [code].
- **Breaking**: the engine never breaks a joint. In the biased solve it compares |impulse|/h with the thresholds ([solver.c#L284](https://github.com/erincatto/box3d/blob/804557eb957ae77454c33f09b34a23bd4ffb0708/src/solver.c#L284)) and sends an event after the step; the user destroys the joint [code].
- **Collision between joined bodies**: off by default. Creating the joint destroys their contacts ([joint.c#L261](https://github.com/erincatto/box3d/blob/804557eb957ae77454c33f09b34a23bd4ffb0708/src/joint.c#L261)); new pairs are refused by walking the shorter joint list of the two bodies ([body.c#L2579](https://github.com/erincatto/box3d/blob/804557eb957ae77454c33f09b34a23bd4ffb0708/src/body.c#L2579)) [code]. The sample ragdoll adds 3 filter joints for bones that are near but not joined ([human.c#L401](https://github.com/erincatto/box3d/blob/804557eb957ae77454c33f09b34a23bd4ffb0708/shared/human.c#L401)).

### 1.6 Traps they write about

- Heavy hanging from light stretches and can blow up; more substeps make joints stiffer; continuous collision ignores joints, so fast chains stretch for a few steps [docs [loose_ends.md#L133](https://github.com/erincatto/box3d/blob/804557eb957ae77454c33f09b34a23bd4ffb0708/docs/loose_ends.md#L133)].
- **Never lock translation with a zero inverse mass**: the centre is pinned, the joint pins a second point, along the line of the two `k = (r×n)ᵀI⁻¹(r×n)` goes to 0 and the impulse to infinity. That is why the motion lock is a joint [docs [simulation.md#L1770](https://github.com/erincatto/box3d/blob/804557eb957ae77454c33f09b34a23bd4ffb0708/docs/simulation.md#L1770)]. Zero inverse inertia is fine.
- Weld joints cannot hold a big structure rigidly: use one body with several shapes [docs [simulation.md#L1582](https://github.com/erincatto/box3d/blob/804557eb957ae77454c33f09b34a23bd4ffb0708/docs/simulation.md#L1582)].
- Positions as deltas from the start of the step, "Avoid round-off here as much as possible" ([revolute_joint.c#L300](https://github.com/erincatto/box3d/blob/804557eb957ae77454c33f09b34a23bd4ffb0708/src/revolute_joint.c#L300)) [code].

### 1.7 Not there

Gear, pulley, rack, path, generic 6-DOF, elliptical cone, mouse joint (the motor joint does its work) [code]. The announcement lists an improved joint solver as future work [docs].

Things that look like defects [code, not tested]: `b3Joint_GetAngularSeparation` ignores the local frames ([joint.c#L1647](https://github.com/erincatto/box3d/blob/804557eb957ae77454c33f09b34a23bd4ffb0708/src/joint.c#L1647)); the reaction force of the prismatic joint leaves out the spring ([joint.c#L1365](https://github.com/erincatto/box3d/blob/804557eb957ae77454c33f09b34a23bd4ffb0708/src/joint.c#L1365)).

---

## 2. Box2D v3

The same design with 1 rotation. Types ([types.h#L657](https://github.com/erincatto/box2d/blob/3fb7f9d72d4c0ac653cce9f184add2610074ebe3/include/box2d/types.h#L657)): distance, filter, motion lock, motor, mover, pogo, prismatic, revolute, weld, wheel [code]. Same defaults 60 Hz and ζ 2 ([joint.c#L23](https://github.com/erincatto/box2d/blob/3fb7f9d72d4c0ac653cce9f184add2610074ebe3/src/joint.c#L23)), same clamp 0.25/h ([joint.c#L1552](https://github.com/erincatto/box2d/blob/3fb7f9d72d4c0ac653cce9f184add2610074ebe3/src/joint.c#L1552)), 24 colours ([constants.h#L38](https://github.com/erincatto/box2d/blob/3fb7f9d72d4c0ac653cce9f184add2610074ebe3/include/box2d/constants.h#L38)). The setting for collision is called `enableCollision` here.

What 3.2 changed, and why [docs [release_notes_v320.md#L5](https://github.com/erincatto/box2d/blob/3fb7f9d72d4c0ac653cce9f184add2610074ebe3/docs/release_notes_v320.md#L5)]:
- frames instead of anchor + axis + reference angle;
- mouse joint removed, the motor joint has spring and velocity targets;
- motion locks replace "fixed rotation";
- events for breakable joints with force and torque thresholds;
- a joint between two non-dynamic bodies is not simulated;
- prismatic more stable under stress (the fresh mass above).

**Removed**: gear and pulley, since 3.0: "I removed the pulley and gear joints because I want to rework them later" [docs, box2d.org/posts/2024/08/releasing-box2d-3.0].

Practical limits [docs [known_limitations.md#L93](https://github.com/erincatto/box2d/blob/3fb7f9d72d4c0ac653cce9f184add2610074ebe3/docs/known_limitations.md#L93), [best_practices.md#L148](https://github.com/erincatto/box2d/blob/3fb7f9d72d4c0ac653cce9f184add2610074ebe3/docs/best_practices.md#L148)]:
- mass ratio between joined bodies below about **10 to 1**; the bad case is heavy held by light;
- raise `constraintHertz` only with more substeps; for an unstable rig LOWER it to about 30;
- springs in Hz + ratio do not depend on the masses and are stable at any value;
- a kinematic body that drags joined bodies too fast tears the joints;
- for fast vehicles a ray-cast suspension is better than wheel bodies.

Solver2D post [docs, box2d.org/posts/2024/02/solver2d]: the relax pass removes the energy that the bias added; soft constraint maths credited to Ross Nordby (Bepu).

---

## 3. Jolt

### 3.1 The list

Types in [Constraint.h#L33](https://github.com/jrouwe/JoltPhysics/blob/89f6709ac5f0b6fdcde58a0adab966ca74ed3fda/Jolt/Physics/Constraints/Constraint.h#L33). Each constraint is built from **shared parts** (section 3.2) [code].

| type | locks | limits | spring | motor / friction | parts |
|---|---|---|---|---|---|
| Fixed ([FixedConstraint.cpp#L146](https://github.com/jrouwe/JoltPhysics/blob/89f6709ac5f0b6fdcde58a0adab966ca74ed3fda/Jolt/Physics/Constraints/FixedConstraint.cpp#L146)) | 6 | none | none | none | RotationEuler + Point |
| Point ([PointConstraint.cpp#L111](https://github.com/jrouwe/JoltPhysics/blob/89f6709ac5f0b6fdcde58a0adab966ca74ed3fda/Jolt/Physics/Constraints/PointConstraint.cpp#L111)) | 3 lin | none | none | none | Point |
| Hinge ([HingeConstraint.h#L16](https://github.com/jrouwe/JoltPhysics/blob/89f6709ac5f0b6fdcde58a0adab966ca74ed3fda/Jolt/Physics/Constraints/HingeConstraint.h#L16)) | 3 lin + 2 ang | min in [−π,0], max in [0,π] rad | on the limits | motor; max friction N·m | Point + HingeRotation + 2 Angle |
| Slider ([SliderConstraint.h#L16](https://github.com/jrouwe/JoltPhysics/blob/89f6709ac5f0b6fdcde58a0adab966ca74ed3fda/Jolt/Physics/Constraints/SliderConstraint.h#L16)) | 2 lin + 3 ang | m | on the limits | motor; max friction N | DualAxis + RotationEuler + 2 Axis |
| Distance ([DistanceConstraint.h#L13](https://github.com/jrouwe/JoltPhysics/blob/89f6709ac5f0b6fdcde58a0adab966ca74ed3fda/Jolt/Physics/Constraints/DistanceConstraint.h#L13)) | none or 1 | min/max m | on the limits | none | Axis |
| Cone ([ConeConstraint.cpp#L145](https://github.com/jrouwe/JoltPhysics/blob/89f6709ac5f0b6fdcde58a0adab966ca74ed3fda/Jolt/Physics/Constraints/ConeConstraint.cpp#L145)) | 3 lin | half cone angle rad | none | none | Point + Angle |
| SwingTwist ([SwingTwistConstraint.h#L20](https://github.com/jrouwe/JoltPhysics/blob/89f6709ac5f0b6fdcde58a0adab966ca74ed3fda/Jolt/Physics/Constraints/SwingTwistConstraint.h#L20)) | 3 lin | two half cone angles, twist min/max in [−π,π] | none | swing motor, twist motor; max friction N·m | Point + SwingTwist + 3 Angle |
| SixDOF ([SixDOFConstraint.h#L18](https://github.com/jrouwe/JoltPhysics/blob/89f6709ac5f0b6fdcde58a0adab966ca74ed3fda/Jolt/Physics/Constraints/SixDOFConstraint.h#L18)) | any | per axis, m and rad | translation limits only | per axis motor and friction | see 3.3 |
| Path ([PathConstraint.h#L41](https://github.com/jrouwe/JoltPhysics/blob/89f6709ac5f0b6fdcde58a0adab966ca74ed3fda/Jolt/Physics/Constraints/PathConstraint.h#L41)) | 2 lin + 0, 2 or 3 ang | ends of the path | none | motor along it; friction N | DualAxis + Axis + HingeRotation or RotationEuler |
| Gear ([GearConstraint.h#L13](https://github.com/jrouwe/JoltPhysics/blob/89f6709ac5f0b6fdcde58a0adab966ca74ed3fda/Jolt/Physics/Constraints/GearConstraint.h#L13)) | 1 ang, ratio | none | none | none | Gear |
| RackAndPinion ([RackAndPinionConstraint.h#L13](https://github.com/jrouwe/JoltPhysics/blob/89f6709ac5f0b6fdcde58a0adab966ca74ed3fda/Jolt/Physics/Constraints/RackAndPinionConstraint.h#L13)) | 1, angle against translation | none | none | none | RackAndPinion |
| Pulley ([PulleyConstraint.h#L18](https://github.com/jrouwe/JoltPhysics/blob/89f6709ac5f0b6fdcde58a0adab966ca74ed3fda/Jolt/Physics/Constraints/PulleyConstraint.h#L18)) | 1 | min/max of `L1 + ratio·L2`, m | none | none | IndependentAxis |
| Vehicle | per wheel: suspension spring (push only), bump stop, longitudinal and lateral friction; plus pitch/roll limit, anti-roll bars ([VehicleConstraint.cpp#L583](https://github.com/jrouwe/JoltPhysics/blob/89f6709ac5f0b6fdcde58a0adab966ca74ed3fda/Jolt/Physics/Vehicle/VehicleConstraint.cpp#L583)) | | | engine, tracks, motorcycle controllers | Axis + Angle |

Base settings ([Constraint.h#L64](https://github.com/jrouwe/JoltPhysics/blob/89f6709ac5f0b6fdcde58a0adab966ca74ed3fda/Jolt/Physics/Constraints/Constraint.h#L64)) [code]: enabled, priority, override of velocity and position steps, space (world, or local to the **centre of mass**: opposite of Box3D; the user must call `NotifyShapeChanged` when it moves).

### 3.2 The parts (formulas as in the code)

| part | rows | error C | derivative for body 2 |
|---|---|---|---|
| [PointConstraintPart.h#L16](https://github.com/jrouwe/JoltPhysics/blob/89f6709ac5f0b6fdcde58a0adab966ca74ed3fda/Jolt/Physics/Constraints/ConstraintPart/PointConstraintPart.h#L16) | 3 | p2 − p1 | I, −[r2]× |
| [AxisConstraintPart.h#L19](https://github.com/jrouwe/JoltPhysics/blob/89f6709ac5f0b6fdcde58a0adab966ca74ed3fda/Jolt/Physics/Constraints/ConstraintPart/AxisConstraintPart.h#L19) | 1 | (p2 − p1)·n | n, r2×n; for body 1: −n, −(r1+u)×n, with u = p2 − p1 |
| [DualAxisConstraintPart.h#L47](https://github.com/jrouwe/JoltPhysics/blob/89f6709ac5f0b6fdcde58a0adab966ca74ed3fda/Jolt/Physics/Constraints/ConstraintPart/DualAxisConstraintPart.h#L47) | 2 | the same for n1, n2 | the same |
| [AngleConstraintPart.h#L18](https://github.com/jrouwe/JoltPhysics/blob/89f6709ac5f0b6fdcde58a0adab966ca74ed3fda/Jolt/Physics/Constraints/ConstraintPart/AngleConstraintPart.h#L18) | 1 | θ − θ_limit | axis |
| [HingeRotationConstraintPart.h#L43](https://github.com/jrouwe/JoltPhysics/blob/89f6709ac5f0b6fdcde58a0adab966ca74ed3fda/Jolt/Physics/Constraints/ConstraintPart/HingeRotationConstraintPart.h#L43) | 2 | (a1·b2, a1·c2) | b2×a1, c2×a1 |
| [RotationEulerConstraintPart.h#L35](https://github.com/jrouwe/JoltPhysics/blob/89f6709ac5f0b6fdcde58a0adab966ca74ed3fda/Jolt/Physics/Constraints/ConstraintPart/RotationEulerConstraintPart.h#L35) | 3 | 2·(q2·r0⁻¹·q1⁻¹).xyz with w ≥ 0 ([RotationEulerConstraintPart.h#L223](https://github.com/jrouwe/JoltPhysics/blob/89f6709ac5f0b6fdcde58a0adab966ca74ed3fda/Jolt/Physics/Constraints/ConstraintPart/RotationEulerConstraintPart.h#L223)) | I (approximation) |
| [RotationQuatConstraintPart.h#L86](https://github.com/jrouwe/JoltPhysics/blob/89f6709ac5f0b6fdcde58a0adab966ca74ed3fda/Jolt/Physics/Constraints/ConstraintPart/RotationQuatConstraintPart.h#L86) | 3 | vector part of q1*·q2·r0* | exact ½ A·ML·MR·Aᵀ |
| [SwingTwistConstraintPart.h#L32](https://github.com/jrouwe/JoltPhysics/blob/89f6709ac5f0b6fdcde58a0adab966ca74ed3fda/Jolt/Physics/Constraints/ConstraintPart/SwingTwistConstraintPart.h#L32) | 0 to 3 | see 3.4 | |
| [GearConstraintPart.h#L14](https://github.com/jrouwe/JoltPhysics/blob/89f6709ac5f0b6fdcde58a0adab966ca74ed3fda/Jolt/Physics/Constraints/ConstraintPart/GearConstraintPart.h#L14) | 1 | θ1 + r·θ2 | r·b |
| [RackAndPinionConstraintPart.h#L14](https://github.com/jrouwe/JoltPhysics/blob/89f6709ac5f0b6fdcde58a0adab966ca74ed3fda/Jolt/Physics/Constraints/ConstraintPart/RackAndPinionConstraintPart.h#L14) | 1 | θ − r·d | |
| [IndependentAxisConstraintPart.h#L14](https://github.com/jrouwe/JoltPhysics/blob/89f6709ac5f0b6fdcde58a0adab966ca74ed3fda/Jolt/Physics/Constraints/ConstraintPart/IndependentAxisConstraintPart.h#L14) | 1 | (x1+r1−f1)·n1 + r·(x2+r2−f2)·n2 | |

Notes [code]:
- The exact quaternion part exists but the comment says the difference is small and the Euler one "is probably the better choice" ([RotationQuatConstraintPart.h#L14](https://github.com/jrouwe/JoltPhysics/blob/89f6709ac5f0b6fdcde58a0adab966ca74ed3fda/Jolt/Physics/Constraints/ConstraintPart/RotationQuatConstraintPart.h#L14)).
- The hinge error with dot products is sin(angle): it grows to 90° and then **shrinks to 0 at 180°**. The code catches it: past 90° it replaces a2 with a vector just under 90° ([HingeRotationConstraintPart.h#L84](https://github.com/jrouwe/JoltPhysics/blob/89f6709ac5f0b6fdcde58a0adab966ca74ed3fda/Jolt/Physics/Constraints/ConstraintPart/HingeRotationConstraintPart.h#L84)).

### 3.3 SixDOF

`mLimitMin/Max` per axis; fixed and free are encoded in the values, then kept in two bitmasks ([SixDOFConstraint.cpp#L645](https://github.com/jrouwe/JoltPhysics/blob/89f6709ac5f0b6fdcde58a0adab966ca74ed3fda/Jolt/Physics/Constraints/SixDOFConstraint.cpp#L645)) [code].
- All 3 translations fixed: one Point part. Otherwise up to 3 Axis parts.
- All 3 rotations fixed: one RotationEuler part. Otherwise a SwingTwist part. **It is not 3 independent Euler axes**.
- "soft rotation limits are not currently supported" ([SixDOFConstraint.h#L82](https://github.com/jrouwe/JoltPhysics/blob/89f6709ac5f0b6fdcde58a0adab966ca74ed3fda/Jolt/Physics/Constraints/SixDOFConstraint.h#L82)).
- Translation motors are in the frame of body 1, rotation motors in the frame of body 2.
- Order: translation motor, rotation motor, rotation, translation last.
- Release notes list many past faults of this class (wrong torque when all axes locked and the body has locked axes, soft limits lost when copied, wrong velocity with an offset lock) [docs [ReleaseNotes.md#L45](https://github.com/jrouwe/JoltPhysics/blob/89f6709ac5f0b6fdcde58a0adab966ca74ed3fda/Docs/ReleaseNotes.md#L45)]: a sign of how much a generic joint costs [guess].

### 3.4 Swing-twist limits: clamp, then one row

[code] [SwingTwistConstraintPart.h#L20](https://github.com/jrouwe/JoltPhysics/blob/89f6709ac5f0b6fdcde58a0adab966ca74ed3fda/Jolt/Physics/Constraints/ConstraintPart/SwingTwistConstraintPart.h#L20)
1. q = swing·twist, twist about x: `s = √(w²+x²)`, twist = (x,0,0,w)/s, swing = (0, wy−xz, wz+xy, s²)/s.
2. Clamp each to what is allowed. **Cone**: an ellipse in quaternion space, `(y/sin(Y/2))² + (z/sin(Z/2))² ≤ 1`, closest point on the ellipse. **Pyramid**: two half angles, may be asymmetric, cheaper, less smooth.
3. If something was clamped: one swing row about `cross(clamped x, current x)`, one twist row about the swung x axis; the impulse may only push back.
4. Position step: one RotationEuler part toward the clamped rotation ([SwingTwistConstraintPart.h#L493](https://github.com/jrouwe/JoltPhysics/blob/89f6709ac5f0b6fdcde58a0adab966ca74ed3fda/Jolt/Physics/Constraints/ConstraintPart/SwingTwistConstraintPart.h#L493)).

Under 0.5° a limit counts as locked, over 179.5° as free ([SwingTwistConstraintPart.h#L50](https://github.com/jrouwe/JoltPhysics/blob/89f6709ac5f0b6fdcde58a0adab966ca74ed3fda/Jolt/Physics/Constraints/ConstraintPart/SwingTwistConstraintPart.h#L50)). Limits act only once violated, not ahead of time.

Traps in the comments: comparing sin(angle/2) instead of angles picks the wrong side for extreme values ([SwingTwistConstraintPart.h#L160](https://github.com/jrouwe/JoltPhysics/blob/89f6709ac5f0b6fdcde58a0adab966ca74ed3fda/Jolt/Physics/Constraints/ConstraintPart/SwingTwistConstraintPart.h#L160)); the closest point on the ellipse once never returned for points very far outside [docs [ReleaseNotes.md#L43](https://github.com/jrouwe/JoltPhysics/blob/89f6709ac5f0b6fdcde58a0adab966ca74ed3fda/Docs/ReleaseNotes.md#L43)].

### 3.5 Springs, motors, friction

- One row, three modes ([SpringSettings.h#L15](https://github.com/jrouwe/JoltPhysics/blob/89f6709ac5f0b6fdcde58a0adab966ca74ed3fda/Jolt/Physics/Constraints/SpringSettings.h#L15)) [code]: Hz + ratio; stiffness + damping (N/m, N·s/m or per rad); the same divided by mass ("acceleration mode"). `softness = 1/(h(c + hk))`, `bias = h·k·softness·C`, `Meff = 1/(JM⁻¹Jᵀ + softness)` ([SpringPart.h#L36](https://github.com/jrouwe/JoltPhysics/blob/89f6709ac5f0b6fdcde58a0adab966ca74ed3fda/Jolt/Physics/Constraints/ConstraintPart/SpringPart.h#L36)). With Hz: k = Meff·ω², c = 2·Meff·ζ·ω. Hz 0 = hard.
- Motor states Off, Velocity, Position, PositionAndVelocity; default spring 2 Hz, ζ 1; min and max force and torque may differ (push only, for example) ([MotorSettings.h#L16](https://github.com/jrouwe/JoltPhysics/blob/89f6709ac5f0b6fdcde58a0adab966ca74ed3fda/Jolt/Physics/Constraints/MotorSettings.h#L16)) [code].
- **Off means friction**: the same row with target 0 and clamp ±friction·h ([HingeConstraint.cpp#L292](https://github.com/jrouwe/JoltPhysics/blob/89f6709ac5f0b6fdcde58a0adab966ca74ed3fda/Jolt/Physics/Constraints/HingeConstraint.cpp#L292)) [code].
- A position motor with limits must not take the shortest way: the angle is measured from the middle of the allowed range, else the motor pushes against the limit for ever ([HingeConstraint.cpp#L205](https://github.com/jrouwe/JoltPhysics/blob/89f6709ac5f0b6fdcde58a0adab966ca74ed3fda/Jolt/Physics/Constraints/HingeConstraint.cpp#L205); fixed recently, [docs [ReleaseNotes.md#L62](https://github.com/jrouwe/JoltPhysics/blob/89f6709ac5f0b6fdcde58a0adab966ca74ed3fda/Docs/ReleaseNotes.md#L62)]).
- Docs: Hz up to half the step rate; 20 Hz is stiff and 2 Hz soft at 60 steps per second ([Architecture.md#L495](https://github.com/jrouwe/JoltPhysics/blob/89f6709ac5f0b6fdcde58a0adab966ca74ed3fda/Docs/Architecture.md#L495)).

### 3.6 Solver

- Defaults: 10 velocity steps, 2 position steps, β = 0.2 ([PhysicsSettings.h#L45](https://github.com/jrouwe/JoltPhysics/blob/89f6709ac5f0b6fdcde58a0adab966ca74ed3fda/Jolt/Physics/PhysicsSettings.h#L45)) [code]. Classic sequential impulses with no substeps by default; `Update` takes `inCollisionSteps`.
- In every iteration joints first, then contacts, for velocities ([PhysicsSystem.cpp#L1555](https://github.com/jrouwe/JoltPhysics/blob/89f6709ac5f0b6fdcde58a0adab966ca74ed3fda/Jolt/Physics/PhysicsSystem.cpp#L1555)) and for positions ([PhysicsSystem.cpp#L2705](https://github.com/jrouwe/JoltPhysics/blob/89f6709ac5f0b6fdcde58a0adab966ca74ed3fda/Jolt/Physics/PhysicsSystem.cpp#L2705)); it stops early if no impulse was applied [code].
- Joints are HARD in velocity (bias 0) and the drift is corrected after, directly on the positions, 20% per position step; soft rows skip the position step [code]. So the correction adds no velocity [code]; that this is the reason for it is [guess].
- Warm start scaled by the ratio of the time steps, max 4 ([PhysicsSystem.cpp#L223](https://github.com/jrouwe/JoltPhysics/blob/89f6709ac5f0b6fdcde58a0adab966ca74ed3fda/Jolt/Physics/PhysicsSystem.cpp#L223)) [code].
- **Priority**: joints of an island are sorted by `mConstraintPriority`, low first, so high ones have the last word ([ConstraintManager.cpp#L103](https://github.com/jrouwe/JoltPhysics/blob/89f6709ac5f0b6fdcde58a0adab966ca74ed3fda/Jolt/Physics/Constraints/ConstraintManager.cpp#L103)) [code].
- **Colours only for big islands**: 128 or more joints + contacts; 32 groups, greedy, the last one serial; groups under 32 items are merged into the serial one ([LargeIslandSplitter.h#L34](https://github.com/jrouwe/JoltPhysics/blob/89f6709ac5f0b6fdcde58a0adab966ca74ed3fda/Jolt/Physics/LargeIslandSplitter.h#L34), [LargeIslandSplitter.cpp#L239](https://github.com/jrouwe/JoltPhysics/blob/89f6709ac5f0b6fdcde58a0adab966ca74ed3fda/Jolt/Physics/LargeIslandSplitter.cpp#L239)) [code].

### 3.7 Ragdoll

- **`Stabilize()`** ([Ragdoll.cpp#L51](https://github.com/jrouwe/JoltPhysics/blob/89f6709ac5f0b6fdcde58a0adab966ca74ed3fda/Jolt/Physics/Ragdoll/Ragdoll.cpp#L51)) [code], after Oliver Strunk (Havok), "Stop my Constraints from Blowing Up!":
  1. from the root down, the mass ratio child/parent is clamped to **0.8 … 1.2**, then all masses are scaled so the total stays the same, inertia with them;
  2. from the leaves up, each parent's principal inertias are raised to at least the sum of those of its children, but at most **×2** of its own.
- `CalculateConstraintPriorities`: joints near the root get the higher priority ([Ragdoll.cpp#L192](https://github.com/jrouwe/JoltPhysics/blob/89f6709ac5f0b6fdcde58a0adab966ca74ed3fda/Jolt/Physics/Ragdoll/Ragdoll.cpp#L192)) [code].
- `DisableParentChildCollisions`: a table of 1 bit per pair of bodies in the ragdoll; given a pose, it also turns off every pair that touches in it ([Ragdoll.cpp#L224](https://github.com/jrouwe/JoltPhysics/blob/89f6709ac5f0b6fdcde58a0adab966ca74ed3fda/Jolt/Physics/Ragdoll/Ragdoll.cpp#L224)) [code].
- `DriveToPoseUsingMotors` works for SwingTwist and Hinge; `DriveToPoseUsingKinematics` sets velocities ([Ragdoll.cpp#L653](https://github.com/jrouwe/JoltPhysics/blob/89f6709ac5f0b6fdcde58a0adab966ca74ed3fda/Jolt/Physics/Ragdoll/Ragdoll.cpp#L653)) [code].
- After a teleport call `ResetWarmStart`; calling it every frame makes chains sag ([Constraint.h#L168](https://github.com/jrouwe/JoltPhysics/blob/89f6709ac5f0b6fdcde58a0adab966ca74ed3fda/Jolt/Physics/Constraints/Constraint.h#L168)) [code comment].

### 3.8 Collision, breaking, sleep, what is missing

- **Joined bodies collide by default**: a constraint does not touch collision, bodies do not know their constraints; the user filters with a group filter [docs [Architecture.md#L489](https://github.com/jrouwe/JoltPhysics/blob/89f6709ac5f0b6fdcde58a0adab966ca74ed3fda/Docs/Architecture.md#L489), [Architecture.md#L656](https://github.com/jrouwe/JoltPhysics/blob/89f6709ac5f0b6fdcde58a0adab966ca74ed3fda/Docs/Architecture.md#L656)].
- Breaking: read `GetTotalLambda…` after the step and disable [docs [Architecture.md#L557](https://github.com/jrouwe/JoltPhysics/blob/89f6709ac5f0b6fdcde58a0adab966ca74ed3fda/Docs/Architecture.md#L557)].
- An active body wakes the other; only dynamic pairs are linked in an island ([TwoBodyConstraint.cpp#L23](https://github.com/jrouwe/JoltPhysics/blob/89f6709ac5f0b6fdcde58a0adab966ca74ed3fda/Jolt/Physics/Constraints/TwoBodyConstraint.cpp#L23)) [code].
- Slider: "body 1 should be the heaviest body", since rotation is solved from body 1 ([SliderConstraint.h#L25](https://github.com/jrouwe/JoltPhysics/blob/89f6709ac5f0b6fdcde58a0adab966ca74ed3fda/Jolt/Physics/Constraints/SliderConstraint.h#L25)) [code comment].
- The path joint does not follow the turning of the path in velocity: "not entirely correct" ([PathConstraint.cpp#L311](https://github.com/jrouwe/JoltPhysics/blob/89f6709ac5f0b6fdcde58a0adab966ca74ed3fda/Jolt/Physics/Constraints/PathConstraint.cpp#L311)) [code comment].
- The gear corrects drift only if it is given the two hinges ([GearConstraint.cpp#L96](https://github.com/jrouwe/JoltPhysics/blob/89f6709ac5f0b6fdcde58a0adab966ca74ed3fda/Jolt/Physics/Constraints/GearConstraint.cpp#L96)) [code].
- Not there: soft angular limits outside the hinge, springs on locked axes (a "bushing"), reduced coordinates [code].

---

## 4. Rapier

### 4.1 One generic joint

[code] [generic_joint.rs#L276](https://github.com/dimforge/rapier/blob/475caa3ff4646fd9a796b67d14116256f4962bc7/src/dynamics/joint/generic_joint.rs#L276): two local frames and **four masks of 6 bits**: `locked_axes`, `limit_axes`, `motor_axes`, `coupled_axes`; then `limits[6]`, `motors[6]`, `softness` (Hz, ζ), `contacts_enabled` (default **true**), `enabled`.

| type | locks | extra |
|---|---|---|
| Fixed | 6 | |
| Revolute | 3 lin + ang Y, Z | limit and motor on ang X |
| Prismatic | lin Y, Z + 3 ang | limit and motor on lin X |
| Spherical (3D) | 3 lin | limit and motor per angular axis |
| Rope ([rope_joint.rs#L32](https://github.com/dimforge/rapier/blob/475caa3ff4646fd9a796b67d14116256f4962bc7/src/dynamics/joint/rope_joint.rs#L32)) | none | 3 lin coupled, max distance |
| Spring ([spring_joint.rs#L32](https://github.com/dimforge/rapier/blob/475caa3ff4646fd9a796b67d14116256f4962bc7/src/dynamics/joint/spring_joint.rs#L32)) | none | 3 lin coupled, position motor in force mode |
| PinSlot (2D only) | lin Y | |

"Coupled" axes are treated as one: the row acts on the distance. Cartesian, planar, cylindrical, universal joints are the generic one with other masks [docs, website/docs/user_guides/templates/joints.mdx].

### 4.2 Rows

One row per axis, built in [joint_velocity_constraint.rs#L147](https://github.com/dimforge/rapier/blob/475caa3ff4646fd9a796b67d14116256f4962bc7/src/dynamics/solver/joint_constraint/joint_velocity_constraint.rs#L147), rebuilt at every substep from the current poses [code].

- **Lever arms** ([joint_constraint_helper.rs#L95](https://github.com/dimforge/rapier/blob/475caa3ff4646fd9a796b67d14116256f4962bc7/src/dynamics/solver/joint_constraint/joint_constraint_helper.rs#L95)): the anchor of body 1 is moved to the anchor of body 2 along the free axes. It is Jolt's r1+u.
- **Locked linear axis**: n = axis of frame 1, `C = (p2 − p1)·n`.
- **Locked angular axis** ([joint_constraint_helper.rs#L628](https://github.com/dimforge/rapier/blob/475caa3ff4646fd9a796b67d14116256f4962bc7/src/dynamics/solver/joint_constraint/joint_constraint_helper.rs#L628)): `C = imag(conj(q1)·q2)[axis]`, sign fixed by the dot of the quaternions. Derivative ([rotation_ops.rs#L68](https://github.com/dimforge/rapier/blob/475caa3ff4646fd9a796b67d14116256f4962bc7/src/utils/rotation_ops.rs#L68)): `½(v1·v2ᵀ + w1·w2·I − [w2·v1 + w1·v2]× + [v1]×[v2]×)`, one row per axis. It is the SAME function as Box3D's hinge, written differently: both match the finite difference **[checked, 2e-11]**.
- **Angular limit** ([joint_constraint_helper.rs#L468](https://github.com/dimforge/rapier/blob/475caa3ff4646fd9a796b67d14116256f4962bc7/src/dynamics/solver/joint_constraint/joint_constraint_helper.rs#L468)): angle measured **from the middle of the allowed range** and wrapped to (−π, π], compared with ±half range, so a range may sit anywhere on the circle; a range of a full turn or more = free. J is the plain axis of frame 1. Their comment: with a sine the gradient vanishes opposite the centre and the row degenerates.
  - J is exact only for a hinge. With a free swing (spherical joint) it is **9% off at 10° of swing, 26% at 30°, 71% at 90° [checked]**: Box3D's extra `tan(swing/2)` term is what is missing.
- Coupled angular limit: exactly 2 axes = a circular cone; the angular coupled motor is "TODO".
- Limits: ONE row for min and max with bounds switched by which side is violated, **not speculative**, bias capped by `max_corrective_velocity` (3 m/s by default) so a deep violation "recovers over a few steps instead of catapulting the bodies" ([joint_constraint_helper.rs#L198](https://github.com/dimforge/rapier/blob/475caa3ff4646fd9a796b67d14116256f4962bc7/src/dynamics/solver/joint_constraint/joint_constraint_helper.rs#L198)). The rope is the exception: it looks ahead ([joint_constraint_helper.rs#L252](https://github.com/dimforge/rapier/blob/475caa3ff4646fd9a796b67d14116256f4962bc7/src/dynamics/solver/joint_constraint/joint_constraint_helper.rs#L252)).
- **Motor** ([motor_model.rs#L37](https://github.com/dimforge/rapier/blob/475caa3ff4646fd9a796b67d14116256f4962bc7/src/dynamics/joint/motor_model.rs#L37)): `erp/dt = k/(dt·k + c)`, `cfm = 1/(dt²k + dt·c)`, multiplied by the row's inverse mass in AccelerationBased (default) and not in ForceBased. If the axis also has limits, the target velocity is clamped so that the motor cannot cross them in one step. Clamp ±max_force·dt.
- **Rows of one joint are made orthogonal** by Gram-Schmidt in the mass metric ([joint_constraint_helper.rs#L676](https://github.com/dimforge/rapier/blob/475caa3ff4646fd9a796b67d14116256f4962bc7/src/dynamics/solver/joint_constraint/joint_constraint_helper.rs#L676)), so one sweep solves the locked rows together, like a block solve. Rows with a force limit are not removed from the others "because they may not deliver the necessary forces".

### 4.3 Solver

- 4 substeps, 1 biased pass, 1 relax pass ([integration_parameters.rs#L406](https://github.com/dimforge/rapier/blob/475caa3ff4646fd9a796b67d14116256f4962bc7/src/dynamics/integration_parameters.rs#L406)) [code]. Per-body extra iterations exist.
- **Joints are practically rigid**: default 1e6 Hz, ζ 1 ([integration_parameters.rs#L78](https://github.com/dimforge/rapier/blob/475caa3ff4646fd9a796b67d14116256f4962bc7/src/dynamics/integration_parameters.rs#L78)), so erp ≈ 1 and cfm ≈ 0. Contacts: 30 Hz, ζ 10. Very different from Box3D's 60 Hz, ζ 2.
- **Joints are NOT warm-started by default** (`warmstart_joints: false`, [integration_parameters.rs#L429](https://github.com/dimforge/rapier/blob/475caa3ff4646fd9a796b67d14116256f4962bc7/src/dynamics/integration_parameters.rs#L429)); the comment says that turning it on "noticeably improves convergence of stiff joint assemblies" [code].
- Order: all joints before any contact, in both passes: "the last constraint solved on a body wins its velocity residual and contacts must win, else a joint re-imposed after a heavier body's contacts lets it push through" ([solve.rs#L162](https://github.com/dimforge/rapier/blob/475caa3ff4646fd9a796b67d14116256f4962bc7/src/dynamics/solver/staged_island_solver/solve.rs#L162)) [code].
- **Colours** ([interaction_groups.rs#L59](https://github.com/dimforge/rapier/blob/475caa3ff4646fd9a796b67d14116256f4962bc7/src/dynamics/solver/interaction_groups.rs#L59)) [code]: 128 colours, joints avoid the colours the contacts of their bodies use; the top 8 are for pairs with a fixed body; colour 128 = could not colour, serial. The colour is kept from step to step. A colour with fewer than 64 joints goes to the serial tail, by scene and never by number of threads, so that results do not depend on the machine ([mod.rs#L46](https://github.com/dimforge/rapier/blob/475caa3ff4646fd9a796b67d14116256f4962bc7/src/dynamics/solver/staged_island_solver/mod.rs#L46)).
- SIMD groups need joints with the same masks ("row signature"); 3D motors have no SIMD version ([generic_joint.rs#L349](https://github.com/dimforge/rapier/blob/475caa3ff4646fd9a796b67d14116256f4962bc7/src/dynamics/joint/generic_joint.rs#L349)).

### 4.4 Multibody joints (reduced coordinates)

[code] [multibody_joint.rs#L20](https://github.com/dimforge/rapier/blob/475caa3ff4646fd9a796b67d14116256f4962bc7/src/dynamics/joint/multibody_joint/multibody_joint.rs#L20) and [docs] website/docs/user_guides/templates/joint_constraints.mdx
- The same `GenericJoint`, but the state is the free coordinates only; locked axes cannot drift. A dense mass matrix per multibody, LU factored at each step.
- Limits, motors, dry friction and coupling of two coordinates (`q2 = k·q1 + offset`: a gear) are rows on one coordinate; also armature, implicit springs, inverse kinematics.
- **Trees only**: `insert` returns `None` for a loop ([multibody_joint_set.rs#L162](https://github.com/dimforge/rapier/blob/475caa3ff4646fd9a796b67d14116256f4962bc7/src/dynamics/joint/multibody_joint/multibody_joint_set.rs#L162)); loops are closed with an impulse joint.
- **2 free angular axes are `todo!()`** ([multibody_joint.rs#L165](https://github.com/dimforge/rapier/blob/475caa3ff4646fd9a796b67d14116256f4962bc7/src/dynamics/joint/multibody_joint/multibody_joint.rs#L165)): a universal multibody joint panics.
- With 3 free angular axes the coordinates used by limits are the sum of ω·dt, not angles [code]; so limits on a spherical multibody joint would drift [guess].
- Solved serially. Joint forces cannot be read back. The docs advise it for robots, impulse joints for games.

### 4.5 Collision, breaking, sleep, traps

- Contacts between joined bodies are ON by default; if any joint between the two says no, the pair is dropped in the narrow phase ([pair_update.rs#L221](https://github.com/dimforge/rapier/blob/475caa3ff4646fd9a796b67d14116256f4962bc7/src/geometry/narrow_phase/pair_update.rs#L221)) [code]. A multibody has one more switch for all its links.
- Breaking: read the impulses and remove the joint; no thresholds, no events for joints [docs, joints.mdx].
- Joint frames given by one axis only must be completed with the minimal rotation from x, "NOT an arbitrary orthonormal basis", else the two frames disagree by a twist and the locked axes fight ([generic_joint.rs#L392](https://github.com/dimforge/rapier/blob/475caa3ff4646fd9a796b67d14116256f4962bc7/src/dynamics/joint/generic_joint.rs#L392)) [code].
- Contact recycling: joint-based contact filtering is skipped until the pair moves, so switching `contacts_enabled` on a resting pair acts late ([integration_parameters.rs#L310](https://github.com/dimforge/rapier/blob/475caa3ff4646fd9a796b67d14116256f4962bc7/src/dynamics/integration_parameters.rs#L310)) [code comment; the consequence is guess].
- Motors of multibodies had left compliance out of the mass until 0.35.2 [docs [CHANGELOG.md#L94](https://github.com/dimforge/rapier/blob/475caa3ff4646fd9a796b67d14116256f4962bc7/CHANGELOG.md#L94)].

---

## 5. Tables

### 5.1 Joint types

| joint | Box3D | Box2D | Jolt | Rapier |
|---|---|---|---|---|
| fixed / weld | yes, may be soft | yes | yes, rigid only | yes |
| ball | spherical | — | Point | Spherical |
| ball with cone + twist | yes, circular cone | — | Cone; SwingTwist (elliptic or pyramid) | per axis or circular cone (generic, coupled) |
| hinge | yes | yes | yes | yes |
| slider | yes | yes | yes | yes |
| distance / rope / spring | one joint | one joint | Distance | Rope, Spring |
| generic 6 axes | no (motion lock: 3 lin + 2 ang flags) | no | SixDOF | everything is one |
| wheel with suspension | wheel, tire | wheel | Vehicle (ray or shape cast) | ray-cast vehicle controller |
| gear | no | removed in 3.0 | yes | multibody coupling only |
| rack, pulley, path | no | pulley removed | yes | no |
| drive to a pose (mouse, hand) | motor | motor | SixDOF motors | generic motors |
| keep upright | parallel | — | — | — |
| collision filter only | filter | filter | group filter | — |
| reduced coordinates | no | no | no | multibody |

### 5.2 Choices

| | Box3D / Box2D | Jolt | Rapier |
|---|---|---|---|
| structure | a solver for each type | types made of shared parts | one joint, masks per axis |
| softness of "rigid" | 60 Hz, ζ 2, max 0.25/h | hard + 20% position correction ×2 | 1e6 Hz, ζ 1 |
| loops | 4 substeps × (1 + 1 relax) (the substep count is the user's) | 1 step × 10 velocity + 2 position | 4 substeps × (1 + 1 relax) |
| joint warm start | yes | yes | off by default |
| limits | 2 rows, speculative | 1 row, once violated | 1 row, once violated |
| locked angular error | hinge: exact quaternion; weld: approximate | dot products (hinge), approximate quaternion | exact quaternion |
| order | mixed, by colour; static pairs last | joints, then contacts, at every iteration | all joints, then all contacts, in every pass |
| colours | 24, shared | 32, islands ≥ 128 only | 128, shared, ≥ 64 joints |
| joined bodies collide | no by default | yes by default | yes by default |
| breaking | event over a threshold | the user reads λ | the user reads impulses |
| frames from | body origin | centre of mass or world | body origin |

---

## 6. For a 6x6 block solver (AVBD)

What the engines give, rewritten as "C, derivatives, stiffness, limit" [formulas read or checked; the advice is mine, [guess]]:

1. **One set of six errors is enough for every type.** Linear: `(pB − pA)·a_i` with the axes a_i of frame A; derivatives A: −a_i, −(rA+d)×a_i; B: a_i, rB×a_i. Angular: `2·relQ.v_i`, derivative B: `rotate(qA, s·e_i + v×e_i)`, A: the opposite. The mask says which are locked. In the block solver the six rows of one joint add into the same 6x6, so the ordering inside a joint and Rapier's Gram-Schmidt are not needed.
2. **Limits, spring, motor and friction are the same row** with a different target, stiffness and force range. Friction = velocity target 0 with a small max torque.
3. **Cone and twist**: either Box3D's two exact scalar rows, or Jolt's way: clamp the relative rotation to what is allowed and use the 3 errors toward the clamped one. The second reuses the locked-axis code, and has no singular axis at zero swing (it is simply inactive).
4. **Error size matters more in a position solver**: `2·relQ.v` grows to 2 at 180°, `sin(angle)` (dot products) falls back to zero there. Use the quaternion.
5. **The mass ratio** (10 to 1 in the docs of Box2D) is a limit of sweeps over velocities; AVBD is said to do better, with its growing stiffness. I did not check that here.
6. **Colours**: in Box3D, Jolt and Rapier a colour is a set of JOINTS that share no body. In AVBD a colour is a set of BODIES that share no joint, so joints must enter the body colouring like contacts do; two joined bodies with contacts off still need different colours.

---

## 7. What surprised me

1. Box3D makes "rigid" joints soft on purpose, at most a quarter of the substep rate, because stiffer jitters. Jolt and Rapier go for hard rows.
2. Box3D, from the same author who has a solver for each type, has no generic joint; Rapier threw away its separate types in 0.12 for one generic joint [docs [CHANGELOG.md#L1057](https://github.com/dimforge/rapier/blob/475caa3ff4646fd9a796b67d14116256f4962bc7/CHANGELOG.md#L1057)]. Both work.
3. Rapier does not warm-start joints by default, and says itself that it would help.
4. Rapier's angular limits use the wrong derivative once a spherical joint swings [checked]; nobody seems to have complained, so perhaps an approximate derivative is good enough for limits [guess].
5. Box3D's twist derivative carries a "todo verify": it is right [checked].
6. Jolt changes the user's masses to keep a ragdoll standing (ratio 0.8 … 1.2, inertia up to ×2), and it is the recommended way.
7. The default for collision between joined bodies is split: off in Box3D and Box2D, on in Jolt and Rapier.
8. Rapier puts ALL contacts after ALL joints, and says why: a joint may stretch, a body must not go through the floor. Jolt has the same order without a reason written; Box3D only puts the static pairs last.
9. `todo!()` for 2 angular axes in Rapier's multibodies.
10. None breaks joints by itself.

---

## 8. Not verified

- Nothing was run: no measure of stretching, drift, speed or stability of any engine.
- The "defects" in 1.7 are from reading only.
- Whether Rapier's limit derivative makes a visible difference.
- The Havok talk behind Jolt's `Stabilize` was not opened; only Jolt's comment.
- Jolt's skeleton mapper, motorcycle and tracked controllers were only skimmed; Rapier's soft-body attachments not read.
- Box2D's per-joint code was read fully for the revolute only; for the others I rely on the list, the shared base and the docs.
