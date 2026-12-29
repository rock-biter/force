# Volumetric soft bodies on the GPU: study of the methods

Date: 2026-12-28. Notes for choosing how a soft body made of particles holds its shape and volume.

Legend: **[READ]** = stated in a source I opened (source and place given). **[INFER]** = my own reasoning, not in a source. **[MEMORY]** = I know it from before but did not open a source for it in this study; verify before relying on it.

Text of the papers was extracted with pypdf into `the scratch folder of the study`; PDFs are in a scratch folder (downloads) or in the repo's `library/` (local copies).

---

## 0. Sources opened and how much was read

| # | Source | Where I opened it | Read |
|---|---|---|---|
| S1 | Müller, Heidelberger, Teschner, Gross 2005, "Meshless Deformations Based on Shape Matching" | https://matthias-research.github.io/pages/publications/MeshlessDeformations_SIG05.pdf | Sections 1 (end), 2, 3, 4, 5, 6 in full (pages 2-6 of 8). Not page 1, not figures pages 7-8 |
| S2 | Rivers & James 2007, "FastLSM" | http://www.alecrivers.com/fastlsm/files/flsm.pdf (linked from http://www.alecrivers.com/fastlsm/) | Section 2 (lattice shape matching, dynamics, tuning) and 3.2 (algorithm) in full; fast summation 3.1, damping, results only skimmed by keyword |
| S3 | Müller & Chentanez 2011, "Solid Simulation with Oriented Particles" | local `library/solid-simulation-oriented-particles.pdf` | Sections 3, 4, 5 in full; results section partly; not 6-8 (collision, skinning, tools) |
| S4 | Macklin, Müller, Chentanez, Kim 2014, "Unified Particle Physics for Real-Time Applications" | local `library/unified-particle-physics.pdf` | Sections 4.2-4.3 (averaging, SOR), 5 (rigid shape matching), 5.3 (deformation), limitations; rest not re-read |
| S5 | NVIDIA Flex manual | https://archive.docs.nvidia.com/gameworks/content/gameworkslibrary/physx/flex/manual.html | "Rigid Bodies", "Soft Bodies", "Solver / Relaxation" sections in full |
| S6 | Müller, Bender, Chentanez, Macklin 2016, "A Robust Method to Extract the Rotational Part of Deformations" | https://matthias-research.github.io/pages/publications/stablePolarDecomp.pdf | Full main text (sections 1-5) and appendix D (source code); appendices A-C skimmed |
| S7 | Macklin, Müller, Chentanez 2016, "XPBD" | local `library/xpbd.pdf` | Not re-read in this study (extracted only); the update rule is quoted from S9, which restates it |
| S8 | Müller, Ten Minute Physics tutorial 10 "Unbreakable Soft Body Simulation with XPBD" | slides https://matthias-research.github.io/pages/tenMinutePhysics/10-softBodies.pdf and demo source https://matthias-research.github.io/pages/tenMinutePhysics/10-softBodies.html | Slides in full (15 pages); demo source by keyword only (constants and the two solve functions' lines) |
| S8b | Tutorial 12 "100x Simulation Speedup with Mesh Embedding" | https://matthias-research.github.io/pages/tenMinutePhysics/12-softBodySkinning.pdf | Slides pages 1-7 of 9 |
| S9 | Macklin & Müller 2021, "A Constraint-based Formulation of Stable Neo-Hookean Materials" | https://mmacklin.com/neohookean.pdf + supplement https://mmacklin.com/neohookean_supplemental.pdf | Sections 1 (end), 2, 3, 4, 5 in full; supplement in full |
| S10 | Macklin et al. 2019, "Small Steps in Physics Simulation" | local `library/small-steps-in-physics-simulation.pdf` | Intro claims, table 1, results on cloth and FEM beam, section 7 limitations; algorithm section by keyword |
| S11 | Chen, Macklin, Hoyt, Kim, Yuksel 2024, "Vertex Block Descent" | local `library/vertex-block-descent.pdf` | Sections 3.1-3.3, 3.9, 4, 5.5, table 1, limitations in full; 3.4-3.8 by keyword |
| S12 | Giles, Diaz, Yuksel 2025, "Augmented Vertex Block Descent" | local `library/augmented-vertex-block-descent.pdf` | Section 3.5 in full; the rest by keyword only (soft bodies, timings) |
| S13 | Müller et al. 2006/2007, "Position Based Dynamics" | local `library/position-based-dynamics.pdf` | Section 4.4 "Cloth Balloons" in full |
| S14 | Lan et al. 2025, "JGS2" | https://arxiv.org/pdf/2506.06494 | Abstract, teaser, table 1, section 8.2 excerpt, limitations paragraph |
| S15 | Chen, Han, Chen, Teran 2023/24, "Position-Based Nonlinear Gauss-Seidel for Quasistatic Hyperelasticity" (PBNG) | https://arxiv.org/pdf/2306.09021 | Abstract and introduction |
| S16 | Li, Yu, et al. 2025, "MGPBD: A Multigrid Accelerated Global XPBD Solver" | https://arxiv.org/pdf/2505.13390 | Abstract and reported timings |
| S17 | Chaudhary, Pokhariya, Narain 2025, "Towards Generalized Position-Based Dynamics" | https://arxiv.org/pdf/2511.23131 | Abstract and introduction start |

