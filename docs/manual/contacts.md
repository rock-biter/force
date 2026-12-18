---
title: Contacts between particles
group: How the engine works
order: 4
---

Every particle of FORCE is a sphere. Two spheres must not overlap: when they do, the engine pushes
them apart. This page is about how hard, in which direction, and how often.

## Two particles that overlap

Take two particles of 10 cm whose centers are 15 cm apart: they overlap by 5 cm. The engine moves
them apart along the line between their centers until they are 20 cm apart, two radii. It does
not compute a force: it moves positions, and the speed comes later, from how far each particle
moved in the [substep](./a-step.md#substeps), the small slice of a step the engine works in. This way of solving is called *position-based dynamics*.

![Two particles that overlap by 5 cm: the lighter one moves 2/3 of it, the heavier 1/3](./figures/push-between-two.svg)

## Who moves how much

The lighter particle moves more. Each particle has a *lightness*, (1 / mass)^α, and a pair shares
the overlap in proportion to it. With α = 0.5, the default
([decision 015](../decisions/015-half-and-half-on-positions.md)), a particle of 1 kg has a
lightness of 1 and one of 4 kg of 0.5: the first moves 2/3 of the overlap, the second 1/3. With
real masses, α = 1, they would move 4/5 and 1/5.

Seen through α, masses are closer to each other than they are. A heavy particle then sinks less
into light ones; the price is that heavy things push through light ones less than they really
would. A particle with a mass of no end, 1 / mass = 0 in its position, never moves, and the other
takes the whole overlap. α is a setting: `world.particles.set({ alpha })`.

## Many contacts, and rounds

In a pile, a particle touches several others. All the particles are solved at the same time, in
*rounds*: in a round, each particle, one GPU thread each, reads where its neighbours were at the
end of the round before, adds up the pushes of all its contacts, and moves itself, never the others. If you have written a ping-pong of two
textures in GLSL, where each pass reads one and writes the other, it is the same: the rounds take
turns between two buffers.

A particle does not move by the whole sum of its pushes, which can go too far when several contacts
ask for the same move, nor by their average, which can go too little when one deep contact is among
many light ones. It moves by half the sum plus half the average, *half and half*: of the rules
tried in 3D, one of the two that settled every scene ([decision 015](../decisions/015-half-and-half-on-positions.md)).

One round does not settle a pile: a particle pushed out of one neighbour goes into another. So the
engine runs several rounds, 3 in each substep by default, 6 in a step of 2 substeps
([decision 029](../decisions/029-three-rounds-two-substeps.md)). On a Mac with an Apple M1, with 100 000
particles, 2 rounds in each of 2 substeps left 41 pairs overlapping by more than 1 cm, and 3
rounds in each of 2 left 7. Set them with `world.particles.set({ rounds })`, up to 12.

[A pile, its friction, rounds and levels](../../examples/docs/live/pile-friction/ "live")

## Levels in a pile

In a tall pile, a particle near the bottom is pushed down by those above and up by those below, as
hard: a round cannot tell which way is down, and the pile sinks into itself. The cure is to make
lower particles look heavier. NVIDIA FleX, a particle engine, does it by their height; FORCE does it
by *levels*, so that a pair of spheres meeting in the air is left alone: a particle resting on
the ground is at level 0, one resting on a particle of level 0 is at level 1, and so on. "Resting
on" means touching, within 1 mm, from less than 60° off straight down; the ground is any wall that
faces up within 60°.

Of two touching particles, the lower one then looks heavier: its lightness is multiplied by e^(c ×
(its level − the other's)). With c = 0.5, the default of a `World`, a particle one level lower looks
e^0.5, about 1.6 times, heavier, so the pile holds what is on it. c = 0.5 was chosen by eye on heaps
of particles; ropes and cloths were not looked at with it
([decision 068](../decisions/068-a-gentler-level-strength-for-heaps.md)). In a test with c = 2, the
levels cut how far a pile of equal spheres sank from 17.1 mm to 0.7 mm
([chapter 029](../logbook/029-heavy-on-light.md)). Each substep reads the levels
found in the substep before, so they climb one layer a substep. `levels: 0` turns them off, and
saves their pass.

## The side kept

A particle that falls fast can get past the center of another in one substep. The line between the
two centers has then turned around, and a push along it helps the particle out through the far
side. So the push goes along the line the two centers were on when the substep began, and asks
that they be two radii apart along it: the particle goes back to the side it came from
([decision 046](../decisions/046-the-side-kept.md)).

![The side kept: A went past the center of B; pushed along the old line, it goes back up](./figures/side-kept.svg)

Not between two particles of the same rope, cloth or soft body: a fold that has crossed another
part of its own cloth must be free to cross back, and its springs pull it there. Those pairs are
pushed along the line they are on now.

## Friction

Without friction a heap is a liquid. In the same loop as the pushes, each contact measures how far
the two particles have slid past each other since the substep began, across the line of the push.
If the slide is shorter than µ × the overlap, the contact takes all of it back: the two stick,
*static* friction. If it is longer, it takes back µ × the overlap: they slide, *kinetic* friction.
The two share it by lightness, as they share the push
([decision 020](../decisions/020-friction-after-the-pushes.md)). µ is 0.5 by default: `particles: { radius, friction }`, or `world.particles.set({ friction })`.
A set of particles, a rope or a cloth can be of a [material](./api-material.md#particles-ropes-and-cloths)
of its own, and then µ is that of the two materials that touch. Against a wall, the ground or a
rigid body it always is: the particle's material and the other's.

## Rest

The rounds never put a particle back exactly where it was. What is left, a little at each substep
and each time another way, makes a pile wander forever. So, at the end of a substep, a particle
that moved less than a part of g × h², how far gravity alone moves a particle from rest in a
substep h, stays where it was, at rest ([decision 064](../decisions/064-a-particle-that-hardly-moved-stays.md)).
The part is µ / √(1 + µ²), and 0.3 at most: with the default µ of 0.5 and 2 substeps, a particle
that moved less than 0.2 mm in a substep, about 2.5 cm/s, stays. With no friction, nothing stays,
and with no gravity there is no rest either. `world.particles.set({ rest: false })` turns it off.

## Walls and the ground

A wall is a plane with no end, the ground among them, 6 at most. A particle nearer to it than its
radius is pushed straight out along the wall's normal, by the whole overlap, since a wall never
moves. Friction holds against walls too, and a particle whose [material](./api-material.md#particles-ropes-and-cloths)
bounces, or that hits a wall whose material does, leaves the wall with a share of the speed it met
it with ([decision 103](../decisions/103-how-particles-bounce.md)).

## Sizes

In a world made with `sizes: true`, each particle has its own radius. Two overlap by the sum of
their radii less their distance, and each meets a wall at its own radius. The cells are made for
the largest. [Decision 035](../decisions/035-sizes-up-to-four-to-one.md) allows the largest up to
4 times the smallest; the engine does not check it.

[Particles of different sizes](../../examples/mixed-sizes/ "demo")
