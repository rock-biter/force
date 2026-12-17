# 171 · A Lever Under a Ball

*December 17, 2026 · 4 min read*

**In short:** A dumbbell rolled half as far again as a ball, and the arithmetic said it should stop a little sooner. The cause was not the brake: a body made of several parts that rolled sped up by itself. The point where a round part touched was kept on its surface, and turned with it, so the floor pushed on a lever. Cured, a dumbbell stops at 9.22 m for 9.26 worked out. And what such bodies cost is measured: two to three times boxes.

## The story

**What did not add up.** A *compound* is one rigid body made of several parts, a dumbbell as two balls and a bar ([chapter 170](./170-a-dumbbell-that-stops.md)). Set rolling at 2 m/s it stopped after 13.9 m, where a ball of the same radius stopped after 9.5. A thing that rolls is braked by a setting of the world, `rolling`, 0.03 unless said otherwise, times gravity, over 1 plus how hard it is to turn against its weight and radius squared. For a solid ball that last number is 0.4, and the braking 0.21 m/s². For this dumbbell it is 0.362: it should brake a little harder, and stop after 9.26 m. The user asked why it did not.

**Take the brake away.** With `rolling` at 0 nothing should change the speed of a thing that rolls on a level floor. After 10 seconds the ball was at 1.98 m/s. The dumbbell was at 2.29. A compound of two balls, 2.28. A compound of one ball alone, which is a ball, 2.60. They were speeding up; why the single ball most, we did not look into.

**The lever.** A contact is two points, one on each body, and a direction along which they push each other. For a ball the engine keeps as its point the center, and counts a radius on toward what it touches: whatever way the ball has turned, the push comes from straight under it. A ball's center, a capsule's middle line: the engine calls that its *core*. For a round part of a compound we had kept the point of its surface that touched when contacts were found, once in a *step*, a sixtieth of a second. That point is fixed on the body, and the body turns: at 2 m/s a ball of 0.3 m turns 6 degrees in a step, and the point is then behind the middle and 2 mm up. The floor pushed up at a point behind the center, and a push off the center turns: the way the thing was already turning.

**The cure.** A round part keeps a point of its core, as a ball does, and its radius is counted from there. The few numbers the engine keeps for each contact have no place for a radius, so its *key*, the number by which it is known again from one step to the next, says which part it belongs to and whether that part is round, and the radius is read from the compound. The same on a ground with hills, a ground given as a grid of heights, where the fault was too.

| Set rolling at 2 m/s on a level floor | With no brake, speed after 10 s | With the brake, where it stops |
| --- | --- | --- |
| a ball of radius 0.3 m | 1.98 m/s | 9.52 m |
| a compound of one such ball | 2.60, now 1.98 m/s | 15.2, now 9.49 m |
| a compound of two | 2.28, now 1.98 m/s | 14.3, now 9.48 m |
| a dumbbell, two balls and a bar | 2.29, now 1.99 m/s | 13.9, now 9.22 m, for 9.26 worked out |

The same in Chrome and in Safari, on a floor and on a ground of heights, and every scene of chapters 169 and 170 gives the numbers it gave.

**What a compound costs.** A body keeps a list of the bodies near it, its *neighbours*, and for each a *set of contacts*, a direction and its points; a step first lists the neighbours, then finds the contacts, then solves them, which is where bodies are moved apart. Timed by the GPU itself, heaps of 120 bodies falling, each with room for 48 neighbours, milliseconds a step in each of the three, and how many sets were in use at the end, where it was counted:

| Heap of 120 | Listing neighbours | Finding contacts | Solving | All | Sets in use |
| --- | --- | --- | --- | --- | --- |
| boxes | 0.7 | 0.4 | 4.2 | 5.5 | 346 |
| a box, as a compound of one part | 1.0 | 0.7 | 5.1 | 7.1 | not counted |
| compounds of two boxes | 1.8 | 1.9 | 8.4 | 12.5 | not counted |
| dumbbells, three parts | 1.8 | 1.2 | 7.9 | 11.4 | 828 |
| tables, five parts | 1.4 | 3.2 | 10.5 | 15.5 | 780 |

Most of the difference is in solving, not in finding contacts: a heap of tables has more than twice the sets of contacts of a heap of boxes, since two tables touch along several directions and two boxes along one, and each set is solved. With 1920 bodies a step takes 28 ms for tables and 10 for boxes.

**Room for neighbours.** A body keeps four places of its list for a neighbour that is a compound. With 24 places, 94 dumbbells of 120 had none free; with 48, 13; with 96, none, and a step cost a third more for the dumbbells and a sixth more for tables.

## What we take away

- When a number is off, take away the thing suspected and see what is left. With no brake the fault was still there, and plainer.
- A compound of one ball should be a ball. The simplest case of the new thing, set against the old thing it should equal, showed it at once: we had not tried it.
- The point that turns with a body and the point that stays under it are two points. For a box they should be one: a box that tumbles does pivot on its corner. For a ball they must not be.
- A table of five parts costs 2.8 times a box, less than five boxes would: what is paid for is the directions it touches along, not its parts.

## Open questions

- Places for a neighbour kept only when they are needed, not four each time.
- A compound's cost with many parts, 16, and on a phone.

## Next step

With the user: the next thing on the road, meshes that do not move, to study together first.