Not found / not opened: a dedicated 2023-2026 "XPBD vs VBD" benchmark on tetrahedra (a web search found none; the only direct comparisons I read are inside S11 and S14, both by authors of the competing method). Ton-That et al. 2023 "Parallel block Neo-Hookean XPBD using graph clustering" is cited by S11 but I did not open it.

---

## 1. Shape matching

### 1.1 The base method (S1)

**[READ, S1 §3.3-3.4]** Given particles with rest positions `x0_i`, masses `m_i`, current positions `x_i`:

```
x0cm = Σ m_i x0_i / Σ m_i          xcm = Σ m_i x_i / Σ m_i
q_i = x0_i − x0cm                   p_i = x_i − xcm
Apq = Σ m_i p_i q_iᵀ                (3x3)
Aqq = (Σ m_i q_i q_iᵀ)⁻¹            (3x3, precomputable)
Apq = R S   (polar decomposition; S = sqrt(ApqᵀApq), R = Apq S⁻¹)
g_i = R (x0_i − x0cm) + xcm         goal position
v_i ← v_i + α (g_i − x_i)/h + h f_ext/m_i
x_i ← x_i + h v_i
```

- α ∈ [0..1] is the stiffness. α = 1 moves each point exactly onto its goal (rigid body imitation).
- For the 1D spring the system matrix has eigenvalues of magnitude exactly 1 for any α and h: "unconditionally stable and does not introduce damping" (true without position-dependent external forces).
- Matching through the centres of mass means the impulses sum to zero (linear momentum); mass weights give angular momentum.
- The velocity update is the same whatever the time step, so behaviour depends on h; the paper's fix is `α = h/τ` "where τ ≤ h is a time constant" (quoted as printed; for α ≤ 1 it would have to be τ ≥ h, so I read it as a slip in the paper: **[INFER]**).
- Rotation: they diagonalise `ApqᵀApq` with 5-10 Jacobi rotations (constant cost per cluster).

**[READ, S1 §4.2]** Linear mode: goal = `(β A + (1−β) R) q_i + xcm`, with `A = Apq Aqq` divided by `cbrt(det A)` so that det = 1: **this is the only place the method conserves volume, and it is a normalisation of the goal shape, not a constraint**.

**[READ, S1 §4.3]** Quadratic mode: `q̃ = [qx,qy,qz,qx²,qy²,qz²,qxqy,qyqz,qzqx]`, `Ã = Ãpq Ãqq` (3x9 and 9x9, the latter precomputed), goal `(β Ã + (1−β)[R 0 0]) q̃`. Adds twist and bend modes.

**[READ, S1 §4.4]** Clusters: overlapping subsets (they use overlapping cubic regions around the mesh). Each cluster matches itself and adds `Δv_i = α (g_i^c − x_i)/h` to its particles.

**[READ, S1 §4.5]** Plasticity: per cluster a 3x3 state `Sp`; if `‖S − I‖ > c_yield` then `Sp ← [I + h c_creep (S − I)] Sp`, normalised to det 1, capped by `c_max`; `q_i = Sp (x0_i − x0cm)`.

**[READ, S1 §5]** Timings, Pentium 4 3.2 GHz, CPU: 100 objects of 100 points in 8 clusters, quadratic, at 50 fps. 384 objects / 2,448 clusters / 55,200 points: 0.008-0.096 ms per frame per object. Cost is linear in the number of points; more clusters = more polar decompositions.

**[READ, S1 §1, §5]** Claimed: stable "under all circumstances", "not exposed to problems such as ill-shaped or inverted elements"; they show recovery from degenerate states. Stated limits: not physically motivated; higher modes do not map to physical vibration modes; collision handling was the bottleneck.

### 1.2 Lattice shape matching, FastLSM (S2)

**[READ, S2 §2]**
- One particle per lattice vertex of a voxelisation of the mesh; the render mesh is deformed by trilinear interpolation.
- One region per particle: the particle and everything reachable within `w` neighbour steps (a cube of side 2w+1 inside the body).
- **Only rigid transforms per region.** Stiffness is the region half-width `w ∈ {1,2,...}`: small w spreads perturbations slowly ("floppy"), large w is stiffer.
- Masses divided by the number of regions a particle is in: `m̃_i = m_i / |R_i|`.
- Goal = average over the regions the particle belongs to: `g_i = (1/|R_i|) Σ_r T_r x0_i`, then `v_i ← v_i + (g_i − x_i)/h + h f/m`, `x_i ← x_i + h v_i` (α = 1; softness comes from w).

**[READ, S2 §3.2 eq. 11]** The identity that makes sums composable:

```
A_r = Σ_{i∈R_r} m̃_i x_i x0_iᵀ − M_r c_r c0_rᵀ
```

so a region needs only the plain sums `Σ m̃ x` (vec3) and `Σ m̃ x x0ᵀ` (3x3). Their contribution is computing those sums for all regions in O(1) per region with summed-area-like recurrences (bar, plate, cube) instead of O(w³).

**[READ, S2 abstract/fig. 1]** 0.28 ms per object on a Pentium 4 3.4 GHz for the penguins scene with w = 2 (25 FPS overall). High-resolution models at 1-2 FPS. Damping is a separate step (per region, bleeding off non-rigid motion). I did not read the damping section.

