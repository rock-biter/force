# 168 · A Body of Several Parts

*December 17, 2026 · 2 min read*

**In short:** The fifth shape of our rigid bodies is not a shape but several: a table as a top and four legs, a hammer as a handle and a head. A class `Compound` works out, from the parts, what the whole weighs, where it balances and how hard it is to turn, and is checked on things whose numbers can be worked out by hand.

## The story

**Why several.** A rigid body here is a box, a ball, a capsule, which is a cylinder with half a ball at each end, or a *convex hull*, the shape a film takes around a set of points. All four are *convex*: they have no dent. A table has one, the room under its top, and a film around it would close it. Every engine we read makes such a thing of convex pieces glued into one body, a *compound*. The user chose how ([decision 119](../decisions/119-a-body-of-several-parts.md)): parts of any of the four shapes, 16 at most, placed as meshes are placed in a three.js `Group`.

```ts
const hammer = new Compound([
  { shape: { capsule: [0.035, 0.6] }, density: 600 },
  { shape: { box: [0.3, 0.12, 0.12] }, position: [0, 0.36, 0], density: 7800 },
])
world.add(new Body({ shape: { compound: hammer }, position: [0, 2, 0] }))
```

**What the whole weighs, and where.** The weights add. The whole balances at the *center of mass*: the place of each part, counted by how much it weighs. A part says how dense it is, in kg/m³, 600 for the wood of the handle above and 7800 for the iron of the head, and only the ratio between the parts counts: what the body weighs in all, the body says, with its own density or its mass, as every body does.

**How hard it is to turn.** Each part has its own *inertia*, how hard it is to turn about its center. In the whole it also counts for where it is: a part's share of the weight, times the square of how far it is from the axis. A hammer spun about its handle turns easily, and spun end over end it does not, since the head is far from the middle. The engine wants this as three numbers along three axes of the body's own, so the compound finds those axes, as a hull does ([chapter 158](./158-a-hull-from-points.md)), and writes each part as placed from the center along them.

**Checked by hand.**

| Compound | Checked |
| --- | --- |
| a dumbbell, a ball of 1 kg and one of 3 kg with their centers 2 m apart | balances 0.5 m from the heavy ball: 3 × 0.5 = 1 × 1.5 |
| the same, how hard to turn across its bar, for 1 kg | 0.25 × 1.5² + 0.75 × 0.5² = 0.75 m², for a quarter of the weight 1.5 m away and three quarters 0.5 m away; and, added to it, what each ball has of its own |
| two cubes of side 1 m side by side | what one box of 2 × 1 × 1 m gives: 2/12 about its length, 5/12 across |
| a hammer | balances where the weights of handle and head do, nearer the head; turns most easily about its handle |
| a compound with a hull among its parts | as it is written for the GPU, each part says its shape, and the hull where its own lists are kept |

## What we take away

- Half of a new shape was already there: the center of mass and the axes were built for hulls, and a compound only gives them other numbers.
- Two cubes that must weigh and turn as one box is a test that needs no trust: either the numbers are those of the box or they are not.
- What a part weighs is a ratio; what the body weighs is said once, by the body. Two places to say a weight would be one too many.

## Next step

The parts on the GPU: how a compound finds its contacts ([chapter 169](./169-parts-that-touch.md)).
