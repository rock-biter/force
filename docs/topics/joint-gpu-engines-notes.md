# Joints in GPU physics engines and in the big game engines

*Reading notes behind [Joint](./joint.md) · December 30, 2026 · collected by an agent of Claude's. The formulas and defaults the page rests on were read again in the code; the rest was not.*

Notes for the design of joints in a WebGPU engine whose rigid bodies are solved by AVBD (one 6x6 system per body, bodies of one colour in parallel, 3 substeps x 3 iterations).
Collected 30 December 2026. Nothing from the repos was built or run. Every claim is marked **[code]** (read in code), **[docs]** (read in official docs), **[issue]** (read in the project's own issue or changelog), **[mine]** (my calculation) or **[guess]**.

Versions read:

| Source | Commit or version |
| --- | --- |
| Newton | `59871638a8bf` (29 Dec 2026, after 1.9.0) and tag v1.5.2 `cf5378db6002` for the old AVBD path |
| PhysX | `f87feb8a733d` (30 Nov 2026), docs 5.6.1 |
| MuJoCo / MuJoCo Warp | `77a9c14b653b` / `f2d09aeae2b6` |
| Bullet | `d3afe76132fc` |
| Godot / godot-docs | `b729a56c8996` (4.9 dev) / `c8f2332886da` |
| Unity | Manual (current pages), Unity Physics 1.4.7, Havok Physics for Unity 1.4.2 |
| Unreal | docs 5.9, Python API pages of 5.8 |
| Havok | `@babylonjs/havok` 1.3.14 typings, Babylon.js docs |

---

# 1. Newton

## 1.1 The one thing to know first: Newton left classic AVBD

Its solver is still called VBD/AVBD, but the *augmented* part changed. **[issue][code]**

- Up to 1.5: classic AVBD. Hard rows `λ += k (C − α C0)`, soft rows with no λ, a penalty that ramps `k ← min(k_max, k + β|C|)`, per-step decay of k and λ by 0.999, α = 0.95. The default β was already **0** ("fixed-k"): the growth was off, k sat at its ceiling, 1e5 for joints. With β > 0 it would start at 100 (linear) and 10 (angular). Drives and limits were soft penalties only. [rigid_vbd_kernels.py:879-960](https://github.com/newton-physics/newton/blob/cf5378db6002b5c19b86344737cdd40cb8e08f0c/newton/_src/solvers/vbd/rigid_vbd_kernels.py#L879-L960), [rigid_vbd_kernels.py:2975-3130](https://github.com/newton-physics/newton/blob/cf5378db6002b5c19b86344737cdd40cb8e08f0c/newton/_src/solvers/vbd/rigid_vbd_kernels.py#L2975-L3130), [rigid_vbd_kernels.py:4395-4600](https://github.com/newton-physics/newton/blob/cf5378db6002b5c19b86344737cdd40cb8e08f0c/newton/_src/solvers/vbd/rigid_vbd_kernels.py#L4395-L4600)
- 1.6: "compliant ALM" as an option ([#3333](https://github.com/newton-physics/newton/issues/3333)); 1.8: default; 1.9: the old path removed ([#5215](https://github.com/newton-physics/newton/issues/5215)). [CHANGELOG.md:271-312](https://github.com/newton-physics/newton/blob/59871638a8bf8c8a13b8cd3fe25c4a8b1d5809ca/CHANGELOG.md#L271-L312), [CHANGELOG.md:705-707](https://github.com/newton-physics/newton/blob/59871638a8bf8c8a13b8cd3fe25c4a8b1d5809ca/CHANGELOG.md#L705-L707), [CHANGELOG.md:1276](https://github.com/newton-physics/newton/blob/59871638a8bf8c8a13b8cd3fe25c4a8b1d5809ca/CHANGELOG.md#L1276), [CHANGELOG.md:1337](https://github.com/newton-physics/newton/blob/59871638a8bf8c8a13b8cd3fe25c4a8b1d5809ca/CHANGELOG.md#L1337)
- α (soft correction of the starting error) is deprecated and 0 by default: "start from a consistent configuration instead". [CHANGELOG.md:273](https://github.com/newton-physics/newton/blob/59871638a8bf8c8a13b8cd3fe25c4a8b1d5809ca/CHANGELOG.md#L273)

## 1.2 The row they use now: compliant ALM

A row has an error C, a *material* stiffness k [N/m or N·m/rad] that is physical and finite, an internal penalty ρ chosen by the solver, and a multiplier λ. **[code]** [rigid_vbd_kernels.py:97-151](https://github.com/newton-physics/newton/blob/59871638a8bf8c8a13b8cd3fe25c4a8b1d5809ca/newton/_src/solvers/vbd/rigid_vbd_kernels.py#L97-L151)

```
k_eff = k ρ / (k + ρ)        s = k / (k + ρ)
force      f = k_eff C + s λ
Hessian    H = k_eff
after each iteration   λ ← s (λ + ρ C)
```

- The fixed point is λ = k C and f = k C for any ρ **[mine]**: ρ changes how fast it converges, not what it converges to. In classic AVBD the penalty is also the softness, so the two are mixed.
- Both formulas are written in two branches (k ≥ ρ and k < ρ) so that float32 never forms ρC and never loses the smaller of the two fractions. `k ≤ 0` retires the row and clears λ. [rigid_vbd_kernels.py:118-151](https://github.com/newton-physics/newton/blob/59871638a8bf8c8a13b8cd3fe25c4a8b1d5809ca/newton/_src/solvers/vbd/rigid_vbd_kernels.py#L118-L151)
- **ρ is fixed for the whole step. It does not grow.** [rigid_vbd_kernels.py:177-211](https://github.com/newton-physics/newton/blob/59871638a8bf8c8a13b8cd3fe25c4a8b1d5809ca/newton/_src/solvers/vbd/rigid_vbd_kernels.py#L177-L211)

| Row | ρ for the force | step of λ |
| --- | --- | --- |
| structural, drive | `max(support, 9k)`, so `k_eff ≥ 0.9 k` in each local solve | the same ρ |
| limit | `min(max(support, 9k), support + structural_ke)` | `support` only |
| particle attachment | `support` only [rigid_vbd_kernels.py:214-219](https://github.com/newton-physics/newton/blob/59871638a8bf8c8a13b8cd3fe25c4a8b1d5809ca/newton/_src/solvers/vbd/rigid_vbd_kernels.py#L214-L219) | the same |

`support` is the inertia the row feels, 1/dt² divided by the sum of inverse masses:

- linear: `(1/dt²) / (1/m_p + 1/m_c)`; the comment says it "deliberately excludes anchor-arm mobility". [rigid_vbd_kernels.py:4106-4121](https://github.com/newton-physics/newton/blob/59871638a8bf8c8a13b8cd3fe25c4a8b1d5809ca/newton/_src/solvers/vbd/rigid_vbd_kernels.py#L4106-L4121)
- angular: `(1/dt²) / (tr(I_p⁻¹)/3 + tr(I_c⁻¹)/3)`. [rigid_vbd_kernels.py:4096-4140](https://github.com/newton-physics/newton/blob/59871638a8bf8c8a13b8cd3fe25c4a8b1d5809ca/newton/_src/solvers/vbd/rigid_vbd_kernels.py#L4096-L4140)
- drive and limit rows: the exact scalar one, lever arm included. [rigid_vbd_kernels.py:4143-4195](https://github.com/newton-physics/newton/blob/59871638a8bf8c8a13b8cd3fe25c4a8b1d5809ca/newton/_src/solvers/vbd/rigid_vbd_kernels.py#L4143-L4195)

λ is kept from step to step times 0.999. **[code]** Defaults: 10 iterations, `rigid_joint_linear_ke = 1e5 N/m`, `rigid_joint_angular_ke = 1e5 N·m/rad`, damping 0, the same for every joint of the solver (not per joint). [solver_vbd.py:797-815](https://github.com/newton-physics/newton/blob/59871638a8bf8c8a13b8cd3fe25c4a8b1d5809ca/newton/_src/solvers/vbd/solver_vbd.py#L797-L815)
So a joint is never infinitely hard: 1 kg hanging at 1e5 N/m sags 0.1 mm, a chain that carries 1000 N opens 1 cm at the top **[mine]**.

## 1.3 Joint types

Enum [enums.py:262-290](https://github.com/newton-physics/newton/blob/59871638a8bf8c8a13b8cd3fe25c4a8b1d5809ca/newton/_src/sim/enums.py#L262-L290) **[code]**: PRISMATIC (1 free), REVOLUTE (1), BALL (3, quaternion), FIXED (0), FREE (6), DISTANCE (6, with min and max distance), D6 (up to 3 linear and 3 angular axes, any), ROD (6 soft: stretch, shear, bend, twist; it was CABLE).

A joint has a parent body (−1 = world), a child body and a local frame in each. Per free axis (`JointDofConfig`, [builder.py:1675-1745](https://github.com/newton-physics/newton/blob/59871638a8bf8c8a13b8cd3fe25c4a8b1d5809ca/newton/_src/sim/builder.py#L1675-L1745)): axis in the parent frame, `limit_lower/upper`, `limit_ke` 1e4, `limit_kd` 1e1, `target_q`, `target_qd`, `target_ke` 0, `target_kd` 0, `damping`, `stiffness`, `armature` [kg·m² or kg], `effort_limit` 1e6, `velocity_limit` 1e6, `friction`.

**The VBD/AVBD solver** supports BALL, FIXED, FREE, REVOLUTE, PRISMATIC, D6, ROD. **Not DISTANCE** (it raises an error). It also ignores `joint_armature`, `joint_friction`, **`joint_effort_limit`** and `joint_velocity_limit`: drives have no force limit. [solver_vbd.py:415-465](https://github.com/newton-physics/newton/blob/59871638a8bf8c8a13b8cd3fe25c4a8b1d5809ca/newton/_src/solvers/vbd/solver_vbd.py#L415-L465) **[code]** I found no breaking force anywhere in the solver **[code, by search]**. Open: dry friction in joints ([#4255](https://github.com/newton-physics/newton/issues/4255)), reading the reaction force ([#5629](https://github.com/newton-physics/newton/issues/5629)). **[issue]**

## 1.4 One evaluator, a projector for the free axes

`evaluate_joint_force_hessian` [rigid_vbd_kernels.py:2905-3710](https://github.com/newton-physics/newton/blob/59871638a8bf8c8a13b8cd3fe25c4a8b1d5809ca/newton/_src/solvers/vbd/rigid_vbd_kernels.py#L2905-L3710) dispatches by type, but all types but ROD call the same two functions, one linear and one angular, and differ only in the projector **[code]** [rigid_vbd_kernels.py:645-692](https://github.com/newton-physics/newton/blob/59871638a8bf8c8a13b8cd3fe25c4a8b1d5809ca/newton/_src/solvers/vbd/rigid_vbd_kernels.py#L645-L692):

```
P = I − Σ a aᵀ      over the free axes
```

| Type | P_lin | P_ang |
| --- | --- | --- |
| FIXED | I | I |
| BALL | I | (no angular row) |
| REVOLUTE | I | I − a aᵀ |
| PRISMATIC | I − a aᵀ | I |
| D6 | loop on free axes | loop on free axes |

Stored per joint: one ρ and one k for the linear part and one for the angular part, two vec3 multipliers (λ_lin, λ_ang), and for each free axis one λ for the drive and a separate one for the limit. P is a projector, so locking 1, 2 or 3 axes costs the same: no rows to count, no branches. **[code]**

**Linear part** [rigid_vbd_kernels.py:1580-1671](https://github.com/newton-physics/newton/blob/59871638a8bf8c8a13b8cd3fe25c4a8b1d5809ca/newton/_src/solvers/vbd/rigid_vbd_kernels.py#L1580-L1671) **[code]**

```
C = x_child_anchor − x_parent_anchor         (world)
f = k_eff P (C − α C0) + P s λ_lin + kd P Ċ
H_ll = (k_eff + kd/dt) P
torque = r × f     H_al = [r]× H_ll     H_aa = [r]×ᵀ H_ll [r]×
parent gets +f, child −f
```

Warning in the code: the free axis turns with the parent body, so `P_lin` changes at every call and the stored λ_lin (world) must be projected again at every read. [rigid_vbd_kernels.py:655-659](https://github.com/newton-physics/newton/blob/59871638a8bf8c8a13b8cd3fe25c4a8b1d5809ca/newton/_src/solvers/vbd/rigid_vbd_kernels.py#L655-L659)

**Angular part** [rigid_vbd_kernels.py:547-614](https://github.com/newton-physics/newton/blob/59871638a8bf8c8a13b8cd3fe25c4a8b1d5809ca/newton/_src/solvers/vbd/rigid_vbd_kernels.py#L547-L614), [rigid_vbd_kernels.py:1457-1523](https://github.com/newton-physics/newton/blob/59871638a8bf8c8a13b8cd3fe25c4a8b1d5809ca/newton/_src/solvers/vbd/rigid_vbd_kernels.py#L1457-L1523) **[code]**

```
q_rel   = q_p⁻¹ q_c
q_align = q_rel q_rel_rest⁻¹ ;  if w < 0 negate it       (short way round)
κ = axis · angle                                          (rotation vector, PARENT frame)
Jr⁻¹(κ) ≈ I + ½[κ]× + (1/12)[κ]×²
J = R_p · R(q_align) · Jr⁻ᵀ(κ)
f_local = k_eff P (κ − α C0) + P s λ_ang + kd P κ̇ ,   κ̇ = Jᵀ(ω_c − ω_p)
H_local = (k_eff + kd/dt) P
τ = ± J f_local          H_aa = J H_local Jᵀ
```

- κ, λ_ang and P_ang live in the parent frame: the axis is constant there, so λ_ang needs no re-projection. They project it anyway, "so stale or externally edited state cannot apply force along a free angular DOF".
- The 1/12 form is used at every angle (`_USE_SMALL_ANGLE_APPROX = True`, [rigid_vbd_kernels.py:87](https://github.com/newton-physics/newton/blob/59871638a8bf8c8a13b8cd3fe25c4a8b1d5809ca/newton/_src/solvers/vbd/rigid_vbd_kernels.py#L87)); at 180° the exact number would be 0.1013 instead of 0.0833 **[mine]**.
- **There is no geometric stiffness term** in the joint Hessian (the original AVBD adds one, made diagonal): pure Gauss-Newton, always positive semidefinite. **[code]** The body adds `1e-9 (tr/3 + 1)` on the diagonal of H_aa, then solves by LDLᵀ. [rigid_vbd_kernels.py:348](https://github.com/newton-physics/newton/blob/59871638a8bf8c8a13b8cd3fe25c4a8b1d5809ca/newton/_src/solvers/vbd/rigid_vbd_kernels.py#L348), [rigid_vbd_kernels.py:6193-6597](https://github.com/newton-physics/newton/blob/59871638a8bf8c8a13b8cd3fe25c4a8b1d5809ca/newton/_src/solvers/vbd/rigid_vbd_kernels.py#L6193-L6597)
- D6 with 2 or 3 free angular axes does **not** use κ: it uses Euler-like angles of its axes and their covectors, with the determinant clamped to 1e-4 near gimbal lock; with 2 free axes the locked rotation is the middle angle. [articulation.py:216-247](https://github.com/newton-physics/newton/blob/59871638a8bf8c8a13b8cd3fe25c4a8b1d5809ca/newton/_src/sim/articulation.py#L216-L247), [rigid_vbd_kernels.py:618-641](https://github.com/newton-physics/newton/blob/59871638a8bf8c8a13b8cd3fe25c4a8b1d5809ca/newton/_src/solvers/vbd/rigid_vbd_kernels.py#L618-L641)

**A trap I found by calculation [mine]** (finite differences, not seen in a Newton run; the script is not kept). On a hinge that spins, κ contains the whole hinge angle, so its perpendicular part depends on that angle. A fixed λ_ang gives a torque whose direction turns by θ/2 with the hinge, and **changes sign when the hinge crosses 180°**: at 179° it is (0.014, +1.562), at 181° (0.014, −1.562). The error of a 0.01 rad swing flips the same way. A λ kept from the step before is then wrong once a turn. A door never gets there; a wheel does it all the time. An error made of the two axes only, `axis_p × axis_c`, does not have this (Bullet, Newton's SemiImplicit); nor does swing–twist (Newton's XPBD).

## 1.5 Drives

[rigid_vbd_kernels.py:2483-2585](https://github.com/newton-physics/newton/blob/59871638a8bf8c8a13b8cd3fe25c4a8b1d5809ca/newton/_src/solvers/vbd/rigid_vbd_kernels.py#L2483-L2585) **[code]** One scalar row per free axis with its own λ. Spring and damper are fused:

```
K = kt + dt_damp/dt
e = ( kt (q − q*) + dt_damp (q̇ − q̇*) ) / K
f = k_eff(K) e + s λ_drive
angular:  τ = f (J a) ,  H_aa = k_eff (J a)(J a)ᵀ         [rigid_vbd_kernels.py:2819-2837](https://github.com/newton-physics/newton/blob/59871638a8bf8c8a13b8cd3fe25c4a8b1d5809ca/newton/_src/solvers/vbd/rigid_vbd_kernels.py#L2819-L2837)
linear:   direction a_w, arm r × a_w, rank one too        [rigid_vbd_kernels.py:2840-2860](https://github.com/newton-physics/newton/blob/59871638a8bf8c8a13b8cd3fe25c4a8b1d5809ca/newton/_src/solvers/vbd/rigid_vbd_kernels.py#L2840-L2860)
```

The target is **clamped to the limits first**: "so it never fights the separate limit row". A velocity motor is kt = 0. There is no maximum force.

## 1.6 Limits

[rigid_vbd_kernels.py:2503-2653](https://github.com/newton-physics/newton/blob/59871638a8bf8c8a13b8cd3fe25c4a8b1d5809ca/newton/_src/solvers/vbd/rigid_vbd_kernels.py#L2503-L2653) **[code]** A row of its own beside the drive, with soft stiffness and damping, one-sided. What the comments warn about:

1. **Choose the nearest bound, not the violated one.** "Violation-gated selection chatters at a resting bound where gap is zero but the multiplier is nonzero."
2. Compute the force; if it points away from the bound, force and Hessian are both 0. λ is clamped to its half line and cleared when the bound changes.
3. **Two penalties.** With the plain inertial ρ "a light link's effective limit stiffness stays far below its material stiffness, leaving the multiplier to build the reaction over several steps"; so the force uses the larger one, with a cap, because "an arbitrarily stiff limit should not overwhelm the body solve and lose its active gap to float32 rounding".
4. **λ climbs only with the inertial ρ**: "a larger step taken from an unconverged violation can push the next body solve back inside the limit, so the active set alternates between sweeps". The changelog calls the fault "growing joint-limit oscillations". [CHANGELOG.md:438](https://github.com/newton-physics/newton/blob/59871638a8bf8c8a13b8cd3fe25c4a8b1d5809ca/CHANGELOG.md#L438) **[issue]**

Still open: limits give way at large steps, a robot's torso 0.35 rad past its limit at 4 ms ([#4720](https://github.com/newton-physics/newton/issues/4720)). **[issue]**

**Angles beyond a turn** [rigid_vbd_kernels.py:2869-2901](https://github.com/newton-physics/newton/blob/59871638a8bf8c8a13b8cd3fe25c4a8b1d5809ca/newton/_src/solvers/vbd/rigid_vbd_kernels.py#L2869-L2901) **[code]**: the hinge angle is unwrapped to the value nearest to the previous step (so less than π per step), and at reset to the turn that violates the limits least, with 0.1 rad of tolerance. Behind it two bugs: a target of −2π that reached −49 rad (#4470), a hinge inside its limits that made a full turn after a reset (#5379). **[issue]**

## 1.7 Order of a step, colouring

- Once per step: ρ, C0, decay of λ. Then for each iteration: for each colour, gather attachments, mimic joints and contacts, then each body loops over its own joints (a CSR list) and solves its 6x6. **After all colours**, one pass over the joints updates every λ in parallel. [solver_vbd.py:4953-5330](https://github.com/newton-physics/newton/blob/59871638a8bf8c8a13b8cd3fe25c4a8b1d5809ca/newton/_src/solvers/vbd/solver_vbd.py#L4953-L5330), [rigid_vbd_kernels.py:4230-4556](https://github.com/newton-physics/newton/blob/59871638a8bf8c8a13b8cd3fe25c4a8b1d5809ca/newton/_src/solvers/vbd/rigid_vbd_kernels.py#L4230-L4556), [rigid_vbd_kernels.py:6601-7100](https://github.com/newton-physics/newton/blob/59871638a8bf8c8a13b8cd3fe25c4a8b1d5809ca/newton/_src/solvers/vbd/rigid_vbd_kernels.py#L6601-L7100) **[code]** So the row is evaluated twice per iteration, once from each body, and nothing is written to a shared place.
- Bodies joined by a joint or tendon never share a colour. Computed on the CPU before the simulation. **Contacts are not coloured**: two bodies of the same colour may touch, and then their contact row uses a doubled metric. [graph_coloring.py:421-483](https://github.com/newton-physics/newton/blob/59871638a8bf8c8a13b8cd3fe25c4a8b1d5809ca/newton/_src/sim/graph_coloring.py#L421-L483), [simulation_tuning_vbd.rst:695-717](https://github.com/newton-physics/newton/blob/59871638a8bf8c8a13b8cd3fe25c4a8b1d5809ca/docs/concepts/simulation_tuning_vbd.rst#L695-L717) **[code][docs]**
- Rows that touch four bodies (mimic joints) can have several of them in one colour: their Hessian is multiplied by the number of same-colour bodies ("majorize"), so that simultaneous moves still go down. [joint_mimic_kernels.py](https://github.com/newton-physics/newton/blob/59871638a8bf8c8a13b8cd3fe25c4a8b1d5809ca/newton/_src/solvers/vbd/joint_mimic_kernels.py) **[code]**
- Joined bodies do not collide by default (`collision_filter_parent = True`), except that a non-fixed joint to the world keeps collisions. Near neighbours further along a cable still collide and need filters by hand. [builder.py:2678](https://github.com/newton-physics/newton/blob/59871638a8bf8c8a13b8cd3fe25c4a8b1d5809ca/newton/_src/sim/builder.py#L2678), [builder.py:7437](https://github.com/newton-physics/newton/blob/59871638a8bf8c8a13b8cd3fe25c4a8b1d5809ca/newton/_src/sim/builder.py#L7437) **[code]**

## 1.8 Rods, attachments

- **ROD** [rigid_vbd_kernels.py:1527-1577](https://github.com/newton-physics/newton/blob/59871638a8bf8c8a13b8cd3fe25c4a8b1d5809ca/newton/_src/solvers/vbd/rigid_vbd_kernels.py#L1527-L1577), [rigid_vbd_kernels.py:1742-1828](https://github.com/newton-physics/newton/blob/59871638a8bf8c8a13b8cd3fe25c4a8b1d5809ca/newton/_src/solvers/vbd/rigid_vbd_kernels.py#L1742-L1828) **[code]**: stretch and shear `u = R_pᵀ(x_c − x_p)` in the parent's material frame, bend by the curvature binormal of discrete elastic rods, twist by the angle left after parallel transport. Four stiffnesses per joint. Curvature is capped near a fold. `add_rod` starts at 1e5 N/m for stretch and shear and 0 for bend and twist.
- **Particle to body** [rigid_vbd_kernels.py:1674-1725](https://github.com/newton-physics/newton/blob/59871638a8bf8c8a13b8cd3fe25c4a8b1d5809ca/newton/_src/solvers/vbd/rigid_vbd_kernels.py#L1674-L1725) **[code]**: a point of the body and a particle, 3 rows, compliant ALM with ρ = support; stiffness finite [N/m] with damping, or infinite. λ updated after both the bodies and the particles are solved; bodies are solved before particles in each iteration. Works for cloth and soft bodies because they are made of particles. Only VBD has it. Docs: "Separated initial anchors can cause large correction impulses." [index.rst](https://github.com/newton-physics/newton/blob/59871638a8bf8c8a13b8cd3fe25c4a8b1d5809ca/docs/solvers/index.rst) **[docs]**

## 1.9 Their tuning advice

[simulation_tuning_vbd.rst:440-446](https://github.com/newton-physics/newton/blob/59871638a8bf8c8a13b8cd3fe25c4a8b1d5809ca/docs/concepts/simulation_tuning_vbd.rst#L440-L446) **[docs]**

- 1/600 s with 10 iterations. A smaller step helps stiffness more than more iterations. Not below about 1/3000 s: float32.
- News moves about one ring of bodies per iteration.
- Stiffness above about 1e6 is hard to converge; a very large joint stiffness slows everything.
- Float32 again: a free chain drifts because a tiny Δx is added to a large absolute position; the fix (solving in displacements) brought the drift from 0.06 m to under 0.1 mm ([#4720](https://github.com/newton-physics/newton/issues/4720)). **[issue]**

## 1.10 Newton's other solvers

- **XPBD** [kernels.py:951-1578](https://github.com/newton-physics/newton/blob/59871638a8bf8c8a13b8cd3fe25c4a8b1d5809ca/newton/_src/solvers/xpbd/kernels.py#L951-L1578) **[code]**: Jacobi with atomic sums and relaxation 0.7 linear / 0.4 angular. All types but ROD, DISTANCE included. Hinge by swing–twist. The angular rows of a joint are solved together as a 3x3, because "solved one at a time, their corrections mostly turn a slender link about its long axis, and the joint sags or drifts under load".
- **SemiImplicit** [kernels_body.py:425-460](https://github.com/newton-physics/newton/blob/59871638a8bf8c8a13b8cd3fe25c4a8b1d5809ca/newton/_src/solvers/semi_implicit/kernels_body.py#L425-L460) **[code]**: explicit springs, 1e4 N/m; hinge error `axis_p × axis_c`.
- **Featherstone**: reduced coordinates, no loops, DISTANCE treated as FREE. **MuJoCo**: each D6 axis becomes a hinge or slide joint, FIXED becomes a nested body, no DISTANCE, no ROD. **Steel**: reduced coordinates and PGS. **Kamino**: maximal coordinates, hard joints. [index.rst](https://github.com/newton-physics/newton/blob/59871638a8bf8c8a13b8cd3fe25c4a8b1d5809ca/docs/solvers/index.rst) **[docs]**

---

# 2. PhysX 5

## 2.1 Types, and how they are built

FIXED, REVOLUTE, SPHERICAL, PRISMATIC, DISTANCE, D6, GEAR, RACK_AND_PINION. [PxJoint.h:50-62](https://github.com/NVIDIA-Omniverse/PhysX/blob/f87feb8a733d81fe168e427656bdcc11be104187/physx/include/extensions/PxJoint.h#L50-L62) **[code]**

By type outside, one generic with masks inside. Each joint is a small function that writes scalar rows (`Px1DConstraint`, at most 20: [DyConstraintPrep.h:32](https://github.com/NVIDIA-Omniverse/PhysX/blob/f87feb8a733d81fe168e427656bdcc11be104187/physx/source/lowleveldynamics/src/DyConstraintPrep.h#L32)): two linear and two angular directions, an error, a target velocity, minimum and maximum impulse, a spring (stiffness, damping) or a bounce. Locked axes are two bit masks given to one helper, `prepareLockedAxes(qA, qB, cB2cAp, lin, ang)` [ExtConstraintHelper.h:222-275](https://github.com/NVIDIA-Omniverse/PhysX/blob/f87feb8a733d81fe168e427656bdcc11be104187/physx/source/physxextensions/src/ExtConstraintHelper.h#L222-L275) **[code]**:

| Joint | linear mask | angular mask |
| --- | --- | --- |
| Fixed [ExtFixedJoint.cpp:33](https://github.com/NVIDIA-Omniverse/PhysX/blob/f87feb8a733d81fe168e427656bdcc11be104187/physx/source/physxextensions/src/ExtFixedJoint.cpp#L33) | 7 | 7 |
| Revolute [ExtRevoluteJoint.cpp:172](https://github.com/NVIDIA-Omniverse/PhysX/blob/f87feb8a733d81fe168e427656bdcc11be104187/physx/source/physxextensions/src/ExtRevoluteJoint.cpp#L172) | 7 | 6 (axis = X) |
| Prismatic [ExtPrismaticJoint.cpp:88](https://github.com/NVIDIA-Omniverse/PhysX/blob/f87feb8a733d81fe168e427656bdcc11be104187/physx/source/physxextensions/src/ExtPrismaticJoint.cpp#L88) | 6 | 7 |
| Spherical [ExtSphericalJoint.cpp:103](https://github.com/NVIDIA-Omniverse/PhysX/blob/f87feb8a733d81fe168e427656bdcc11be104187/physx/source/physxextensions/src/ExtSphericalJoint.cpp#L103) | 7 | 0 |

**Angular error**: not a rotation vector but the imaginary part of `qA* qB`, that is sin(θ/2)·axis, with rows `½ L(qA*) R(qB)`; an epsilon is added on the diagonal at exactly 180°. [ExtConstraintHelper.h:57-81](https://github.com/NVIDIA-Omniverse/PhysX/blob/f87feb8a733d81fe168e427656bdcc11be104187/physx/source/physxextensions/src/ExtConstraintHelper.h#L57-L81) **[code]** No arccos, no small-angle branch.

## 2.2 D6 and settings

Six axes X, Y, Z, TWIST (x), SWING1 (y), SWING2 (z), each LOCKED, LIMITED or FREE; all locked by default. Limits: one distance for all limited linear axes, or a pair per linear axis; a pair for twist; a cone (ellipse) or a pyramid for swing. Drives per axis or SLERP: stiffness, damping, `forceLimit`, force or acceleration. [ExtD6Joint.cpp:940-1200](https://github.com/NVIDIA-Omniverse/PhysX/blob/f87feb8a733d81fe168e427656bdcc11be104187/physx/source/physxextensions/src/ExtD6Joint.cpp#L940-L1200) **[code]**

- Limits: hard (restitution, bounce threshold; rows made also *before* the limit, with the distance left as error) or soft (stiffness, damping; row only past the limit). [ExtConstraintHelper.h:180-206](https://github.com/NVIDIA-Omniverse/PhysX/blob/f87feb8a733d81fe168e427656bdcc11be104187/physx/source/physxextensions/src/ExtConstraintHelper.h#L180-L206), [ExtConstraintHelper.h:293-330](https://github.com/NVIDIA-Omniverse/PhysX/blob/f87feb8a733d81fe168e427656bdcc11be104187/physx/source/physxextensions/src/ExtConstraintHelper.h#L293-L330) **[code]**
- Distance joint: min, max, tolerance, spring. [PxDistanceJoint.h:37-176](https://github.com/NVIDIA-Omniverse/PhysX/blob/f87feb8a733d81fe168e427656bdcc11be104187/physx/include/extensions/PxDistanceJoint.h#L37-L176) **[code]**
- Gear and rack couple two *other* joints by a ratio.
- Joined bodies do not collide unless `eCOLLISION_ENABLED`. [PxConstraint.h:28-45](https://github.com/NVIDIA-Omniverse/PhysX/blob/f87feb8a733d81fe168e427656bdcc11be104187/physx/include/PxConstraint.h#L28-L45) **[code]** The old projection flags are gone from the constraint flags **[code]**.
- **Break**: `setBreakForce(force N, torque N·m)`. Checked after the solve, "there is no excess force or torque that could result in a post-breakage acceleration". A broken joint stays but does nothing, and calls back. [PxJoint.h:158](https://github.com/NVIDIA-Omniverse/PhysX/blob/f87feb8a733d81fe168e427656bdcc11be104187/physx/include/extensions/PxJoint.h#L158), [Joints](https://nvidia-omniverse.github.io/PhysX/physx/5.6.1/docs/Joints.html) **[docs]**
- Mass scale per joint, not physical, breaks momentum: [PxJoint.h:205-230](https://github.com/NVIDIA-Omniverse/PhysX/blob/f87feb8a733d81fe168e427656bdcc11be104187/physx/include/extensions/PxJoint.h#L205-L230) **[code]**

## 2.3 On the GPU

- Only **D6** is made and solved on the GPU; for the others the rows are written by the CPU every step and solved on the GPU. [ExtD6Joint.cpp:1204](https://github.com/NVIDIA-Omniverse/PhysX/blob/f87feb8a733d81fe168e427656bdcc11be104187/physx/source/physxextensions/src/ExtD6Joint.cpp#L1204) **[code]**, [GPURigidBodies](https://nvidia-omniverse.github.io/PhysX/physx/5.6.1/docs/GPURigidBodies.html) **[docs]**
- Rows (edges), not bodies, are coloured, incrementally, on the CPU. 8 colours by default, 32 at most; what does not fit is folded back into the 8 and made safe by **mass splitting** (a body in n rows of a colour counts as n bodies of 1/n mass, then averaged). [PxSceneDesc.h:937-950](https://github.com/NVIDIA-Omniverse/PhysX/blob/f87feb8a733d81fe168e427656bdcc11be104187/physx/include/PxSceneDesc.h#L937-L950), [PxgConstraintPartition.cpp:2649-2676](https://github.com/NVIDIA-Omniverse/PhysX/blob/f87feb8a733d81fe168e427656bdcc11be104187/physx/source/gpusolver/src/PxgConstraintPartition.cpp#L2649-L2676), [solverBlock.cuh:85-86](https://github.com/NVIDIA-Omniverse/PhysX/blob/f87feb8a733d81fe168e427656bdcc11be104187/physx/source/gpusolver/src/CUDA/solverBlock.cuh#L85-L86) **[code]**

## 2.4 Articulations

[Articulations](https://nvidia-omniverse.github.io/PhysX/physx/5.6.1/docs/Articulations.html) **[docs]**: reduced coordinates, "zero joint error by design", large mass ratios. Types fixed, prismatic, revolute, revolute unwrapped, spherical. Trees only (loops closed by an ordinary joint), cannot break, cannot change shape in a scene, links not kinematic. For robots and ragdolls; for loose or breakable things ordinary joints. Mimic joint `qA + G qB + offset = 0`, with natural frequency and damping ratio. [PxArticulationMimicJoint.h:26-110](https://github.com/NVIDIA-Omniverse/PhysX/blob/f87feb8a733d81fe168e427656bdcc11be104187/physx/include/PxArticulationMimicJoint.h#L26-L110) **[code]**
The same page has a lesson for us too: when drive, limit and contact are all hard, "adding more iterations will make no qualitative difference", the last one solved wins. The cure is that something yields.

## 2.5 Deformables to rigid bodies

`PxDeformableAttachment` [PxDeformableAttachment.h:17-160](https://github.com/NVIDIA-Omniverse/PhysX/blob/f87feb8a733d81fe168e427656bdcc11be104187/physx/include/PxDeformableAttachment.h#L17-L160) **[code]**: a list of point pairs. On the deformable: a vertex, a triangle with barycentric coordinates or a tetrahedron with barycentric coordinates; on the other side: a point in the rigid body, in the world, or in another deformable. The set of points is fixed, only the pose of the frame can change. For rigid to rigid "use joints instead". No stiffness and no breaking force in the public type.
In the solver [deformableAndParticleUtils.cuh:1361-1440](https://github.com/NVIDIA-Omniverse/PhysX/blob/f87feb8a733d81fe168e427656bdcc11be104187/physx/source/gpusimulationcontroller/src/CUDA/deformableAndParticleUtils.cuh#L1361-L1440), [deformableUtils.cuh:220-345](https://github.com/NVIDIA-Omniverse/PhysX/blob/f87feb8a733d81fe168e427656bdcc11be104187/physx/source/gpusimulationcontroller/src/CUDA/deformableUtils.cuh#L220-L345) **[code]**: three scalar rows along X, Y, Z, solved in parallel for all attachments, with mass splitting: the rigid side is multiplied by the number of attachments active on that body.

## 2.6 Advice

[Joints](https://nvidia-omniverse.github.io/PhysX/physx/5.6.1/docs/Joints.html), [BestPractices](https://nvidia-omniverse.github.io/PhysX/physx/5.6.1/docs/BestPractices.html) **[docs]**: a light body between two heavy ones is bad, avoid ratios over 10; acceleration drives are easier to tune; very small or very flat cones jitter; if one angle is free let it be the twist; for ropes: more iterations, or N small steps of one iteration, or a larger inertia, or duplicated constraints.

---

# 3. MuJoCo

## 3.1 Joints add freedom instead of removing it

[overview.rst:496-500](https://github.com/google-deepmind/mujoco/blob/77a9c14b653bdd50c4d74b977ca5492b74eea9a7/doc/overview.rst#L496-L500) **[docs]** A body without a joint is welded to its parent; a joint adds degrees of freedom. Types: **free** (6), **ball** (3), **slide** (1), **hinge** (1). [XMLreference.rst:3067-3092](https://github.com/google-deepmind/mujoco/blob/77a9c14b653bdd50c4d74b977ca5492b74eea9a7/doc/XMLreference.rst#L3067-L3092) More joints in one body make universal, cylindrical and so on. The joint error is zero by construction.

Settings [XMLreference.rst:3043-3290](https://github.com/google-deepmind/mujoco/blob/77a9c14b653bdd50c4d74b977ca5492b74eea9a7/doc/XMLreference.rst#L3043-L3290) **[docs]**: `range` (on a ball: the total angle, no cone), `stiffness` and `damping` (also polynomials), `springref`, `springyield` (the spring takes a permanent set), `armature` ("significantly improves simulation stability, even for small values"), `frictionloss` (dry friction, a constant bound not tied to load), `actuatorfrcrange`, `margin`. Motors are separate objects, actuators, that act on joints or tendons.

## 3.2 Joints as constraints: equality

[index.rst:883-960](https://github.com/google-deepmind/mujoco/blob/77a9c14b653bdd50c4d74b977ca5492b74eea9a7/doc/computation/index.rst#L883-L960), [XMLreference.rst:5709-6030](https://github.com/google-deepmind/mujoco/blob/77a9c14b653bdd50c4d74b977ca5492b74eea9a7/doc/XMLreference.rst#L5709-L6030) **[docs]**: `connect` (3 rows, a ball), `weld` (6 rows), `joint` (one joint a polynomial of degree 4 of another), `tendon` (the same for lengths), `flex` (edge lengths of a deformable), `flexstrain`. All soft, all can be turned on and off while running (`eq_active`).

- The docs are blunt: representing all joints this way "is not recommended … effectively turning MuJoCo into a gaming engine"; the reason to do it is loops or softness.
- A hinge is **two connects** on the axis: no angular error at all.
- `weld` uses sin(θ/2)·axis: no jump, but "when the angle approaches 180 deg the constraint becomes weak". In the GPU code: [constraint.py:1909-1918](https://github.com/google-deepmind/mujoco_warp/blob/f2d09aeae2b6350805e04937d64735ff13b1d26c/mujoco_warp/_src/constraint.py#L1909-L1918) **[code]**
- `torquescale` [m] says how rotation is weighed against translation: "the diameter of this glue patch".

Softness is not N/m by default but a time constant and a damping ratio, `solref = (0.02 s, 1)`, with a time constant of at least 2 steps. [modeling.rst:310-395](https://github.com/google-deepmind/mujoco/blob/77a9c14b653bdd50c4d74b977ca5492b74eea9a7/doc/modeling.rst#L310-L395) **[docs]** That makes one number work for every mass.
Narrow limits: do not use two close limits to fake a lock, use an equality. [index.rst:1011-1016](https://github.com/google-deepmind/mujoco/blob/77a9c14b653bdd50c4d74b977ca5492b74eea9a7/doc/computation/index.rst#L1011-L1016) **[docs]**
Parent and child do not collide, except when the parent is the world. [index.rst:1974-1983](https://github.com/google-deepmind/mujoco/blob/77a9c14b653bdd50c4d74b977ca5492b74eea9a7/doc/computation/index.rst#L1974-L1983) **[docs]**
No breaking force: I found none in the XML reference; a user turns `eq_active` off. **[docs, by search]**

## 3.3 On the GPU

MuJoCo Warp has all types of joint and equality; only the PGS solver and a post pass are missing. [mjx.rst:455-530](https://github.com/google-deepmind/mujoco/blob/77a9c14b653bdd50c4d74b977ca5492b74eea9a7/doc/mjx.rst#L455-L530) **[docs]** It solves all rows of a world (or of an island) together by Newton or CG with a line search, no colouring. [types.py:692-705](https://github.com/google-deepmind/mujoco_warp/blob/f2d09aeae2b6350805e04937d64735ff13b1d26c/mujoco_warp/_src/types.py#L692-L705) **[code]** It is made for thousands of small worlds, not one large one **[guess from its docs]**. Deformables: a flex vertex *is* a body with slide joints, so it is held to a body by being its child, or by a connect. [XMLreference.rst:5100-5106](https://github.com/google-deepmind/mujoco/blob/77a9c14b653bdd50c4d74b977ca5492b74eea9a7/doc/XMLreference.rst#L5100-L5106) **[docs]**

---

# 4. Bullet

- **Types** [btTypedConstraint.h:34-47](https://github.com/bulletphysics/bullet3/blob/d3afe76132fc76b0f9b2359cbaef47a3766e7fbb/src/BulletDynamics/ConstraintSolver/btTypedConstraint.h#L34-L47) **[code]**: point to point, hinge, cone-twist, 6 dof, slider, 6 dof with springs (two versions), gear, fixed; built from these: hinge2, universal, hinge with accumulated angle.
- **6dofSpring2** [btGeneric6DofSpring2Constraint.h:17-30](https://github.com/bulletphysics/bullet3/blob/d3afe76132fc76b0f9b2359cbaef47a3766e7fbb/src/BulletDynamics/ConstraintSolver/btGeneric6DofSpring2Constraint.h#L17-L30) **[code]**: "much more accurate and stable" than the first, about half the speed. One convention for all axes: `lower > upper` free, `lower = upper` locked, `lower < upper` limited. Per axis: bounce, ERP/CFM of the stop, motor (velocity, max force), servo (position target), spring (stiffness, damping, rest point). Angles are Euler angles in an order you choose, the middle one within ±90°.
- One axis can make up to **4 rows**: two for the limit, one motor, one spring. [btGeneric6DofSpring2Constraint.cpp:670-903](https://github.com/bulletphysics/bullet3/blob/d3afe76132fc76b0f9b2359cbaef47a3766e7fbb/src/BulletDynamics/ConstraintSolver/btGeneric6DofSpring2Constraint.cpp#L670-L903) Angular rows go first "for stability". [btGeneric6DofSpring2Constraint.cpp:485](https://github.com/bulletphysics/bullet3/blob/d3afe76132fc76b0f9b2359cbaef47a3766e7fbb/src/BulletDynamics/ConstraintSolver/btGeneric6DofSpring2Constraint.cpp#L485)
- The spring is a motor whose max force is the spring's force. Optional caps keep it from being sampled too slowly: stiffness to m/(16 dt²), damping to m/dt. [btGeneric6DofSpring2Constraint.cpp:845-895](https://github.com/bulletphysics/bullet3/blob/d3afe76132fc76b0f9b2359cbaef47a3766e7fbb/src/BulletDynamics/ConstraintSolver/btGeneric6DofSpring2Constraint.cpp#L845-L895) **[code]**
- **Hinge error**: `u = axisA × axisB`, projected on two directions perpendicular to the axis; the free angle never enters. [btHingeConstraint.cpp:495-515](https://github.com/bulletphysics/bullet3/blob/d3afe76132fc76b0f9b2359cbaef47a3766e7fbb/src/BulletDynamics/ConstraintSolver/btHingeConstraint.cpp#L495-L515) **[code]**
- **Break**: an *impulse* threshold per constraint, compared with each row, and the row is also clamped at it; then the constraint is disabled. [btSequentialImpulseConstraintSolver.cpp:1233-1240](https://github.com/bulletphysics/bullet3/blob/d3afe76132fc76b0f9b2359cbaef47a3766e7fbb/src/BulletDynamics/ConstraintSolver/btSequentialImpulseConstraintSolver.cpp#L1233-L1240), [btSequentialImpulseConstraintSolver.cpp:1801](https://github.com/bulletphysics/bullet3/blob/d3afe76132fc76b0f9b2359cbaef47a3766e7fbb/src/BulletDynamics/ConstraintSolver/btSequentialImpulseConstraintSolver.cpp#L1801) **[code]**
- Iterations per constraint can be raised. [btTypedConstraint.h:150-160](https://github.com/bulletphysics/bullet3/blob/d3afe76132fc76b0f9b2359cbaef47a3766e7fbb/src/BulletDynamics/ConstraintSolver/btTypedConstraint.h#L150-L160) Joined bodies **do** collide unless you ask otherwise. [btDiscreteDynamicsWorld.cpp:631-642](https://github.com/bulletphysics/bullet3/blob/d3afe76132fc76b0f9b2359cbaef47a3766e7fbb/src/BulletDynamics/Dynamics/btDiscreteDynamicsWorld.cpp#L631-L642) **[code]**
- **Soft to rigid**: `appendAnchor(node, body, localPivot, disableCollision, influence)`: one node to one point, through the full 3x3 impulse matrix, `influence` 0–1 scales it. [btSoftBody.cpp:504-528](https://github.com/bulletphysics/bullet3/blob/d3afe76132fc76b0f9b2359cbaef47a3766e7fbb/src/BulletSoftBody/btSoftBody.cpp#L504-L528), [btSoftBody.cpp:3873-3892](https://github.com/bulletphysics/bullet3/blob/d3afe76132fc76b0f9b2359cbaef47a3766e7fbb/src/BulletSoftBody/btSoftBody.cpp#L3873-L3892) **[code]**
- **On the GPU** (old OpenCL code): only ball and fixed, other types commented out; batches made once, on the CPU by default. [b3GpuGenericConstraint.h:26-39](https://github.com/bulletphysics/bullet3/blob/d3afe76132fc76b0f9b2359cbaef47a3766e7fbb/src/Bullet3OpenCL/RigidBody/b3GpuGenericConstraint.h#L26-L39), [b3GpuPgsConstraintSolver.cpp:627-646](https://github.com/bulletphysics/bullet3/blob/d3afe76132fc76b0f9b2359cbaef47a3766e7fbb/src/Bullet3OpenCL/RigidBody/b3GpuPgsConstraintSolver.cpp#L627-L646) **[code]**

---

# 5. What the game engines offer

## 5.1 Unity

[Joints](https://docs.unity3d.com/Manual/Joints.html), [Hinge](https://docs.unity3d.com/Manual/class-HingeJoint.html), [Spring](https://docs.unity3d.com/Manual/class-SpringJoint.html), [Character](https://docs.unity3d.com/Manual/class-CharacterJoint.html), [Configurable](https://docs.unity3d.com/Manual/class-ConfigurableJoint.html), [Fixed](https://docs.unity3d.com/Manual/class-FixedJoint.html) **[docs]**

- **Five components**: Fixed, Hinge (spring *or* motor, not both; limits; extended ±360°), Spring (min and max distance, with a dead zone between), Character (ball with twist pair and two swings, degrees), Configurable (everything of D6).
- On all: Break Force, Break Torque, Enable Collision (off), Mass Scale of each side, Enable Preprocessing. A broken joint is deleted.
- **The anchor is given once**: the one on the other body is computed from the starting pose ("Auto Configure Connected Anchor", on by default). No other body = the world.
- [Stability page](https://docs.unity3d.com/Manual/RagdollStability.html): no swing limits under 5–15°, lock the axis instead; masses within 2x fine, 10x jitters; 10–20 iterations; projection when a ragdoll is pulled apart.
- [Articulation Body](https://docs.unity3d.com/Manual/physics-articulations.html): fixed, prismatic, revolute, spherical; "non-gaming", trees, depth at most 64.

**Unity Physics (DOTS)** [joints](https://docs.unity3d.com/Packages/com.unity.physics@1.4/manual/custom-joints.html), [motors](https://docs.unity3d.com/Packages/com.unity.physics@1.4/manual/custom-motors.html), [Constraint](https://docs.unity3d.com/Packages/com.unity.physics@1.4/api/Unity.Physics.Constraint.html) **[docs]**: ball and socket, fixed, hinge, limited hinge, prismatic, limited distance, ragdoll (made of **two** joints), limited dof, and four motors (rotation, angular velocity, position, linear velocity). Inside, a joint is a short list of `Constraint {type linear or angular, which axes, min, max, spring frequency, damping ratio, max impulse, target}`, with 1, 2 or 3 axes: the nearest to "a function with an error, a mask, a stiffness and a force limit". The slerp drive is not supported. `MaxImpulse` only raises an event; breaking is up to the user.
Their "hard" default is a spring of 74341 Hz with damping ratio 2530: the docs say they are chosen to give tau = 0.6 and damping = 0.99 at 60 Hz with 4 iterations.

## 5.2 Unreal (Chaos)

[Constraint reference](https://dev.epicgames.com/documentation/en-us/unreal-engine/physics-constraint-reference-in-unreal-engine), [ConstraintProfileProperties](https://dev.epicgames.com/documentation/en-us/unreal-engine/python-api/class/ConstraintProfileProperties), [ConstraintDrive](https://dev.epicgames.com/documentation/en-us/unreal-engine/python-api/class/ConstraintDrive), [AngularDriveConstraint](https://dev.epicgames.com/documentation/en-us/unreal-engine/python-api/class/AngularDriveConstraint), [FPBDJointSolverSettings](https://dev.epicgames.com/documentation/en-us/unreal-engine/API/Runtime/Chaos/FPBDJointSolverSettings) **[docs]**

- **One joint for everything**: X, Y, Z, Swing1, Swing2, Twist, each Free, Limited or Locked. One size for the linear limit (a line, a disc or a sphere by how many axes are limited); swing is a cone; twist is symmetric.
- Limits hard (restitution) or soft (stiffness, damping), `contact_distance`. Drives: position and velocity, stiffness, damping, max force, in force (kg·cm/s²) or acceleration; targets of angular speed in **revolutions per second**; SLERP does not work if an angle is locked.
- Breakable by force and by torque; **plasticity** (the rest pose moves past a threshold).
- Against softness of chains: *projection* (after the solve, child moved onto the parent; "only works well if the chain is not interacting with other objects"), *shock propagation* (parent heavier in the last iteration; "prone to introducing energy down the chain"), *parent dominates* (child does not push back), **mass conditioning** ("a non-physical scale to the mass and inertia of the two bodies that only affects this joint … when the parent body is heavier than the child"; "can lead to unrealistic behaviour, especially when collisions are involved").
- The solver has a linear and a nonlinear joint solver ("linear is faster and less accurate"), a stiffness that "increases over iterations", a minimum parent mass ratio and a maximum inertia ratio, and an option to solve position after rotation: "less separation at the joints when limits are being forced".

## 5.3 Godot 4

- Pin, Hinge, Slider, ConeTwist, Generic6DOF; `exclude_nodes_from_collision` true by default; one body missing = the world. [Joint3D.xml](https://github.com/godotengine/godot/blob/b729a56c899680fdc5093270d727c5c8f31479a9/doc/classes/Joint3D.xml) **[docs]** No fixed joint and no break setting in the classes **[docs]**; a hinge with equal limits and no spring becomes Jolt's fixed joint [jolt_hinge_joint_3d.h:64](https://github.com/godotengine/godot/blob/b729a56c899680fdc5093270d727c5c8f31479a9/modules/jolt_physics/joints/jolt_hinge_joint_3d.h#L64) **[code]**.
- **With Jolt** (the default for new projects) many settings are ignored with a warning: Pin `bias, damping, impulse_clamp`; Hinge `bias, softness, relaxation`; Slider all `angular_*` and softness, restitution, damping; ConeTwist `bias, relaxation, softness`; 6DOF limit `softness, restitution, damping, erp`. [using_jolt_physics.rst:31-47](https://github.com/godotengine/godot-docs/blob/c8f2332886da21343019345a29ba1c574d434576/tutorials/physics/using_jolt_physics.rst#L31-L47) **[docs]** These are the words of the old solver put into the API; they did not survive a change of solver.
- `solver_priority`: more iterations in Godot Physics, only an *order* in Jolt: "Later joints have the final say". [Joint3D.xml](https://github.com/godotengine/godot/blob/b729a56c899680fdc5093270d727c5c8f31479a9/doc/classes/Joint3D.xml) **[docs]**
- Ragdolls: pin joints make bones "crumple"; use hinge for elbows and knees, cone for the rest, swing 20–90°, twist 20–45°. [ragdoll_system.rst:115-140](https://github.com/godotengine/godot-docs/blob/c8f2332886da21343019345a29ba1c574d434576/tutorials/physics/ragdoll_system.rst#L115-L140) **[docs]**

## 5.4 Havok

From the [public typings of the web version](https://unpkg.com/@babylonjs/havok/HavokPhysics.d.ts) and [Babylon's page](https://doc.babylonjs.com/features/featuresDeepDive/physics/constraints) **[docs]**. The web API has one constraint only: two frames and **7 axes**, the six plus `LINEAR_DISTANCE`. Each axis: FREE, LIMITED or LOCKED, min and max [m, rad], stiffness and damping (makes the limit soft), friction, a motor (NONE, VELOCITY, POSITION, SPRING_FORCE, SPRING_ACCELERATION) with target and max force. Collisions between the two bodies are off by default; the applied impulses can be read. Babylon builds lock, ball and socket, distance, hinge, prismatic, slider (prismatic that may also turn) and 6 dof on it. No breaking in the typings.

---

# 6. Joint types × engines

● a type of its own · ◐ made from the generic one or from another · – no

| | Newton (VBD) | PhysX | MuJoCo | Bullet | Unity | Unity DOTS | Unreal | Godot | Havok web |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Fixed | ● | ● | ● weld | ● | ● | ● | ◐ | ◐ equal limits | ◐ |
| Ball | ● | ● | ● connect | ● | ◐ | ● | ◐ | ● pin | ◐ |
| Hinge | ● | ● | ● / two connects | ● | ● | ● | ◐ | ● | ◐ |
| Slider | ● | ● | ● | ● (also turns) | ◐ | ● | ◐ | ● | ◐ |
| Distance / spring | – (XPBD yes) | ● | ◐ tendon | ◐ | ● | ● | ◐ | ◐ | ● an axis |
| Cone + twist | – (limits per axis) | ◐ D6 | – (one angle) | ● | ● | ● two joints | ◐ | ● | ◐ |
| Generic 6 dof | ● D6 | ● D6 | ◐ | ● | ● | ◐ | **the only one** | ● | **the only one** |
| Gear / mimic | ● mimic | ● | ● polynomial | ● | – | – | – | – | – |
| Rod | ● | – | ◐ 1D flex | – | – | – | – | – | – |
| Soft body to rigid | ● particle | ● vertex, triangle, tet | ◐ | ● node | – (not read) | – | – (not read) | ◐ vertex pinned to a node | – |

| | Newton (VBD) | PhysX | MuJoCo | Bullet | Unity | Unreal | Godot + Jolt | Havok web |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Soft limits | N/m, always soft | hard or N/m | time constant | ERP/CFM | hard or spring | hard or spring | mostly ignored | stiffness |
| Max force of a drive | **no** | yes | yes | yes | yes | yes | yes | yes |
| Breaks | no | N, N·m | no | impulse | N, N·m | force, torque | no | no |
| Joined bodies collide by default | no | no | no | **yes** | no | set per joint | no | no |
| Parallel solve | bodies coloured | rows coloured + mass splitting | one global system | grid batches (CPU) | (PhysX) | constraint graph | (Jolt) | not public |

Angular error: Newton VBD rotation vector · Newton XPBD swing–twist · PhysX and MuJoCo weld sin(θ/2)·axis · Bullet hinge and Newton SemiImplicit axis × axis · Bullet 6 dof and Newton D6 with 2–3 axes Euler angles.

---

# 7. What surprised me

1. Newton, the most worked-on open AVBD solver I know of, turned the growing penalty off (β = 0 by default) and later dropped the whole classic form.
2. Newton's AVBD joints have no force limit on motors, no break force and no distance joint. For a game engine these are the first things a user asks for; the classic form of AVBD has a natural place for the first two (clamp λ).
3. No geometric stiffness in Newton's joints, and it works without.
4. Every engine that offers a hinge treats the hinge's error differently, and the one closest to us has the choice that is weakest for wheels (1.4).
5. PhysX puts only D6 on the GPU: one generic function with masks, not a function per type.
6. MuJoCo says openly that joints as constraints are the wrong way, and recommends two ball joints for a hinge that closes a loop.
7. Half of Godot's joint settings died with a change of solver. Settings in physical units, or as frequency and damping ratio, would have survived.
8. Unity makes a ragdoll joint out of two joints.

# 8. Not verified

- Nothing was run: what I say about stability is what comments, docs and issues say. The 180° flip is my own calculation on the formula, not seen in Newton.
- Unreal's source is not public without an account: how Chaos computes errors and limits, and the exact rule of mass conditioning, are not verified. The presets of its editor (I remember fixed, hinge, prismatic, ball and socket **[guess]**) are not in the pages I could open.
- Havok: `havok.com` refused the connection; only the web typings and Babylon's docs were read, so its full list of constraints is not here.
- Unity's PhysX version and whether Unity's joints use the GPU: not found in the pages read. Unity cloth and Unreal cloth attachments: not read.
- PhysX: how GPU D6 behaves with projection; deformable surface page of the docs (404), read from headers and code instead.
- Newton issues are quoted as they were on 30 December 2026.