### 1.3 Oriented particles (S3)

**[READ, S3 §3]** Particles carry an orientation `R_i` (quaternion) and angular velocity. Each particle contributes its own moment matrix so the total is always full rank, even for one particle or a line:

```
A = Σ_i (A_i + m_i x_i x̄_iᵀ) − M c c̄ᵀ
A_sphere    = (1/5) m r² R_i
A_ellipsoid = (1/5) m diag(a²,b²,c²) R_i
```

**[READ, S3 §5.1]** One shape-matching group per particle = the particle and its one-edge neighbours. Solver iterates the groups Gauss-Seidel style; all particles of a group move the fraction `s_stiffness` ∈ [0..1] toward their goals; only the centre particle's orientation is replaced by the group rotation.

**[READ, S3 §5.2]** Shape matching per node models stretch and bend together; to separate them they add ordinary PBD distance constraints on edges.

**[READ, S3 §4]** Stiffness, friction, damping are scalars in [0..1]; with variable time steps use `s = s'Δt`.

**[READ, S3 §9]** Single core of a Core2 2.4 GHz: octopus of 300 particles and 750 edges with self collision in 4 ms; two trucks of 300 particles each in 8 ms. A GPU version was "being worked on" (not reported).

### 1.4 Flex (S4, S5)

**[READ, S4 §5]** Rigid bodies = particles + one shape-matching constraint: `Δx_i = (Q r_i + c) − x*_i`, `A = Σ (x*_i − c) r_iᵀ`, Q from the polar decomposition. "The evaluation of Eq. (16) can be performed efficiently in parallel by assigning a thread per particle to calculate each outer product and then forming A using a parallel reduction across all threads in the shape."

**[READ, S4 §5.3]** Each shape-matching constraint has a stiffness parameter; plastic deformation mixes the deformation into the rest positions with a creep coefficient; "Currently we use a single shape-matching constraint per object ... Larger deformations can be supported by combining multiple shape-matching constraints, or using methods such as oriented particles or tetrahedral volume constraints".

**[READ, S4 §4.2-4.3]** Parallel solving is **Jacobi with constraint averaging**: all constraints processed in parallel, deltas accumulated per particle, then `Δx̃_i = (ω / n_i) Δx_i` with `n_i` = number of constraints on the particle and ω the over-relaxation factor, 1 ≤ ω ≤ 2 in all their scenes. Averaging "is not guaranteed to conserve momentum when neighboring particles have differing number of constraints, however visual errors are typically not noticeable". Plain Jacobi can oscillate forever on redundant constraints (their two-identical-constraints example).

**[READ, S4 limitations]** "Shape-matching convergence is dependent on the total number of particles in the shape. This makes our method more suitable to smaller debris-like rigid bodies, and less suitable for large shapes."

**[READ, S5 "Soft Bodies"]** Soft bodies = clusters of shape-matching constraints, "similar to bones"; a particle may belong to several clusters and their outputs are averaged; more clusters = more degrees of freedom; one cluster = rigid. The cooker `NvFlexExtCreateSoftFromMesh()` voxelises the mesh into particles, groups them into overlapping clusters, and may add distance "links" between neighbours because shape matching resists bending and torsion; "By setting the stiffness separately for links and clusters bending and stretching can be controlled separately."

**[READ, S5 "Solver"]** "the overall stiffness of the simulation is dependent on the number of solver iterations, the time-step, and the number of sub-steps." Local relaxation (averaging) "is very robust ... tends to converge quite slowly, and requires many iterations to appear stiff"; over-relaxation "much larger than 1.0 will occasionally cause the simulation to blow up". Restitution "may behave weaker than expected ... for shape-matched rigid bodies".

### 1.5 Rotation extraction on the GPU (S6)

**[READ, S6 §3 eq. 7 and appendix D]** Keep a quaternion `q` per cluster from the previous step; with `r_k` the columns of `R(q)` and `a_k` the columns of `A`:

```
repeat maxIter times:
    R = matrix(q)
    ω = (r1×a1 + r2×a2 + r3×a3) / (|r1·a1 + r2·a2 + r3·a3| + 1e-9)
    w = |ω|;  if w < 1e-9: break
    q = normalize( quat(axis = ω/w, angle = w) * q )
```

- No branches apart from the early exit; the absolute value in the denominator matters ("to not flip the direction of the torque").
- **det(R) = +1 always, even when det(A) < 0**, because R is only ever rotated. A rank-deficient A leaves the missing directions as they were in the previous R; A = 0 leaves R unchanged. This is what makes shape matching inversion-safe.
- With a warm start "almost always converges after 3 iterations"; 3 iterations gave "good results without any visible artifacts" in their clustered shape-matching scenes and was 60-80 % faster than the SVD-based method of Irving et al. Without a previous solution start from `q = Quat(A)/|Quat(A)|`.
- Known weak point: there are equilibria where the torque is zero but the fit is the worst, e.g. A = I and R a 180° turn. Never met in a million random trials or in their simulations; a small random perturbation escapes.
- They demonstrate recovery of a dragon whose vertices were fully randomised.

### 1.6 What follows for a GPU without float atomics [INFER]

