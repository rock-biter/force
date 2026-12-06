# 115 · A File for Each Demo

*December 6, 2026 · 3 min read*

**In short:** Each of the seven demos of rigid bodies now has a file of its own, a hundred lines or two, with its scene, its settings and its panel: what one reads to see how that demo is made, and nothing else. The user asked for it, for these and for all the demos to come. What is not physics moved to a small folder they share.

## The story

**One file for seven.** In [chapter 114](./114-as-a-user-would.md) the seven demos of rigid bodies, the crates and balls that fall, pile up and are shot at, came to use the package `force-gpu` as someone who installs it would. But they were still one file of 590 lines. Each page said in its HTML which scene it wanted and with what numbers, and the file had every scene in it, with an `if` for each. To see how the tower is made, one had to read the wall too.

**What the user asked.** The user, who is building this engine with us, asked for a file for each demo, with its own code, so that it can be shown alone. For the seven already done, and for every demo from now on.

**What a demo is, now.** A page and a file next to it, `main.ts`. The file of the tower is 88 lines. It makes a *world*, the thing of the package that holds the bodies and moves them on, step after step of 1/60 of a second, with room for the most crates the slider allows and one more body, the ball under the pointer. Then it says its scene:

```ts
const world = await World.create({ device, bodies: MOST + 1, friction: settings.friction })

const build = () => {
  world.clear()
  for (let i = 0; i < settings.count; i++) {
    world.bodies.add({
      shape: { box: [SIDE, SIDE, SIDE] },
      position: [0, SIDE / 2 + settings.gap + i * (SIDE + settings.gap), 0],
      density: DENSITY,
    })
  }
  hand?.join(world)
  world.rehearse()
}
```

`hand.join` adds that ball, and `rehearse` lets the crates settle their weight on each other before the scene starts (chapter 114). Then the panel, a few sliders, and a loop that tells the world how long the frame lasted. The seven are: a pile of crates, a pile of crates and balls, a tower, a slope, crates dropped one by one, crates and balls dropped one by one, and a wall. The first six are about a hundred lines each; the wall, with its bricks laid as a mason lays them and its balls to shoot, two hundred.

**What they share.** Five small files in `examples/kit/`, which a demo imports and which decide nothing of the physics: the three.js scene with its camera and its floor; the code that draws the bodies from the world's buffer, the block of memory on the GPU where they are kept; the ball under the pointer, which follows the mouse and for the engine is a body that the page moves ([decision 069](../decisions/069-three-kinds-of-bodies.md)); a generator of random numbers with a seed, so that a scene is the same at every start; and the test with no screen, by which a page runs the steps its address asks for in a browser with no window, and sends where every body is to a small program of ours.

**Room for the most.** When the slider that says how many bodies was moved, the old file made a new world, with room for just that many. A world's room is fixed when it is made, so a demo now makes one world with room for the most its slider allows, and empties and fills it. Does empty room cost? We measured: 300 crates, 600 steps, in a world with room for 301 and in one with room for 4001, twice each. About 2.6 ms a step with room for 301, against 2.8 with room for 4001: between 5% and 10% more, on one Mac. On the wall, with twelve times the room it needs, about 10% more. We accepted that cost, for demos that are simpler to read.

**Compared.** The pages ran with no window as before the split, on the same scenes, and every body was set against what the old file gave. The tower after 300 steps and the slope after 200: the same to the last digit. The wall at rest: 2 mm apart at most, as in chapter 114. Piles and the wall that is shot: apart by meters. In chapter 114 two runs of the same code were as far apart on those scenes, so there the numbers say only that nothing broke in plain sight. The crates dropped one by one could not be run with no window before; now they can: after 900 steps, 15 seconds, 36 bodies in the world, about one every 0.4 seconds as the page sets, and no position that is not a number. The user tried the seven pages by hand, and they work.

**Still there.** The old page with every scene, chosen by a word in its address, stays as a place for trials. It is not among the demos.

## What we take away

- A demo is something to read, not only to watch: its file should hold what makes it that demo, and no other.
- Settings in the code of the demo, not in attributes of the page that another file reads.
- Empty room in a world has a price, here 5 to 10% on one machine: we pay it for one world that is made once.
- A scene made with random numbers can still be compared with its older self, if the generator has a seed and the numbers are drawn in the same order. Whether our piles start the same to the last digit we did not check: they are apart after 200 steps.

## Open questions

- The nineteen demos of particles, ropes and cloths are still one file of 3200 lines.
- Not tried in Safari or on a phone.

## Sources

- None new.

## Next step

Gravity: a vector by default, and other kinds, as a pull toward a point, that one can add to a world.
