# 124 · A Solar System

*December 7, 2026 · 4 min read*

**In short:** The demo of two points that pull became a solar system: a sun and seven planets that pull, shown as red points on a black sky, and a disk of 24 000 particles, light blue to pink by their mass, and 600 small crates and balls that starts turning. To start the disk turning, particles can now be given a speed at the start, as rigid bodies already could.

## The story

**What it was.** In the old demo, two points pulled particles, crates and balls with no ground under them: one stood still, the other went around it. The *world*, the object of our package that holds what is simulated, can have up to eight such pulls at once, and they add up ([decision 078](../decisions/078-gravity-as-sources-that-add-up.md)).

**What the user asked for.** A sun in the middle, with the strongest pull, and seven planets that go around it. Around them, a disk of particles and small rigid bodies, all starting with the same *angular speed*, the same part of a turn each second, whatever their distance. And a panel to change each pull.

**Pulls and sizes.** Each pull falls with the square of the distance, as a planet's does: a quarter at twice the distance. Near the point that would grow without end, so the engine keeps it as it is at a radius, everywhere inside it. The user wanted that radius to be the planet's own size. If a pull came from a mass, and the mass from a volume, the radius would grow with the cube root of the pull, and so it does here. We say a pull as one number: a pull of 135, the sun's, pulls by 135 / d² m/s² at d meters, beyond its radius of 2.5 m. The user set the planets' pulls, from 40 to 94, so their radii go from 1.7 to 2.2 m. Eight pulls are the most a world can have, and here they are all used.

**First with bodies, then with points.** The first version showed each pull as a rigid body: the sun a ball that never moves, the planets *kinematic* balls and cubes, bodies that the page moves and that nothing in the simulation stops, pushing what they met. The user preferred them as red points, as in the old demo but smaller, with many more bodies in the disk: 600, up to 1 000 from the panel. A point is not a body: what falls on it goes through it. The red points still grow with the cube root of their pulls.

**Orbits moved by the page.** A planet that the sun moved by itself would live on the GPU, and its pull is written from JavaScript before each step: the page would have to copy its place back from the GPU at every frame, and the copy arrives after the frame has gone. So the page moves the planets, on circles. A real orbit around the sun goes slower the farther out it is; the user found them slow, so they go twice as fast, and a slider changes how many times. The user then asked for planets farther apart, from 8 to 48 m, and stronger; the disk grew to 50 m with them.

**A speed at the start.** To start the disk turning, every particle needs a speed. A rigid body had one; particles had not. Now `new Particles({ positions, velocities })` takes three numbers more for each, in m/s, written on the GPU before the first step.

**The same turn for all.** A circle around the sun needs a speed that falls with the distance. The same angular speed gives one that grows with it: the two meet at one distance only. At 0.09 radians a second, the default, that is about 25 m. Nearer, the disk goes too slowly and dips toward the sun; farther, too fast, and beyond about 32 m it leaves the sun for good. We ran the demo with no screen, in a browser with no window, for 10 s. 80% of the bodies were still within the 50 m the disk began in, one in ten within 13 m of the sun, and no position had become something that is not a number. A few particles left the plane of the disk at 12 m/s, the most the engine lets a particle go here so that it does not jump through others, and were 114 m above or below it: we did not look why.

**The look.** On the user's word the sky is black, and the particles go from light blue to pink by their mass, which is between 1 and 100 kg by chance, as in the heaps of the other demos; the floor's grid went, since there is no ground. The picture on the demos page was taken again.

## What we take away

- A pull does not have to be a body: the user wanted to see the points, and a point lets things through.
- One angular speed for a whole disk makes one circle only: nearer, paths that dip toward the center; farther, paths that swing out, and beyond a distance, away for good.

## Open questions

- Why some particles leave the plane of the disk at the most speed.
- Planets that move by themselves, pulled by the sun, would need their places read back from the GPU.
- Not looked at on a screen by us, nor tried in Safari or on a phone.

## Next step

The second of the three steps that build decision 081: particles that enter and leave a world while it runs, and `world.remove`.
