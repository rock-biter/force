# 099 · Their Fold, on Our Page

*December 5, 2026 · 3 min read*

**In short:** The cloth of three-avbd, another engine on WebGPU, passes through itself when it folds at 60 steps a second, unless it makes contacts before the particles touch. We ran the same fold on our page. Ours holds with one substep, and breaks only with a cloth three times as tall and without the cap we put on a particle's speed.

## The story

**The question.** [Chapter 098](./098-a-contact-made-in-advance.md) told how another engine keeps a folding cloth from crossing itself. The user asked the plain question: does their way work better than ours? Nobody had run both on one scene. So we ran theirs on ours.

**The scene.** Their fold: a square cloth of 21 by 21 particles, each a sphere of 2.5 cm of radius joined to its neighbours by springs, 1 m a side, standing on its edge just over the floor, tipped 5 degrees so that it falls one way and lands on itself. No bend links, which resist folding: theirs has none. We read the same thing they read: the closest two particles that no spring joins, center to center. We give it in radii. At rest on each other two particles are 2 radii apart. At 1.41 one sits in the dimple between four of the other layer, the gate of [chapter 071](./071-the-gate.md). Under 1 it is deep inside. Their own line for "it held" is 0.56 radii; we use it too.

**A first answer, wrong.** A *substep* is a step cut in smaller ones. The first runs held with 1 substep, with 2 and with 3, all alike. A screenshot of the page showed why: its panel said 3 each time. Our pages with cloths never take fewer than 3 ([decision 043](../decisions/043-three-substeps-for-cloths.md)), whatever the address of the page asks. We had run the same thing three times. The trial now may ask for fewer.

**The numbers.** Ours: three runs of each row, read at every step. Theirs: from their notes, read every 15 steps, so ours are the stricter.

| The fold of 1 m | Worst of the run, in radii |
| --- | --- |
| three-avbd, 60 steps a second | 0.29 to 0.43 |
| three-avbd, 60, with contacts made in advance | 1.26 |
| three-avbd, 120 steps a second | 1.32 to 1.60 |
| FORCE, 1 substep (60) | 1.07 to 1.18 |
| FORCE, 2 substeps (120) | 1.57 to 1.62 |
| FORCE, 3 substeps, as on our pages | 1.70 to 1.82 |

Their particles rest 1.56 radii apart, not 2: their contacts let two things sit a little into each other. Counted as a part of the resting distance, their rows are 0.18 to 0.27, 0.81 and 0.85 to 1.03; ours 0.54 to 0.59, 0.79 to 0.81 and 0.85 to 0.91. Either way: at 60 theirs is under its line and ours is over it; at 120 the two are level.

**Where ours breaks.** A cloth of about 3 m, 60 particles a side, with 1 substep and our speed limit off (we let no particle move more than its radius in a substep, [chapter 033](./033-the-speed-limit.md)): 0.25 to 0.48 radii, and up to 34 pairs deep inside. With 3 substeps and the limit, as our pages run: 1.28 to 1.50. On the fold of 1 m the limit changed little.

**Why, as far as we know.** A guess from reading our shaders, not a measure. They look for contacts once per step. Inside a substep we push overlapping particles apart a few times over, the *rounds*, and at every round each particle looks again at those near it, where they are by then. So a pair that closes during the step is seen in time. It is what they chose not to do, for its cost.

## What we take away

- On their own scene, at 60 steps a second, our cloth holds where theirs needs the early contacts.
- At 120 the two are level. Their early contacts at 60 do as well as their 120.
- Our rule of 3 substeps for cloths has room: it held a cloth three times as tall.
- A number from a page is only as good as what the page really ran: read the panel.
- Still not compared: what a step costs, on the same machine.

## Open questions

- A fold is not a pile. Their early contacts untangled a pile of 64 cloths; ours tangle at 12 thin ones. That scene is the next to copy.
- We did not measure how fast the top of our cloth lands. Theirs lands at 4.4 m/s. If ours lands slower, the test is easier for us.
- The closest pair says how deep, not whether a particle ended on the wrong side.

## Sources

- [three-avbd](https://github.com/sbobyn/three-avbd) at commit `54a0fce`: `scripts/cloth-self-collision.ts` for the scene, `docs/CLOTH_DESIGN.md` (note D3-7) and `docs/FINDINGS.md` for their numbers. Our [reading notes](../topics/three-avbd-contacts-in-advance.md).
- Our numbers: [`fold-trial.mjs`](../topics/fold-trial.mjs), on the page of the pile of cloths with `?fold=5`.

## Next step

Their pile of cloths on our page, where ours is known to tangle.