- Shape matching is two **gather** passes and needs no colouring: (a) one thread per cluster loops over its member list, sums `m`, `m x`, `m x x0ᵀ`, forms A with the S2 identity, runs 3 rotation iterations from the stored quaternion, writes `(q, c)`; (b) one thread per particle loops over the clusters it belongs to, averages the goals, moves by α. No scatter, so no atomics. This is Flex's averaging (S4) and FastLSM's goal averaging (S2), which are both Jacobi by nature.
- Buffers for pass (a): positions, rest positions(+mass), cluster ranges, cluster member indices, cluster state (q, c) = 5. Pass (b): positions (write), rest positions, particle→cluster ranges, particle→cluster indices, cluster state, cluster rest centres = 6. Under 8.
- Because the sums are plain sums (S2 eq. 11 / S3 eq. 5), a big cluster can be assembled from the sums of small ones: a whole-body cluster costs a loop over regions, not over particles.
- Cost is Σ cluster sizes per iteration. With regions of 27 particles (w = 1 on a lattice) and 2000 particles: 54k reads for pass (a), 54k for pass (b), per body per iteration.

### 1.7 Failure modes of shape matching (collected)

- **[READ S1, S2]** Not a physical material: stiffness is α and the region size, not Young's modulus.
- **[READ S5]** Stiffness depends on iterations, time step and substeps.
- **[READ S4]** Convergence gets worse as a cluster holds more particles; bodies feel heavier (their buoyancy remark).
- **[READ S1 §4.2]** Volume is preserved only as a property of the goal shape (rigid goal: yes by construction; linear goal: det normalised). **[INFER]** With rigid goals per region there is no sideways bulge under compression except what overlapping regions produce; no Poisson ratio to set.
- **[INFER]** Averaging across overlapping regions acts as smoothing, hence numerical damping of high-frequency wobble; a jelly needs α < 1 or small regions to wobble, and then it sags under load because small regions carry a correction only one region width per iteration (S2 says this in other words: small w "spread perturbations slowly").
- **[READ S6]** Inversion: handled, R always has det +1; fully collapsed or randomised shapes recover.

---

## 2. XPBD on tetrahedral meshes

### 2.1 The update (S9 §4.1, which restates S7)

**[READ]** Per constraint with compliance α (inverse stiffness), substep h, `α̃ = α/h²`, inverse masses `w_i`:

```
Δλ = (−C(x) − α̃ λ) / (Σ_i w_i |∇_i C|² + α̃)
x_i ← x_i + w_i ∇_i C Δλ
λ ← λ + Δλ          (λ reset to 0 at the start of each substep)
```

α = 0 gives plain PBD projection (infinitely stiff), and the stiffness no longer depends on iteration count and step, unlike the PBD 0..1 factor.

### 2.2 Edges + volume (S8)

**[READ, S8 slides 10-14]** One particle per vertex, one distance constraint per edge, one volume constraint per tetrahedron:

```
distance:  C = l − l0,  l = |x2 − x1|;  the slide prints ∇C1 = (x2−x1)/|x2−x1| and ∇C2 = −∇C1
           (by the derivative, ∇1 of |x2−x1| is −(x2−x1)/|x2−x1|: the slide's signs are swapped, or its figure names the points the other way. [INFER])
volume:    C = 6 (V − V_rest),   V = (1/6) ((x2−x1) × (x3−x1)) · (x4−x1)
           ∇1 = (x4−x2) × (x3−x2)
           ∇2 = (x3−x1) × (x4−x1)
           ∇3 = (x4−x1) × (x2−x1)
           ∇4 = (x2−x1) × (x3−x1)
λ = −C / (Σ w_i |∇_i C|² + α/Δt²),   Δx_i = λ w_i ∇_i C
```

**[READ, S8 demo source]** The demo runs 10 substeps per frame, one pass of `solveEdges` then `solveVolumes` per substep, `edgeCompliance` default 100 (slider 0..500), `volCompliance` 0; λ is not accumulated (`s = −C/(w + alpha)`), consistent with one iteration per substep.

**[READ, S8 slide 5]** Stated weaknesses of this discrete model: "Tessellation has stronger effect on behavior" (advice: use uniform meshes) and "Convergence more slowly" (advice: sub-stepping).

**[INFER]** The volume is signed, so an inverted tetrahedron has C strongly negative and a non-zero gradient that pushes it back through: that is why the tutorial calls it unbreakable. The gradient vanishes only when the tet collapses onto a line or a point. Springs alone (no volume term) cannot tell an inverted cube from a correct one, which is why edges need the volume constraint.

### 2.3 Neo-Hookean as two constraints per tet (S9)

**[READ, S9 §3 and supplement]** Energy density `Ψ = (λ/2)(det F − 1)² + (μ/2)(tr(FᵀF) − 3)`. With `X = [x1−x4, x2−x4, x3−x4]`, rest `X̄`, `Q = X̄⁻¹`, `F = X Q = [f1 f2 f3]`:

```
hydrostatic:  C_H = det(F) − γ,    γ = 1 + μ/λ  (rest stability; γ = 1 in the simple form)
              [∇1 ∇2 ∇3] C_H = [f2×f3, f3×f1, f1×f2] Qᵀ
              α_H = 1 / (λ V_tet)          (0 for incompressible)
deviatoric:   C_D = sqrt(|f1|² + |f2|² + |f3|²)
              [∇1 ∇2 ∇3] C_D = (1/C_D) [f1 f2 f3] Qᵀ
              α_D = 1 / (μ V_tet)
∇4 = −(∇1 + ∇2 + ∇3) in both
```

