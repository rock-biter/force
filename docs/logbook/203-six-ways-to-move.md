# 203 · Six Ways to Move

*December 30, 2026 · 5 min read*

**In short:** Before building joints, the links that hold two bodies together as a hinge holds a door, we studied them all: which exist, how a dozen engines hold them, which people use. They turn out to be one joint with different settings. The hard part is a heavy load on a long chain, and a trial on the CPU says what helps. Nothing is built yet.

## The story

**What was asked.** Doors, chains and ragdolls come next, and the user asked for the whole picture first: every joint that can be made, the papers, how to join things of different kinds, and which joints are worth it in an engine for everybody. Four readings ran side by side, each by an agent with one task, and we read again in the code what the plan rests on. The result is a page, [Joint](../topics/joint.md), and four pages of notes.

**One joint, not twenty.** Beside another body, a body can move in six ways: along three lines and around three. A hinge leaves one turn, a drawer one line, a ball in its socket three turns, a weld nothing. A motor, a spring, a limit, a rusty hinge say *how* a direction is held: they are not new kinds of joint. Some engines write a solver for each type, and Box3D, the newest, has thirteen. Rapier had several and threw them away for one, with a yes or no for each direction. Both work, but one is less to write and to test.

**Which ones people use.** We counted files on GitHub. For Rapier in JavaScript the hinge comes first, then the point where two bodies meet, the weld, the slider, the rope. In the issues people ask first of all for motors that work, for joints made and removed while the world runs, and for joints that do not come loose. Gears are named in one request.

**The part that fails.** A car on a crane's chain is an obvious thing to build, and four engines warn against it in their docs. A solver goes over all the bodies a few times in each step, in *rounds*, and in a round a link hears only its two neighbours. So the ceiling learns late of the car, and the links in between open. We wrote a chain of 20 links of 1 kg on the CPU, solved the way FORCE solves its crates, nine rounds a step, let it go from level, and added up all its gaps at the worst moment:

| the last body weighs | 1 kg | 100 kg | 1000 kg |
| --- | --- | --- | --- |
| solved as our contacts | 65 mm | 386 mm | 1525 mm |
| with twice the rounds | 26 mm | 180 mm | 786 mm |
| with a *tether* | 56 mm | 62 mm | 139 mm |
| with a tether, and gaps closed ten times faster | 41 mm | 54 mm | 65 mm |

The tether is an old trick: one more link, from the ceiling straight to the car, that says "never farther than the chain is long". It costs one joint, where twice the rounds cost twice the time. It only knows a straight line: if the chain goes round a pole, the car can drop farther than it should, and the tether sees nothing wrong.

**Another road, tried.** Our solver is called AVBD: every joint starts soft, and grows stiffer in each round until it holds. Newton, the open engine by NVIDIA, DeepMind and Disney, used it too, and on December 10 took that part out: a joint now has one stiffness, chosen once. Were we on a road others leave? We tried theirs on our chain, and first drew the wrong conclusion, that it needs more rounds. The reader who checks each chapter ran our script with other numbers. At the stiffness it comes with, the gaps with 1000 kg are three times ours, and stay so with more rounds: the joint is just too soft for that load. Ten times stiffer, they are half of ours, but now the chains with light loads swing higher than where they were let go, with energy made from nothing. In the small steps Newton advises that goes away, for eleven times our work. So for the few rounds of a game we keep ours. It is a choice of price, not a proof.

**Things of different kinds.** A rope is many light points in one solver, a crate is one heavy body in another. Who solves the knot? We tried two ways with a box on a rope: give the box the whole pull at the end, or share it at every pass. A box of 1 kg went 435 mm too far one way, 449 the other, and a heavy one the same in both. So the simple way is enough, and it is how [a jelly on a crate](./202-a-jelly-on-a-crate.md) gives its push already. What failed in both was the rope: with 100 kg on it the box simply fell. With a tether the box stays, and the rope is up to 12 cm longer than its 2 meters.

Two jellies given as shapes cannot be tied to each other. But each can be held by a rigid body, so we gave both the same small crate, in a copy of the engine: it works today, and the two came to rest. A jelly between two boxes is a rubber mount: it gave 1.4 cm under 20 kg and 4.4 under 100. The rigid body can join any two things.

## What we take away

- All joints are one: six directions, each locked, limited, driven or free.
- Few are worth a name: point, distance, hinge, slider, fixed, and the ball with limits of a ragdoll.
- More rounds help a chain in proportion to their price. A tether helps more, and costs one joint.
- To tie two kinds of things, solve the knot together with the lighter, finer one, and hand the other the push.
- A comparison with one setting says little about a method: try the setting before blaming it.

## Decisions

- [136 · One joint with six directions](../decisions/136-one-joint-with-six-directions.md), accepted by the user, with the order in which to build.

## Open questions

- Nothing ran on a GPU: what a joint costs, joints and contacts on the same body, limits, motors, breaking, a phone.
- The words of the API, and whether the engine makes the tether of a chain by itself.

## Sources

- [Joint](../topics/joint.md), with its sources, and the notes: [CPU engines](../topics/joint-engines-notes.md), [GPU and game engines](../topics/joint-gpu-engines-notes.md), [papers](../topics/joint-papers-notes.md), [uses and different kinds](../topics/joint-uses-notes.md).
- The trials: [`joint.mjs`](../topics/joint.mjs), [`joint-rope.mjs`](../topics/joint-rope.mjs). Those with jellies were not kept.

## Next step

The joints, built, and one demo that shows them all together.
