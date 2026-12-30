# Joints between bodies: papers and talks, from the classics to December 2026

*Reading notes behind [Joint](./joint.md) · December 30, 2026 · collected by an agent of Claude's. The formulas and defaults the page rests on were read again in the code; the rest was not.*

Notes for the design of joints in a WebGPU engine whose rigid bodies are solved by AVBD (one 6×6 system per body, bodies of one colour in parallel, 3 substeps × 3 iterations). Collected 30 December 2026.

**Marks.** Every claim is one of:

- **[read]**: I opened the source and read it there. The line "Read:" under each title says how much of it.
- **[calc]**: my own derivation, checked by a script, or my own toy test. Not in any paper.
- **[guess]**: my inference. Nobody I read says it.

A mark at the head of a list covers the whole list. "p." is the page of the PDF, not of the journal.

Contents: 1 answers · 2 my own checks · 3 papers on AVBD/VBD · 4 the second-derivative term · 5 position-based · 6 direct and reduced · 7 why solvers slow down · 8 long-range and parallel tricks · 9 joints between materials · 10 limits · 11 talks · 12 surveys · 13 patents · 14 not opened

---

# 1. Answers to the four questions

## 1.1 Which formulations exist, and what each costs on a GPU

| Formulation | What it solves | Good at | Bad at | On a GPU |
| --- | --- | --- | --- | --- |
| **Reduced coordinates** (Featherstone's ABA) | only the free angles; the joint cannot open | trees; no drift; O(n) [read: Bender 2014 §5, REDMAX intro] | loops need cutting and extra forces; springs and contacts between arbitrary bodies break the tree [read: same] | passes follow the depth of the tree: good for thousands of small robots, bad for one long chain [guess; Yang 2016 has the numbers in 6.6] |
| **Acceleration level** (KKT, Baraff 1996) | multipliers that keep C̈ = 0 | exact forces, O(n) on trees [read] | drifts, needs Baumgarte; Catto: abandoned in games because forces can become infinite [read: GDC 2014] | same problem as the direct solves |
| **Velocity level** (PGS, sequential impulses, TGS) | one impulse per row, in turns | cheap, limits and contacts are a clamp | iterations grow with the mass ratio, 3 × ratio + 2 [read: Catto 2014 p.30] | colour the *constraints*; mass splitting or averaging where colours run out |
| **Position level** (XPBD) | one position correction per joint | simple; with substeps, stiff | same family as PGS: mass ratios. Rows solved one by one are much worse than as a block [read: Tobin 2026] | colour the constraints |
| **Penalty, primal** (VBD) | each body minimises its energy, joints are stiff springs | mass ratios; colour the *bodies*, fewer colours; one 6×6 a body | error ∝ 1/k, and slow when a stiff joint sits next to a soft one [read: Macklin 2020] | what the engine has now |
| **Augmented Lagrangian** (AVBD) | penalty plus a stored multiplier λ | the joint closes with a finite k; ratio 50,000:1 on 50 links [read] | information moves about a ring per iteration | plus one parallel pass over the joints per iteration; 3 to 6 λ and k stored per joint |
| **Compliant ALM** (Newton since 1.6) | same, with k fixed by the masses and λ relaxed by the softness of the joint | no ramp to tune | needs a good k | same cost as AVBD |
| **Direct dual solve** (Baraff, Deul, M-ABD) | all the joints of a chain or tree at once | exact in one iteration, whatever the length | loops need a Schur complement; contacts stay outside | a chain is a block tridiagonal system: Thomas is serial, cyclic reduction takes 2·log₂N − 1 steps [read: Zhang 2010] |
| **ADMM with a direct factor** (Kamino) | loops, limits, contacts together | heavy robots with loops, 5 ms steps | 100 iterations; Cholesky per world | offline and robot learning, not one frame of a game [guess] |

## 1.2 What makes long chains and big mass ratios fail, and what cures exist

**Three separate causes.**

1. **Information is slow.** A sweep tells a body only about its neighbours. AVBD's authors admit it: "propagation can take multiple frames" (p.12) [read]. Newton's docs: about one ring of neighbours per iteration [read]. With 3 × 3 sweeps a frame, the top of a 50-link chain learns of a new load after several frames [guess, arithmetic].
2. **Bad conditioning.** Dual methods (PGS, XPBD) suffer mass ratios, primal ones (VBD) suffer *stiffness* ratios, in mirror image [read: Macklin 2020].
3. **Sideways instability.** Pull hard on a stiff link and its transverse directions, where the constraint gives no stiffness, vibrate. This is the missing second-derivative term, and no number of iterations cures it [read: Tournier 2015; calc: 2.2].

**Cures, with numbers.**

| Cure | Number | Source |
| --- | --- | --- |
| Augmented Lagrangian with warm start | 50 links, 50,000:1, 5 or 20 iterations at 1/60 s keep the length; XPBD and SI at 50 iterations hit the floor. Without warm start (γ = 0) the chain fails | [read] AVBD Fig. 7 |
| Substeps instead of iterations | 20 particles, 1:100,000: error 322 m with 100 iterations, 3.2 m with 100 substeps | [read] Small Steps p.5 |
| Second-derivative term | chain of ten: time step ×6.5 at 1:1, ×14.3 at 1:10, ×66.7 at 1:100 | [read] Tournier Fig. 5 |
| Long-range distance bounds to the anchor | 1:10,000 with 10 iterations; without them 1000 iterations leave the weight on the floor | [read] Müller 2017 p.8-9 |
| Direct solve of the chain | 50 segments: 1 iteration against about 50,000 Gauss-Seidel sweeps; each costs 3.1× to 5.6× a sweep | [read] Deul 2018 p.9-10 |
| Direct solve in the dual space | 1,076,748 links, 904 ms, one CPU thread | [read] M-ABD p.1, 11 |
| Preconditioner built from the free angles | CG iterations fall from 12.8 to 1.3 as the joints stiffen (block Jacobi: 15.8 to 20) | [read] Yuan 2026 p.5 |
| Different masses | do not hang heavy on light; fatter shapes, since inertia grows faster with size than mass | [read] Catto 2012 |

## 1.3 What is known to work for joints in AVBD/VBD

- **Ball joint**: C = x_A + r_A − x_B − r_B, three rows, J = ±[I, −skew(r)]. In the paper, the authors' code and Newton. [read]
- **Its second derivative** touches only the rotation block of each body, so it fits a per-body solver at no extra cost in structure. With F = λ + kC the force on the row and r the lever, up to the body's sign:
  **G = ½(F rᵀ + r Fᵀ) − (F·r) I**. [calc; same as the symmetrised form of Tournier (22) and Andrews (22)]
- The paper replaces G by a diagonal: the norms of its columns, so the 6×6 stays positive definite (p.5). Exact Newton, alternated, gave "minor vibrations" (p.7). [read]
- **A better replacement seems available**: G has closed-form eigenvectors, so its positive part can be written with no eigen-solver (2.1). It does not depend on the axes, and unlike the column norms adds no false stiffness about the link. [calc]
- **When it matters**: when the force is larger than stiffness × lever, |F| ≳ k|r|. With a ramped k (AVBD) under a heavy load it decides between holding and exploding; with k ≥ 10 to 100 m/h² it changes nothing (2.2). That is probably why Newton can leave it out: it sets k to at least the local mass over h². [calc for the toy; guess for Newton]
- **Angular rows**: use the rotation vector (log map) of the relative rotation, projected on the locked axes. The exact Jacobian needs J_r⁻¹ (Newton, Tobin 2026 (27)) [read]; near zero error it is the identity (2.5% off at 0.05 rad) and the second derivative vanishes, so it can be dropped for *locked* axes [calc]. Rows of the kind "n·u = 0" (dot products) instead have a second derivative of ±½λ even when satisfied [calc].
- The authors' own 3D code drops the second derivative for angular rows and keeps it for the ball. [read]
- **Limits and motors** are described in one line (§3.2, clamp λ⁺ to a range) and *no experiment in the paper measures them*. [read]
- **Newton removed the original scheme** in 1.9.0 (10 December 2026): no ramp, no α by default, no geometric term. [read: changelog; see [the notes on Newton](./joint-gpu-engines-notes.md), §1]
- **A warning**: Macklin 2019 found a diagonal second-derivative term "less so [effective] on rigid-articulated mechanisms, and in the worst case can cause some jitter at joint limits" (p.17), and kept it for particles only. [read]

## 1.4 How angular limits are best expressed

- **Split the relative rotation into swing and twist**; limit each with a one-sided row, λ clamped to one sign. Only the nearer bound of each angle is active. [read: Baerlocher 2001, Müller 2020, Kamino App. A, Newton]
- **Hinge**: angle θ about the common axis by atan2, wrapped, turns counted. Alignment by a₁ × a₂ (Müller (20)) rather than by the first two components of the log map if the hinge spins: those rows change sign as θ passes π, and a stored λ would point the wrong way. [calc for the sign; guess for the consequence]
- **Cone (swing)**: θ = acos(a₁·a₂) about n = a₁ × a₂ / |a₁ × a₂|. The second derivative is ½cot(θ/2)·λ: 11.4 λ at 5°, 0.5 λ at 90°. It matters only for narrow cones. [calc]
- **Twist**: θ = atan2(R₂₁ − R₁₂, R₁₁ + R₂₂) (Tobin 2026) [read]. Its gradient is **(a₁ + a₂)/(1 + a₁·a₂)**: Müller's axis, but not of unit length: 1.04 at 30° of swing, 1.41 at 90°, 11.5 at 170° [calc]. Normalising it, as Müller does, is fine up to about 60°.
- **Elliptical cone**: f = (Sx/rx)² + (Sy/ry)² − 1 on the swing vector. One singularity, at 180° of swing: centre the range away from it. [read: Baerlocher §3]
- **Without trigonometry**: a limit is also a bound on the distance between two points, one on each body (Chen 2022 (18), Müller 2017). [read]
- **Do not let the bound flicker**: Newton raises λ at limits with a smaller step than the one it solves with, because larger ones make the active set alternate. [read: code comments]

---

# 2. My own checks

The scripts are not kept. All of this section is [calc].

## 2.1 The second derivative of a ball joint, in closed form

For E = F·(R s), r = R s, turning by a world rotation vector:

    H = ½ (F rᵀ + r Fᵀ) − (F·r) I          checked by finite differences, max error 3e-7

With a = F·r and b = |F||r|, F̂ and r̂ the unit vectors:

| Eigenvector | Eigenvalue |
| --- | --- |
| p along F̂ + r̂ | ½(b − a), never negative |
| along F̂ − r̂ | −½(a + b), never positive |
| n along F × r | −a |

So the positive part is

    H⁺ = ½(b − a) p pᵀ + max(−a, 0) n nᵀ       checked to 1e-14 against an eigen-solver

When F is opposite to r (a link pulled along its length), H⁺ = |F||r| (I − r̂ r̂ᵀ): stiffness against tilting, none against twisting about the link. Watch the degenerate case: F̂ + r̂ = 0 there, and p must be any unit vector perpendicular to r̂. Using the formula I − r̂ r̂ᵀ near it is the simple way out.

**Compared with the column norms** of Andrews and AVBD:

- Lever along y: diag(10, 0, 10), exact. Lever along (1,1,1), same force: 8.165·I, so 0.82 |F||r| of false stiffness on the twist about the link. The result depends on how the chain lies in the world.
- When the force *pushes* along the lever, it adds |F||r| where the exact positive part is 0.

False stiffness does not move the solution, only slows the way to it: it is in the matrix, not in the force.

## 2.2 Toy chain: when the term matters

My own small AVBD in Python: 10 cubes (0.1 m, 1 kg) hung by ball joints, the last one heavier, red-black sweeps, 3 substeps at 1/60 s, α = .95, γ = .99. Released at an angle and left to swing for 2.5 s. "Gap": largest opening of a joint, after the first third. k in units of m_link/h² (32,400 N/m), or ramped as in the paper from 1000 with β = 1e5.

**3 iterations**

| Last body | k | no term | column norms | exact positive part |
| --- | --- | --- | --- | --- |
| 1:1 | ramp | 7.0 mm | 7.0 | 7.0 |
| 1:1 | 1 / 10 / 100 | 1.6 / 0.7 / 0.8 | same | same |
| 100:1 | ramp | **461** (links spin at 26 rad/s) | 41 | 41 |
| 100:1 | 1 | **652** (290 rad/s) | 21 | 21 |
| 100:1 | 10 / 100 | 3.6 / 1.4 | same | same |
| 1000:1 | ramp | **739** | 148 | 148 |
| 1000:1 | 1 | **548** | 240 | 240 |
| 1000:1 | 10 | **677** | 21 | 21 |
| 1000:1 | 100 | 3.7 | 3.7 | 3.7 |

**10 iterations**

| Last body | k | no term | column norms | exact positive part |
| --- | --- | --- | --- | --- |
| 100:1 | ramp | **902** | 7.4 | 7.4 |
| 100:1 | 1 / 10 / 100 | 5.0 / 1.1 / 0.9 | same | same |
| 1000:1 | ramp | **697** | 38 | 38 |
| 1000:1 | 1 | **647** | 56 | 56 |
| 1000:1 | 10 | **805** | 5.5 | 5.5 |
| 1000:1 | 100 | 1.3 | 1.3 | 1.3 |

What it says:

- More iterations do not cure the missing term (461 → 902 mm).
- The rule that fits: needed when the load is larger than k × lever.
- A k tied to the masses beats the ramp from 1000 at every ratio, *if* it is tied to the load too: k = 1 m_link/h² is not enough at 1000:1, k = 100 is.
- Column norms and the exact part tie here. Nothing in this test twists about the link, where they differ.

Limits of the test: one scene, one length, one starting angle, a tuning of β that is mine, double precision, no contacts. It is not the engine. **Large k in single precision is not tested**, and it is the obvious risk.

I also tried to measure whether the chain swings at the right speed. **That test failed as a test**: two finer references disagreed with each other by 785 mm at 1:1 (the motion is chaotic) and 108 mm at 100:1. No conclusion on accuracy of motion should be taken from it. One thing it does show, on the gaps: with α = 0 and γ = .999 at 3 iterations and 100:1, gaps were larger than with α = .95 and γ = .99 at every k (9 mm against 1.4 at k = 100; it blew up at k = 1). Two settings changed at once, so I cannot say which one did it.

## 2.3 Angular rows

- Log map row, size of the second derivative per unit λ: 0 at zero error, 0.007 at 0.05 rad, 0.07 at 0.5, 0.24 at 1.5, 0.66 at 3.
- ‖J_log − I‖: 0.025 at 0.05 rad, 0.10 at 0.2, 0.25 at 0.5, 0.51 at 1, 1.06 at 2, 1.75 at 3.
- 2·(vector part of the quaternion) instead of the true angle: short by 0.01%, 0.17%, 1.0%, 4.1%, 15.9%, 33.5% at the same angles.
- Dot row n_i·u_j = 0: eigenvalues ±½λ, even when satisfied.
- Swing angle: ½cot(θ/2), 0, −½tan(θ/2), times λ.
- Hinge by the first two log components, at twist θ: the 2×2 block is [[(θ/2)cot(θ/2), θ/2], [−θ/2, (θ/2)cot(θ/2)]]. Its off-diagonal jumps from π/2 to −π/2 as θ wraps at π.

---

# 3. AVBD, VBD and what came after

### Augmented Vertex Block Descent — Giles, Diaz, Yuksel, SIGGRAPH 2025
<https://graphics.cs.utah.edu/research/projects/avbd/Augmented_VBD-SIGGRAPH25.pdf> · doi 10.1145/3731195 · **Read: all**, plus the 2-page Real-Time Live abstract (doi 10.1145/3721243.3735982) and the joint code of the authors' 3D demo.

[read]
- Energy of a hard row: ½kC² + λC (8). After each sweep λ ← kC + λ (11), k ← k + β|C| (12). A row with finite stiffness has no λ and k ← min(k*, k + β|C|) (16).
- Limits, contacts, friction: λ⁺ clamped to [λmin, λmax] (13); the matrix is built without the clamp; k does not grow while clamped. Joint limits are named as a use of this (§3.2, p.4), nothing more.
- Matrix kJᵀJ + G with G = λ⁺ ∂²C/∂x² (17), G replaced by the diagonal of its column norms (p.5), "as in Andrews 2017b".
- Starting error taken out slowly: C = C* − αC*(xᵗ), α = .95 (18). Warm start k⁰ = max(γkᵗ, k_start), λ⁰ = αγλᵗ, γ = .99 (19). β = 10.
- Fig. 7 (p.9): 50 links, 50,000:1. Fig. 9: two heavy balls joined by 50 links. Fig. 5: flag pole of 20 segments, ball joints with angular springs, 5 iterations. Fig. 13: brick wall with joints that break, 20 iterations. Fig. 14 (p.10): 35,000 bodies, 72,000 joints and a cloth of 10,000 vertices, 10 iterations, 16 ms, RTX 4090.
- Admitted limits (p.12): slow propagation in long chains at low iteration counts; a global solver suggested as future work; backward Euler loses energy.
- Demo code: ball joint with column-norm diagonal; angular error (q_A − q_B) times an arm |size_A + size_B|², so linear and angular rows are in the same unit; separate β for linear and angular; joint breaks when |λ_angular| passes a threshold; no limits, no motors.

### Vertex Block Descent — Chen, Liu, Yang, Yuksel, SIGGRAPH 2024
<https://arxiv.org/abs/2403.06321> · **Read: §6.1–6.3**

[read]
- Chain of 20 particles with an end 1000 times heavier, 100 iterations: at most 0.7% of stretch with stiff springs (p.13).
- Joints: "can be handled by defining joint constraints with an elastic potential. Infinitely stiff constraints are also possible, but VBD cannot guarantee that they will be" satisfied (p.14).
- Another way it names: treat a whole articulated body as one block with more than 6 unknowns (p.14).

### Newton (NVIDIA, Google DeepMind, Disney), docs, changelog and solver code at 5987163
<https://github.com/newton-physics/newton> · **Read: VBD docs, changelog, joint kernels.** [The notes on Newton](./joint-gpu-engines-notes.md), §1, go deeper.

[read]
- Original AVBD rigid path deprecated in 1.6, off by default from 1.8, removed in 1.9.0 (2026-12-10, #5215).
- Replacement: k_eff = kρ/(k + ρ), s = k/(k + ρ), force = k_eff C + sλ, then λ ← s(λ + ρC). ρ = max(support/h², 9k). Joint stiffness 1e5 by default.
- Angular error by log map with J_r⁻¹; locked axes by projector P = I − Σ a aᵀ; no geometric term; LDLᵀ on the 6×6; 10 iterations by default.

### Stable Cosserat Rods — Hsu, Wang, Wu, Yuksel, SIGGRAPH 2025
<https://graphics.cs.utah.edu/research/projects/stable-cosserat-rods/Stable_Cosserat_Rods-SIGGRAPH25.pdf> · doi 10.1145/3721238.3730618 · **Read: p.1–9**

[read]
- For ropes and rods. Orientation has no inertia: it is computed in closed form from the neighbours, q = (v b e₃ + λb)/|…|, and positions by VBD, in turns (15–22).
- Cantilever: 4 iterations against over a thousand for XPBD; plain VBD on positions and orientations does not reach the right result (p.6). The full matrix becomes indefinite under stretch (34) and needs double precision and projection.
- 1.46 M vertices in 7 ms on an RTX 3090 (8 iterations, 1 ms steps). A slinky of 2,880 segments in one chain ran on the CPU, because information moves one element per iteration (p.7).

### Anka He Chen's posts on VBD for rigid bodies (March and May 2026)
<https://ankachan.github.io/posts/2026/03/vbd-rigid-body-section-1/> and the post on a sparse coarse space · **Read: both**

[read]
- Rigid bodies as 6×6 blocks. Joints are left to a "Section II" that is not published.
- A sweep count proportional to the distance is needed to carry information; a coarse correction is proposed, not tested on joints.

### Projective Affine Body Dynamics (2026)
<https://arxiv.org/abs/2609.02675> · **Read: all**

[read]
- Bodies with 12 unknowns, Jacobi on the GPU, hinge, slider, ball. Uses AVBD's augmented Lagrangian for hard joints: without it the chain with a heavy box stretches, with it the result is comparable to AVBD (p.8).
- RTX 3080, solve only (p.10): 18 joints and 10 iterations 1.28 ms; 55 and 20, 2.05 ms; 112 and 30, 2.54 ms.

### EnJade (Zhao et al., 22 December 2026)
<https://arxiv.org/abs/2612.36140> · **Read: all**

[read]
- Says of VBD and AVBD: "long-range coupling may require several sweeps to resolve" (p.1).
- Cutting each link's motion on its own, to avoid collisions, breaks the joints; it puts the joints in a small linear program as rows.
- Its baseline, AVBD from Newton at 10 substeps × 10 sweeps, oscillated or slipped when a robot hand held a ball.

### NeDO (December 2026)
<https://zhoujingyu.com/nedo.pdf> · **Read: only the part on stiffness and mass ratios.** Beam with stiffness ratio 100: error 1.0 mm against 110 mm for VBD after 15 iterations. No joints. [read]

---

# 4. The second-derivative term

### Stable Constrained Dynamics — Tournier, Nesme, Gilles, Faure, SIGGRAPH 2015
<https://www.lirmm.fr/~gilles/papers/tournier_TOG15.pdf> · **Read: all**

[read]
- Adds K̃ = (∂Jᵀ/∂x) λ to the mass: M − h²K̃ (18, 21), with λ of the step before. For a ball joint K̃ = skew(λ)·skew(R s) (22). Its symmetric part works as well.
- Chain of ten bodies, largest usable step: ×6.5, ×14.3, ×66.7 at 1:1, 1:10, 1:100; works up to 1:100,000 (Fig. 5, p.6).
- With hinges, the chain keeps vibrating without the term even at 1:1 and a tiny step (p.6).
- Ragdoll of 12 bodies with limits (p.7). Quotes PhysX and Havok advising ratios under 1:10 (p.6).

### Geometric Stiffness for Real-time Constrained Multibody Dynamics — Andrews, Teichmann, Kry, Eurographics 2017
<https://www.cs.mcgill.ca/~kry/pubs/eg17/eg17.pdf> · **Read: all**

[read]
- **Appendix A is the library to look things up in**: ball (22), axial lock (23), dot-1, two directions kept perpendicular (24–25), dot-2, a direction and an offset (26–27). Universal = ball + one dot-1. Hinge = ball + two dot-1. Slider = three dot-1 + two dot-2.
- Diagonal version: norm of each column (12). Where AVBD takes it from.
- Uses it to *choose damping*: stable if h²k/m ≤ 4α, else add b = (h²k − 4αm)/(2h) (10–11). Only the rotations need it (p.9).
- Tournier's full term loses about 40% of the peak kinetic energy in 40 s, the adaptive damping 2%.
- A crane of 100,000 kg with cable pieces of 0.2 kg stays stable (p.8), up to steps of 0.1 s (p.9). i7 at 3.3 GHz, one thread.
- Admitted: it also dissipates twist about the axis of a cable. The false stiffness of 2.1. There is a patent: section 13.

### Non-smooth Newton Methods for Deformable Multi-body Dynamics — Macklin et al., 2019
<https://arxiv.org/abs/1907.04587> · **Read: §8.3–8.4, §10.1, Table 2, §11**

[read]
- Dropping the term makes chains diverge sideways; adds a diagonal estimate, never negative (71–74).
- **p.17**: "quite effective on particle-based objects, but less so on rigid-articulated mechanisms, and in the worst case can cause some jitter at joint limits". Kept for particles only.
- A beam of 16 bodies with springs of 250 N·m at the joints: Jacobi and Gauss-Seidel do not reach the stiffness in hundreds of iterations; a Krylov solver (PCR) does.
- GTX 1070, 8.3 ms steps: robot hand, 21 bodies and 21 joints, 10 ms; humanoids, 5,200 bodies and 4,800 joints, 8.9 ms.

---

# 5. Position-based joints

### Detailed Rigid Body Simulation with Extended Position Based Dynamics — Müller et al., SCA 2020
Local copy: `library/rigid-body-xpbd.pdf` in the project · **Read: all**

[read]
- Fixed: Δq = 2(q₁q₂⁻¹) vector part (18–19). Hinge: Δq = a₁ × a₂ (20). Target angle (21), and a velocity motor that moves the target by hv.
- Algorithm 3 (p.6): one routine for all limits. φ = arcsin((n₁ × n₂)·n), branch fixed by the sign of n₁·n₂, clamp to [α, β], rotate n₁ by the clamped angle, correct the rest. Hinge: about a₁. Swing: about a₁ × a₂. Twist: about a₁ + a₂ normalised, with the b axes projected (22–24). Soft limits by compliance.
- Damping of a joint at velocity level (31–32).
- Chain of 100 bunnies, fixed budget: least stretch with 20 substeps × 1 iteration, about 30% with 1 × 20 (Fig. 11, p.9). 1 g holding 1 kg (p.8). A servo of ratio 1:760 steers a car (p.10). Rope: 3.5 ms on the CPU (Table 1).
- No section on joints that break.

### Orientation in Extended Position-Based Dynamics — Tobin, Rucker, August 2026
<https://arxiv.org/abs/2608.23606> · **Read: §4–6 on joints, §8, §9.1–9.2, App. D–F, the supplement**

[read]
- Every joint as one *vector* constraint, solved as a block of up to 6×6. Fixed: [p₁ − p₂; R₁ ⊟ R₂] (71), where ⊟ is the log of the relative rotation. Hinge: the first two components of it, and the third *is* the hinge angle, for limits and motors. Ball: p₁ − p₂. Slider: two components of R₁ᵀ(p₂ − p₁) and all of R₁ ⊟ R₂.
- Swing θ = arccos(e₃ᵀ R e₃), twist θ = atan2(R₂₁ − R₁₂, R₁₁ + R₂₂), with gradients (164–172).
- Inverse of the log Jacobian: Γ⁻¹(θ) = I + ½θ̂ + (1/θ² − (1 + cos θ)/(2θ sin θ)) θ̂² (27).
- Against Müller's one-row-at-a-time form, triple pendulum: residual over 10⁵ times better, constraint error over 10 times (p.17), for 1.29 µs instead of 1.24. The one-row form blew up at 15 s.
- Supplement (p.29): Müller's hinge gradient lacks a factor a₁·a₂ and differs in sign; little effect in practice.
- Rods: a direct banded solve per rod is right after 1 iteration, where 100 Gauss-Seidel ones are not.

[guess] In (168) the factor 1/√(1 − θ²) looks like a misprint for 1/√(1 − cos²θ). Derive it again before using it.

### Small Steps in Physics Simulation — Macklin et al., SCA 2019
**Read: §6.1, §6.5, §7**, from the project's library

[read]
- 20 particles, 1:100,000: error 322.1 m with 100 iterations, 3.2 m with 100 substeps (p.5).
- Rigid chain 1:1000 on an RTX 2080 Ti: 1 × 100 iterations, 4 ms, joints visibly apart; 1 × 500, 17 ms, still stretching; 100 × 1, 6 ms, stiff.
- Admitted: single precision runs out as the steps shrink.

---

# 6. Direct and reduced

### Linear-Time Dynamics using Lagrange Multipliers — Baraff, SIGGRAPH 1996
**Read: introduction and §9.**

[read]
- Keep the big sparse matrix instead of JM⁻¹Jᵀ, eliminate from the leaves of the tree: O(n). Loops, limits and contacts are k extra rows: O(nk) + O(k³).
- 127 constraints, 381 multipliers: 44.6 ms at 250 MHz, about 40 times faster than the dense way.

### Direct Position-Based Solver for Stiff Rods — Deul, Kugelstadt, Weiler, Bender, 2018
<https://animation.rwth-aachen.de/media/papers/2018-CGF-Rods.pdf> · **Read: p.2–10**

[read]
- XPBD's system solved for a whole tree by Baraff's method. After 1 iteration with 50 segments the residual is 2.8e-16; one Gauss-Seidel sweep leaves 5e-3.
- Gauss-Seidel needs about 1000 iterations for 8 segments and 50,000 for 50 (p.9).
- One direct iteration costs 3.1 (chain) to 5.6 (tree) sweeps. Net speed-up on the tree 25.5× to 164.6× by accuracy asked (Table 2, p.10).
- No geometric term: the directions are taken at the end of the step (p.6).

Also **Deul, Charrier, Bender 2014, Position-based Rigid Body Dynamics**: skimmed, §5 only. Ball joint as two coincident points; the same direct solver. [read]

### M-ABD: multibody systems of affine bodies — He et al., SIGGRAPH 2026
<https://arxiv.org/abs/2603.08079> · **Read: p.1–17**

[read]
- Exact joint forces in the dual space. Rows: ball 3, hinge 5, universal 4, slider 5. Chain: block tridiagonal, O(K). Tree: leaves to root. Loops: Schur complement.
- One CPU thread, 10 ms steps: 1,076,748 links in 904 ms; a tree of 21K links in 18 ms (p.11).
- Limits (p.7): clamp the angle to its bound, keep it there for one more Newton iteration, add a penalty; no inequality in the solve, so the factors can be kept.
- On chains with a heavy end PhysX and Bullet diverge and MuJoCo drifts, in its tests.

### Preconditioning in minimal coordinates — Yuan et al., 8 December 2026
<https://arxiv.org/abs/2612.12431> · **Read: all but the references**

[read]
- Joints stay stiff penalties; the preconditioner knows which motions are free. Only trees, only joints with one free direction.
- 12.8 → 1.3 CG iterations as stiffness grows (p.5); Genesis's block Jacobi stays between 15.8 and 20.

### Kamino — Disney Research and NVIDIA, 2026
<https://arxiv.org/abs/2603.16536> · **Read: main text and App. A.1–A.5**; of its companion report arXiv 2504.19771 only the part on limits

[read]
- Loops, limits and contacts in one dual problem, solved by proximal ADMM over a block Cholesky, up to 100 iterations.
- A limit is one one-sided row per free direction, for the nearer bound. Drives are implicit: their stiffness and damping go into an effective inertia a + Δt(b + K_d) + Δt²K_p.
- XPBD needed steps of 0.2 ms where Kamino used 5 ms (p.8), on a robot with 13 loops.

### Parallel solves for one chain

[read]
- **Zhang, Cohen, Owens 2010** (<https://research.nvidia.com/sites/default/files/pubs/2010-01_Fast-Tridiagonal-Solvers/Zhang_Fast_2009.pdf>; key parts): Thomas 8n operations in 2n steps; cyclic reduction 17n in 2·log₂n − 1; parallel cyclic reduction 12n·log₂n in log₂n. Mixing them is fastest. No pivoting needed if the matrix is positive definite.
- **Schwan, Kuhn, Jones 2026** (<https://arxiv.org/abs/2601.03754>; abstract, introduction, skim): the same for *block* tridiagonal, O(log N · n³), written in Warp; 25× a tuned CPU code, over 2× cuDSS (p.1).
- **Yang, Wu, Pan 2016** (<https://arxiv.org/abs/1609.06779>): robot dynamics on a Tesla K40c. The logarithmic method wins only with about 200 links; with about 10 it is overhead.

[calc] A chain of 50 is 11 dispatches of cyclic reduction (2·log₂50 − 1, rounded up), of 16 is 7. A 3 × 3 AVBD frame with 2 colours is already 18 body passes.

### Also opened

[read]
- **REDMAX** (Wang et al. 2019), introduction: reduced is faster and does not drift; implicit springs between arbitrary bodies spoil the tree; proposes a hybrid.
- **Weinstein, Teran, Fedkiw 2006**, introduction and results: joints solved one by one by impulses that look ahead to the end of the step, under 10 sweeps (p.7).
- **GPU multibody FEM** (Zhou et al., <https://arxiv.org/abs/2604.10357>), §6.3: augmented Lagrangian at velocity level, joint forces within 0.10% (ball) and about 2.7% (hinge) of the reference.

---

# 7. Why solvers slow down

### Primal/Dual Descent Methods for Dynamics — Macklin et al., SCA 2020
**Read as chapter 5 of Macklin's PhD thesis, p.65–90**

[read]
- Primal matrix M + Δt²JᵀKJ, dual matrix Δt²JM⁻¹Jᵀ + K⁻¹ (126–127). Mass ratios spoil the dual one, **stiffness ratios** the primal one. Not absolute stiffness: the ratio.
- Double pendulum 10⁴:1 in mass: primal right, dual stretches. Two springs 10⁴:1 in stiffness: the opposite (p.76).
- Stack of 4096:1: primal in 20 iterations, dual still wrong at 500.
- Leaving out the second-derivative term is Gauss-Newton. The one of friction made the descent fail to converge.
- Suggests removing the constrained unknowns where joints must be hard (p.89).

[guess] For us: a stiff joint on a body that also has soft contacts or soft joints is the bad case. Stiffnesses on one body should not be spread over many orders of magnitude.

---

# 8. Long-range constraints and parallel tricks

### Long Range Constraints for Rigid Body Simulations — Müller, Chentanez, Macklin, Jeschke, SCA 2017
<https://matthias-research.github.io/pages/publications/LongRangeConstraintsSCA.pdf> · **Read: p.1–9**

[read]
- For bodies far apart along the chain, one-sided bounds on their distance, computed from the graph of the joints and from their angular limits (p.2). A hierarchy of them. Also a version for rotations.
- 1:10,000 with 10 iterations; without them 1000 leave the weight on the floor (p.8–9). Bridge of 1,132 joints, 20 iterations. Bicycle chain of 132 segments, 5 iterations.
- Measured in iterations, not in time, as they say (p.8); one such row is cheaper than a joint with limits.

[guess] In AVBD this is one scalar row between the heavy end and the anchor, with λ ≤ 0. It joins two bodies that were not neighbours, so it adds an edge to the colouring; if the anchor is fixed or static it adds none.

### Others

[read]
- **Long Range Attachments** (Kim, Chentanez, Müller 2012), introduction and skim: the same for cloth, 2–5 iterations.
- **Unified Particle Physics** (Macklin 2014), §4.2–4.3: average the corrections, Δx/n, over-relax by 1 to 2; momentum is not kept exactly.
- **Chebyshev** (Wang 2015), §5.3: speeds up projective dynamics; with PBD it diverges more easily. Not tested on joints.
- **JGS2** (Lan et al. 2025, doi 10.1145/3731183), abstract and skim: local solves overshoot; precomputed fix for elastic bodies only.

---

# 9. Joints between different materials

[read]
- **Unified Newton Barrier** (Chen et al. 2022, TOG 41(4) 66; §4, §6.1, §6.3–7). A joint is written between *points*, whatever carries them: a rigid body, an affine one, or a point inside a tetrahedron by its weights. Ball = one shared point; hinge = two shared points; cone with twist = three virtual links with three hinges (p.5). Limits by distance, with no trigonometry (18). 60 ragdolls: 1.07 s per iteration, not real time.
- **Affine Body Dynamics** (Lan et al. 2022, <https://arxiv.org/abs/2201.10022>, §5.3): joints become linear.
- **Midas** (<https://arxiv.org/abs/2210.00130>), skimmed: the same joints for robots, a limit as a bounded distance.
- **VBD 2024** §6.3: joint energies between vertices and rigid bodies in the same solver.
- **AVBD** Fig. 14: bodies with joints falling on a cloth, one solver.

[guess] For us: write the ball joint between two *attachment points*, each with "position" and "how it moves the thing it is on". For a rigid body that is J = [I, −skew(r)]; for a particle, I; for a point of a soft body, its weights times I. The second-derivative term exists only on rigid sides. A hinge to a soft body is two points, with no angular row.

---

# 10. Limits

### Parametrization and Range of Motion of the Ball-and-Socket Joint — Baerlocher, Boulic, 2001
<https://infoscience.epfl.ch/record/100909> · **Read: p.1–13**

[read]
- Swing as a rotation vector (Sx, Sy) with no component on the twist axis: one singularity, at π, where a closed path adds 4π of twist (p.8). Euler angles have two, at ±π/2.
- Limits: ellipse f = (Sx/rx)² + (Sy/ry)² − 1 (p.9), or spherical polygons. The twist range may depend on the swing.
- Clamp the swing first, then the twist. Clamping in this space is not exactly the nearest point on the sphere.

**Kenwright, dual-quaternion joint limits** (<https://arxiv.org/abs/2211.01466>), skimmed: the twist is the normalised (w, x) part of the quaternion. [read]

---

# 11. Talks

[read]
- **Catto, Understanding Constraints, GDC 2014** (<https://box2d.org/files/ErinCatto_UnderstandingConstraints_GDC2014.pdf>), all. Sequential impulses, 95% accuracy: 3 × mass ratio + 2 iterations (p.30; its example at 10:1 took about 50, p.29); four equal circles stacked, 20 (p.32). Warm start spreads the iterations over several steps (p.33). Clamp the accumulated impulse, not each one.
- **Catto, Soft Constraints, GDC 2011** (<https://box2d.org/files/ErinCatto_SoftConstraints_GDC2011.pdf>), p.20–41. A soft row is a spring integrated implicitly. Tune by frequency and damping ratio, not by stiffness: it works for any mass, and for angles too.
- **Catto, Ragdolls, GDC 2012** (<https://box2d.org/files/ErinCatto_Ragdolls_GDC2012.pdf>), all. Four joints are enough: cone with twist, revolute, spherical, weld. Do not hang heavy on light. Fat shapes, no gaps at the joints. No collision between two attached bodies; siblings that overlap still fight their joints. The starting pose may be outside the limits: recover smoothly. Break by turning the joint off.
- **Solver2D** (<https://box2d.org/posts/2024/02/solver2d/>), post: soft constraints with substeps and a relax pass.

---

# 12. Surveys

[read]
- **Bender, Erleben, Trinkle 2014, Interactive Simulation of Rigid Body Dynamics**, §4.4, §5: joints as maximal (multipliers with Baumgarte; impulses that look ahead) or reduced (three passes, O(n); loops cut and closed with forces).
- **Andrews, Erleben, Ferguson, Contact and Friction, SIGGRAPH course 2022**, §1.3 and p.115: joints are equalities in the same system as contacts; diagonal estimate of the geometric term.
- **Löschner et al. 2026, Simulation Methods for Multiphysics Phenomena** (<https://arxiv.org/abs/2610.09822>), multibody part and §2.3: VBD "does not necessarily converge to the same solution as Newton's method"; AVBD answers poor convergence at high stiffness ratios.

---

# 13. Patents met on the way

Not legal advice: what the pages say, and my reading.

- **US10713400B2** (CM Labs; Andrews, Kry, Teichmann), <https://patents.google.com/patent/US10713400B2/en>: listed active, to 2038-04-26 [read]. Claims read. Claim 1 uses the geometric stiffness of articulated constraints "as part of a stability analysis in order to determine damping values … at each time step"; claims 18–19 the diagonal version and b = (h²k − 4αm)/(2h) [read]. It seems to cover the *adaptive damping* of the 2017 paper, not the adding of the term to a Hessian, as Tournier 2015 and AVBD do [guess]. Simple course: do not build the adaptive damping without checking.
- **US10776532B2** (NVIDIA), on mass splitting: listed to 2033-09-27, text partly read [read].

---

# 14. Not opened, or only in part

- **Tonge, Benevolenski, Voroshilov 2012, Mass Splitting**: abstract only (doi 10.1145/2185520.2185601), plus part of the patent.
- **Tomcin, Sibbing, Kobbelt 2014**: only its appendix.
- **Giles, Andrews 2024, Adaptive Sub-stepping for Constrained Rigid Body Simulations** (doi 10.1145/3677388.3696331): no free copy found.
- **Featherstone**: neither the book nor the papers. What is said here comes from Bender 2014 and REDMAX.
- **Ragdoll talks by Joel and Tan**: none found in public. Catto 2012 read instead.
- **Primal/Dual Descent**: read in the thesis, not in the published form.
- **Anka He Chen's Section II**, on joints in VBD: not published.
- Downloaded and not read: a 2023 survey of XPBD; the project's copy of Catto's Iterative Dynamics (2005).
- **S4R** (<https://arxiv.org/abs/2609.20524>) and **arXiv 2603.10050** were opened and say nothing useful on joints.

Not found in anything I opened: a measurement of joint limits or motors in AVBD; a chain solved by cyclic reduction inside a VBD sweep; joints timed on a phone.