- Stiffness is in physical units (Lamé μ, λ → from Young's modulus E and Poisson ν), scaled by the tet volume, so it is far less mesh dependent than edges + volume.
- No polar decomposition; both invariants are rotation independent. The "Neo-Hookean theorem" in the supplement: `det A = 1 ∧ tr(AᵀA) = 3 ⇔ A is a rotation`, so the two constraints together drive each tet to its non-inverted rest shape.
- Note `C_D` is not zero at rest (it is √3): the deviatoric constraint always pulls the tet to shrink and the hydrostatic one balances it. This is why γ exists. The C_D gradient is singular at a fully collapsed tet, "prevented by the volume conservation constraint".
- Data per tet: 4 indices, `Q` (3x3), rest volume, two λ (or none with one iteration per substep).
- **Parallelism [READ, S9 §5.3]**: "we split the constraints into independent sets. In a tetrahedral mesh, the number of elements adjacent to a particle is a lower bound on the number of sets, and can be high for non-uniform meshes. To avoid this we derive our tetrahedral mesh from a hexahedral mesh by subdividing each cell into 5 or 6 tetrahedra. If a thread handles an entire cell and the hexahedral mesh is regular, 8 sets are sufficient."
- **Timings [READ]**: 80k tets with self collision and skinning, 8 ms per frame on an RTX 2080 Ti (CUDA). CPU, single thread, 64 iterations: 28 s for the stretch test regardless of Poisson ratio 0.41 → 0.4995, where Newton took 1 min → 11 min 50 s and failed to converge from 0.49. Cube twist: converged in 400 Gauss-Seidel iterations.
- **Robustness [READ]**: a 40k-tet cube with face angles below 0.3° and vertices randomised in a plane unfolds; stretch ×4.5 and compression ×3 with volume gain under 3 %.
- **Volume loss of the alternative [READ, fig. 2]**: a Hookean model with Green strain loses volume and is non-linear under load; the neo-Hookean one is close to linear with high volume conservation.

### 2.4 Substeps instead of iterations (S10)

**[READ]** Split Δt into n substeps and do one XPBD iteration in each: about two orders of magnitude lower error than n iterations in one step for the hanging chain; far less numerical damping. FEM cantilever beam, 12,800 tets, E = 10⁷ Pa, ν = 0.45: XPBD 1 substep × 100 iterations 4 ms; 100 substeps × 1 iteration 6 ms; backward Euler PCG 100 iterations 12 ms (RTX 2080 Ti). **Their GPU solver is "a parallel Jacobi iteration over constraints"**, not coloured Gauss-Seidel. Limits (§7): damping (velocity) error only shrinks with Δt, not Δt²; **Δt² terms hit the limits of 32-bit floats after some number of substeps**; collision detection once per frame needs a margin.

### 2.5 How many colours for tetrahedra

- **[READ, S11 fig. 8]** Colouring *elements* (what XPBD needs for tet constraints): 76 colours for 14,802 tets, against 8 vertex colours for the same mesh (3,891 vertices).
- **[READ, S9 §5.3]** 8 sets if the mesh comes from a regular hex lattice and a thread solves a whole cell (5 or 6 tets, serially inside the thread).
- **[INFER]** Edge constraints of a lattice-derived tet mesh: an interior vertex has 6 axis edges plus face/body diagonals, typically 14-18 edges, so about 15-20 edge colours (Vizing: at most max degree + 1).
- **[INFER]** The alternative with no colours at all is Jacobi by gather: one thread per particle loops over the constraints it is in, recomputes each one, averages (S4's `ω/n_i`). Every edge is evaluated twice and every tet four times, but it is one launch per iteration, no atomics, and with one iteration per substep there is no λ to store (S8's demo, S10).

### 2.6 Failure modes of XPBD tets (collected)

- **[READ S8]** Mesh-dependent behaviour for edges + volume; slow convergence without substeps.
- **[READ S11 §5.5]** XPBD is a dual method: with a 1:2000 mass ratio "the smaller cube is entirely crushed upon contact" even with infinitely stiff collision constraints. It ignores the elastic Hessian and keeps only the inertia one, justified by small steps; with collisions it then also needs more frequent collision detection.
- **[READ S16 abstract]** XPBD's Gauss-Seidel "struggles with low-frequency errors, leading to instability and stalling issues, especially in high-resolution, high-stiffness simulations".
- **[READ S15 intro]** Projecting constraints one at a time gives iteration-order dependent artefacts where constraints share vertices, and XPBD does not converge to the backward Euler solution because it drops the residual of the position equations.
- **[INFER]** With only 2-3 substeps and one or two iterations, a coloured XPBD tet body is soft whatever the compliance says: the error left by an unconverged solve reads as extra softness and as damping. Fine for jelly, not for a rubber ball.

---

## 3. Vertex Block Descent and AVBD

### 3.1 VBD (S11)

**[READ, §3.1-3.2]** Implicit Euler as a minimisation of `G(x) = (1/2h²) ‖x − y‖²_M + E(x)`, `y = x_t + h v_t + h² a_ext`. One vertex at a time, all others fixed:

```
f_i = −(m_i/h²)(x_i − y_i) − Σ_{j∈F_i} ∂E_j/∂x_i
H_i =  (m_i/h²) I          + Σ_{j∈F_i} ∂²E_j/∂x_i∂x_i        (3x3)
Δx_i = H_i⁻¹ f_i ;   x_i ← x_i + Δx_i
v = (x_new − x_t)/h   at the end of the step
```

- `F_i` = the force elements (tets) that use vertex i. Solved analytically (3x3 inverse). If `|det H_i| ≤ ε` the vertex is skipped for that iteration.
- A local line search exists but costs 40 % more and gave "no measurable benefits"; results are without it.
- Damping (§3.3, simplified Rayleigh): add `(k_d/h) Σ ∂²E_j/∂x_i²` to `H_i` and `−(k_d/h)(Σ ∂²E_j/∂x_i²)(x_i − x_i^t)` to `f_i`.
- Initial guess matters with few iterations: (c) inertia + acceleration `x = y` behaves like PBD's start but "materials behave softer than they should" and resting contacts start penetrating; they propose an adaptive mix that scales the external acceleration by the acceleration measured in the previous step.
- Optional Chebyshev acceleration (ρ = 0.95), skipped for vertices in contact.
- Materials used: neo-Hookean of Smith et al. 2018 for tets, parameterised by Lamé μ and λ (e.g. μ = 2e6, λ = 1e7).
- **[MEMORY, not in S11's text that I read]** The per-vertex tet terms come from the 3x3 first Piola-Kirchhoff stress `P(F)` and the 9x9 `∂²Ψ/∂F²`: force on vertex k is `−V P Qᵀ` column k, and the 3x3 block is `V Σ (∂F/∂x_k)ᵀ (∂²Ψ/∂F²) (∂F/∂x_k)`. S11 refers to Smith et al. 2018 for the energy; I did not open that paper here.

**[READ, §3.9]** Parallelism: colour **vertices** so no element has two vertices of one colour; "8 colors for 3,891 vertices" against "76 colors for 14,802 tetrahedra" for element colouring. Table 1: 6 to 9 colours for every tet mesh they ran. Collisions are not coloured: positions are written to an auxiliary buffer and copied back after each colour, so same-colour contact pairs become Jacobi for that pair.

**[READ, §4]** GPU: one block per vertex, the block's threads compute the incident elements' forces and Hessians into shared memory and reduce; "nearly an order of magnitude" faster than one thread per vertex, mostly from memory access. (That is CUDA shared memory; **[INFER]** WGSL has no equivalent, so in WebGPU it is one thread per vertex looping over its incident tets: a pure gather, no atomics.)

**[READ, table 1]** RTX 4090, time per step: 304 verts / 755 tets, 20 iterations: < 0.1 ms. 463 verts / 1.5K tets, 3/5/10 iterations: 0.08/0.12/0.24 ms. 800 verts / 2.9K tets, 10 iterations: 0.10 ms. 2K verts / 8.5K tets, 100 iterations: 2.6 ms. 15.6K verts / 60K tets, 10 iterations, h = 1/300: 1.1 ms. 230K verts / 700K tets, 120 iterations: 15 ms. 48M verts: 3.6 s.

**[READ, §5 and stress tests]** Stable with one iteration per frame at h = 1/60 (their fig. 16); recovers from flattened and random initial states. "The convergence rate of VBD depends on the stiffness": slower for stiffer materials.

**[READ, §5.5]** Against XPBD on the 230K-vertex squishy ball: same iteration count, VBD is "more stable" and "also performs faster because of its improved parallelism"; XPBD approaches VBD with a 25× smaller step but then needs 25× more frequent collision detection.

**[READ, limitations]** Information travels at most as far as the number of colours per iteration: "not ideal for high-resolution stiff systems". "it struggles with high stiffness ratios" (1:10000 chain fails with 100 iterations). Collisions are a penalty potential: "penetrations are almost never completely resolved".

### 3.2 AVBD (S12)

**[READ]** Adds hard constraints by augmented Lagrangian (a λ and a growing stiffness k per constraint) on top of the same per-vertex solve, which cures the stiffness-ratio problem (their soft flag on a stiff pole). §3.5: the constraint Hessian `k ∇Cᵀ∇C + G` has its second-order part `G` replaced by `diag(‖column c of G‖)`, which guarantees an SPD local system, solved by LDLᵀ; compared to skipping a vertex "this approach results in improved convergence and a reduction in artifacts for stiff forces at low iteration bounds". Timings are for rigid scenes: 110,000 blocks, 4 iterations, 3.5 ms (9.8 with collision detection) on an RTX 4090. I did not find soft-body timings in it (keyword search only).

### 3.3 Criticism of VBD from later work (S14)

**[READ, S14]** Authors of JGS2 report VBD "fails to converge" at h = 1/120 for stiff puffer balls with 3.5M tets, and for one test "fails to converge even after 10,000 iterations", converging only at h = 1/20000; they call the cause overshoot of local solves. These are million-element stiff scenes, by a competing method's authors.

---

## 4. Pressure / closed-surface volume (S13)

**[READ, S13 §4.4]** One constraint over all N vertices of a closed triangle mesh:

```
C(p1..pN) = Σ_triangles (p_t1 × p_t2) · p_t3 − k_pressure V0        (the sum is 6× the enclosed volume)
∇_{p_i} C = Σ_{t: t1=i} (p_t2 × p_t3) + Σ_{t: t2=i} (p_t3 × p_t1) + Σ_{t: t3=i} (p_t1 × p_t2)
s = C / Σ_j w_j |∇_j C|²,   Δp_i = −s w_i ∇_i C        (PBD's general projection, stiffness k = 1)
```

`k_pressure` > 1 is overpressure. It is an equality constraint in the paper.

**[INFER]**
- On the GPU it is a per-body reduction (volume and `Σ w|∇C|²`) followed by a per-vertex gather over incident triangles. Without atomics: one thread per body loops over its triangles for the volume; each vertex computes its own gradient from its triangle fan; `Σ w|∇C|²` needs a second reduction, or the previous substep's value.
- It gives volume, not shape: the surface needs its own springs and bending, and nothing stops the inside from folding. Signed volume means an everted body is pushed back, but a figure-eight fold has the right volume and stays.
- Good for hollow balls and balloons; not a way to hold a soft toy's shape.
- One global constraint per iteration converges at once for volume (it moves every vertex together), unlike per-tet volume which needs many iterations to carry pressure across the body.

---

## 5. Newer work, briefly

| Work | What it claims [READ] | Use for real time here [INFER] |
|---|---|---|
| S14 JGS2 (SIGGRAPH 2025) | Jacobi/GS with a precomputed correction for "overshoot"; "50× to 100×" better convergence than state-of-the-art GPU methods; table: 100K elements 7.3 ms per step (9 iterations), 394K elements 31 ms; pre-computation 1 to 67 minutes per scene; limits: local subspace and cubature training "is slow and could impose practical inconvenience" | Offline or large scenes. The precomputation per body shape and its data do not fit a web engine where users build bodies at run time |
| S15 PBNG (2023) | Position-based (per node) nonlinear Gauss-Seidel instead of per constraint; converges where XPBD does not; node colouring "far fewer colors than the constraint-based view"; needs a Hessian projection via 3x3 / 2x2 eigen solves; aimed at quasistatics, 6× over Newton on muscles | Same family as VBD (per-node Newton step with colours); nothing to add over VBD for dynamics |
| S16 MGPBD (SIGGRAPH 2025) | Algebraic multigrid + PCG as a global XPBD solve for high resolution and stiffness; 1.667M tets at 40.6 s per frame, another case 2.3 s per frame on an RTX 4090 | Not real time; needs sparse matrices |
| S17 Generalized PBD (2025) | PBD-type Gauss-Seidel for arbitrary nonlinear forces, including neo-Hookean with a log inversion barrier; GPU with graph colouring | Interesting later for materials XPBD cannot express; a barrier makes inversion impossible but needs a valid state always |

I found no independent XPBD-versus-VBD benchmark on tets from 2025-2026.

---

## 6. Comparison in one table

| | Shape matching clusters | XPBD edges + volume | XPBD neo-Hookean | VBD neo-Hookean | Pressure |
|---|---|---|---|---|---|
| Needs | particles + cluster lists | tet mesh | tet mesh + Q per tet | tet mesh + Q per tet + vertex→tet lists | closed triangle surface |
| Stiffness knob | α 0..1 + region size **[READ]** | compliance per edge/volume, mesh dependent **[READ]** | μ, λ (E, ν) scaled by tet volume **[READ]** | μ, λ **[READ]** | k_pressure **[READ]** |
| Parallel | Jacobi, two gathers, 0 colours **[INFER from S2, S4]** | colours: ~15-20 edges + 8 cells on a lattice, 76 on a free mesh **[READ/INFER]**; or Jacobi gather | 8 colours by hex cell **[READ]**, else as left | 6-9 vertex colours **[READ]** | reduction + gather **[INFER]** |
| Few iterations | stiff stays stiff; big clusters converge slower **[READ S4]** | goes soft and damped; wants substeps **[READ S8, S10]** | same | stable but softer; stiff + fine meshes converge slowly **[READ]** | volume exact at once **[INFER]** |
| Inversion | cannot: R has det +1 **[READ S6]** | recovers (signed volume) **[INFER]** | recovers, shown **[READ]** | recovers, shown **[READ]** | does not see folds **[INFER]** |
| Volume | not conserved as such **[READ S1]** | per tet, hard if α = 0 | per tet, hard if α = 0, < 3 % gain shown **[READ]** | by λ penalty | whole body |
| Explodes? | "unconditionally stable" **[READ S1, S2]**; over-relaxation ≫ 1 can blow up **[READ S5]** | stable at α = 0 **[READ S8]** | stable **[READ]** | stable at 1 iteration/frame **[READ]**; can skip vertices | stable as PBD |

---

## 7. Recommendation for this engine [INFER throughout]

Setting: particles are spheres of one radius with a contact solver on a hashed grid; coloured XPBD springs exist; AVBD exists for rigid bodies; no float atomics; 8 storage buffers per stage on phones; 2-3 substeps per 1/60 s; hundreds of bodies of 100-2000 particles; must never explode or invert.

### First choice: overlapping shape-matching regions, solved as a Jacobi gather, with the 2016 rotation extraction

Why:
1. **It fits the particles that exist.** A soft body is a voxelised shape filled with same-radius spheres (exactly Flex's cooker, S5, and FastLSM's lattice, S2). No tet mesh, no mesher, no element quality problems. Contacts stay what they are.
2. **No colours.** Two launches per iteration for all bodies together, whatever their number: clusters gather their particles, particles gather their clusters. Nothing scatters, so the lack of float atomics does not matter. Coloured tets would add 8 to 76 launches per iteration.
3. **The hard requirement is met by construction.** The goal is always a rotated copy of the rest shape with det +1 (S6), and a particle never moves past its goal (S1), so there is nothing that can invert or gain energy. The 3-iteration warm-started rotation has no branches and no SVD.
4. **It is stiff at 2-3 substeps.** One region moves all its particles at once, so a rubber ball can be nearly rigid with one or two iterations. XPBD tets at that budget can only be jelly (S8 uses 10 substeps, S10 uses 100 for a stiff beam).
5. **Buffers:** 5-6 per pass.

How I would shape it:
- Regions = each particle with its lattice neighbours (w = 1, up to 27 particles), masses divided by region count (S2). Stiffness to the user as one 0..1 number (α per region) plus a "rigidity" that adds a whole-body cluster with its own α: the whole-body sums are the sums of the regions' sums (S2 eq. 11), so it is cheap.
- Rotation: quaternion per region kept between steps, 3 iterations of S6.
- Averaging: `Δx_i = (ω/n_i) Σ α (g_i^c − x_i)` with ω = 1 to start (S4); do not push ω far above 1 (S5 warns it can blow up).
- Order inside a substep: predict, shape matching, existing contact rounds, then velocity from positions. Contacts last so nothing is left penetrating.
- Optional: the existing XPBD springs between neighbours, to tune stretch apart from bend, as Flex does (S5).
- Render mesh skinned to particles (S8b uses barycentric coordinates in tets; S2 trilinear in lattice cells).

What it costs (the trade-offs):
- **Not a material.** No Young's modulus; stiffness changes with substeps and iterations (S5). Two bodies with different particle counts and the same α do not feel the same.
- **No real volume conservation**, so no convincing sideways bulge when a jelly is squashed. If that look matters, add either S1's linear goal with det normalised (`β A + (1−β) R`, needs `Aqq` per region), or a pressure constraint on the body's surface (section 4), or go to the second choice.
- **Damped wobble.** Averaging overlapping goals smooths; a lively jelly is hard to get. Something to measure early.
- **Sag in soft, large bodies**: with small α and w = 1, 2000 particles and 2 iterations, corrections travel two regions per iteration.
- Large regions cost O(members); keep them small and use the composable sums for the big one.
- Momentum: averaging with different `n_i` is not exactly momentum conserving (S4); FastLSM's mass division by region count is the cleaner form.

### Second choice, when a physical jelly with volume is wanted: XPBD neo-Hookean tets on a lattice

Two constraints per tet with α = 1/(μV) and 1/(λV), tets from the same particle lattice (5 per cell), 8 colours by cell (S9), or colourless Jacobi gather with one iteration per substep. It gives E and ν, true volume conservation (< 3 % in S9), and shown recovery from inversion. It reuses the XPBD code that exists. It costs more launches, needs more substeps than 2-3 to be stiff, inherits XPBD's mass-ratio weakness in contacts (S11), and float32 limits the substep count (S10). I would prefer it over edges + volume because its stiffness does not depend on the mesh, at the price of a 3x3 per tet.

### Not now: VBD for soft bodies

It is the best fit for gather-only hardware (one thread per vertex, 6-9 colours) and the most accurate per iteration, and AVBD already lives in the engine. But: it needs a tet mesh and the heaviest shader of all (a neo-Hookean Hessian per incident tet, ~20 tets per vertex), contacts as energies rather than the positional pushes the particles use now, Lamé parameters whose stiff end converges slowly, and 8-9 buffers unless packed. Worth a trial later if particle soft bodies must push rigid bodies with correct mass ratios, which is where XPBD and shape matching are weakest.

### Pressure constraint

As an extra for hollow balls and inflatables on top of either choice, not as the way to hold a shape.

### What I would test before deciding (one table, fixed scenes)

1. A cube of 1000 particles dropped flat and on a corner: does it wobble, how long, how much it flattens at rest.
2. A stack of 5 soft cubes: sag and drift.
3. A heavy rigid crate on a soft cube: crushing (mass ratio).
4. A body thrown at 20 m/s into a corner and one started with all particles in a plane: explosion and inversion.
5. 300 bodies of 500 particles: milliseconds per step on the laptop and on the phone.
Same scenes for shape matching (w = 1, with and without a whole-body cluster) and for neo-Hookean XPBD tets at 2, 3 and 10 substeps.

### Open questions I could not settle from the sources

- No source measures shape matching on a GPU with timings (Flex's paper gives scene totals, not soft-body numbers that I read).
- How much numerical damping averaging adds at 2-3 substeps: no source quantifies it.
- Whether the S6 worst-fit equilibrium can be reached after a violent contact in single precision: the paper says never observed, with doubles.
